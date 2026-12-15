export function titleFor(text){
  const line=String(text||'').replace(/^\s*#+\s*/,'').replace(/\s+/g,' ').trim();
  return Array.from(line).slice(0,72).join('');
}
export function displayTitle(title,messages){
  if(title&&!/^(new chat|neuer chat|untitled|hermes session)$/i.test(title.trim()))return title;
  return titleFor(messages?.find(m=>m.role==='user'&&m.text?.trim())?.text)||title;
}
export async function startup(call,features,input){
  const payload=features?.includes('async-chat-create-v1')?{...input,async:true}:input;
  const until=Date.now()+120000;
  for(;;){
    const result=await call('streams',payload);
    if(!result.status||result.status==='ready')return result;
    if((result.status!=='starting'&&result.code!=='preview-busy')||Date.now()>until)throw Error(result.code||'Startup incomplete');
    await new Promise(resolve=>setTimeout(resolve,Math.min(2000,Math.max(300,result.retryAfterMs||700))));
  }
}
export async function applyModel(call,streamId,choice){
  const result=await call('messages',{action:'model',streamId,...choice});
  if(result?.refused||!result?.current||Object.entries(choice).some(([k,v])=>v!==result.current[k]))return false;
  return true;
}
