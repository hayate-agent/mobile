import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, useWindowDimensions, Settings, AppState, Image, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, Text, TextInput, View, useColorScheme, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { registerRootComponent } from 'expo';
import { fetch } from 'expo/fetch';
import { randomUUID } from 'expo-crypto';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { connect, serverOrigin } from '@hayate-agent/sdk/http';
import { dialogAnswerRequest, stopRequest, canControlTurn, captureDeliveryIntent } from '@hayate-agent/sdk/agent';
import * as FS from 'expo-file-system/legacy';
import { Activity, Output } from './output';
import { programs } from './boards';
import { Panels, BoardPage } from './panels';
import { applyModel, displayTitle, startup, titleFor } from './controls.mjs';

if (!globalThis.crypto) globalThis.crypto = {};
globalThis.crypto.randomUUID ??= randomUUID;
const de = (Platform.OS === 'ios' ? Settings.get('AppleLanguages')?.[0] || Settings.get('AppleLocale') || Intl.DateTimeFormat().resolvedOptions().locale : Intl.DateTimeFormat().resolvedOptions().locale).startsWith('de');
const t = (german, english) => de ? german : english;
const icon = require('./icon.png');
const saved = FS.documentDirectory + 'hayate-server.json';
const light = { bg:'#fafaf8', panel:'#f0f1ed', text:'#252c29', muted:'#637069', line:'#d9dfd9', accent:'#266453', bubble:'#e8eee9', error:'#a63232' };
const dark = { bg:'#171b19', panel:'#1d2420', text:'#e0e7e1', muted:'#9faea4', line:'#35423a', accent:'#98ceaf', bubble:'#25382d', error:'#ffaaaa' };
const Preferences=React.createContext({});
const preferencesFile=FS.documentDirectory+'preferences.json';
function theme(){const system=useColorScheme(),{prefs={}}=React.useContext(Preferences);const c=(prefs.mode==='system'||!prefs.mode?system:prefs.mode)==='dark'?dark:light;return prefs.palette==='blue'?{...c,accent:c===dark?'#94c4ff':'#295d9e',bubble:c===dark?'#253449':'#e7eff9'}:c;}
const flex={flex:1}, row={flexDirection:'row',alignItems:'center',gap:12};
function Label({children,size=16,muted=false,strong=false,style,...rest}) {
  const c=theme();return <Text {...rest} style={[{color:muted?c.muted:c.text,fontSize:size,lineHeight:Math.round(size*1.38),fontWeight:strong?'600':'400'},style]}>{children}</Text>;
}
function Mark({size=34}) {return <Image source={icon} accessibilityLabel="Hayate" style={{width:size,height:size,borderRadius:size*.27}}/>;}
function Action({name,label,onPress,primary=false,compact=false,disabled=false,children}) {
  const c=theme();return <Pressable disabled={disabled} accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={({pressed})=>[row,{minHeight:compact?42:50,minWidth:42,paddingHorizontal:compact?9:15,justifyContent:'center',borderRadius:compact?22:15,opacity:disabled?.45:pressed?.7:1,backgroundColor:primary?c.accent:pressed?c.bubble:'transparent'}]}>
    <Feather name={name} size={compact?20:18} color={primary?c.bg:c.accent}/>{!compact&&<Label strong style={{color:primary?c.bg:c.accent}}>{label}</Label>}{children}
  </Pressable>;
}
function Field({name,...props}) {const c=theme();return <TextInput autoCorrect={false} autoCapitalize="none" placeholderTextColor={c.muted} accessibilityLabel={name} placeholder={name} style={{color:c.text,borderColor:c.line,borderWidth:1,borderRadius:14,backgroundColor:c.panel,padding:15,fontSize:16}} {...props}/>;}
function Header({title,back,right}) {const c=theme();return <View style={[row,{paddingHorizontal:12,paddingVertical:8,borderBottomWidth:0.5,borderColor:c.line}]}>
  {back?<Action compact name="chevron-left" label={t('Zurück','Back')} onPress={back}/>:<Mark/>}
  <Label strong size={19} style={flex} numberOfLines={1}>{title}</Label>{right}</View>;}
function Entry({title,subtitle,name,press,disabled,online}) {const c=theme();return <Pressable disabled={disabled} onPress={press} accessibilityRole="button" style={({pressed})=>[row,{padding:13,borderRadius:16,backgroundColor:pressed?c.bubble:c.panel}]}>
  <View style={{backgroundColor:c.bg,width:40,height:40,alignItems:'center',justifyContent:'center',borderRadius:13}}><Feather name={name} size={20} color={c.accent}/>{online!=null&&<View style={{position:'absolute',right:0,bottom:0,width:11,height:11,borderRadius:6,backgroundColor:online?c.accent:c.muted,borderWidth:2,borderColor:c.bg}}/>}</View>
  <View style={flex}><Label strong numberOfLines={2}>{title}</Label>{!!subtitle&&<Label muted size={13} numberOfLines={1}>{subtitle}</Label>}</View><Feather name="chevron-right" size={17} color={c.muted}/>
</Pressable>;}
function App(){
  const [prefs,set]=useState({});
  useEffect(()=>{FS.readAsStringAsync(preferencesFile).then(s=>set(JSON.parse(s))).catch(()=>{});},[]);
  function save(change){const next={...prefs,...change};set(next);FS.writeAsStringAsync(preferencesFile,JSON.stringify(next)).catch(()=>Alert.alert(t('Speichern fehlgeschlagen','Save failed')));}
  return <Preferences.Provider value={{prefs,save}}><Home/></Preferences.Provider>;
}
function Home() {
  const c=theme(),[permission,ask]=useCameraPermissions();
  const [mode,setMode]=useState('pair'), [server,setServer]=useState(''), [code,setCode]=useState('');
  const [username,user]=useState(''), [password,secret]=useState('');
  const [profile,select]=useState(null), [error,warn]=useState(''), [busy,working]=useState(true);
  const lock=useRef(false), scanned=useRef(false);
  async function run(action) {
    if(lock.current)return;lock.current=true;working(true);warn('');
    try { await action(); } catch(e) { warn(e.status===401?t('Bitte erneut anmelden.','Please sign in again.'):e.message); if(e.status===401)select(null); }
    finally {lock.current=false;working(false);}
  }
  async function login(address,grant='',credentials=false) {
    const origin=serverOrigin(address.trim());setServer(origin);
    const client=connect(origin,async (url,opts)=>{
      const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),30000);
      try{return await fetch(url,{...opts,signal:controller.signal});}finally{clearTimeout(timer);}
    });
    if(grant) await client.redeem(grant.trim());
    else if(credentials) await client.login(username,password);
    setCode('');secret('');
    if(!(await client.auth()).authenticated)throw Error(t('Bitte anmelden oder koppeln.','Sign in or pair this phone.'));
    const ws=await client.workspace(),agents=await ws.agents();
    if(ws.capabilities['local-agent-protocol-v1']===1 && ws.capabilities['local-agent']!==false && !agents.some(a=>a.id==='local'))agents.unshift({id:'local',name:t('Server-Agent','Server agent')});
    await FS.writeAsStringAsync(saved,JSON.stringify({origin}));select({origin,client,ws,agents});
  }
  useEffect(()=>{void run(async()=>{
    if((await FS.getInfoAsync(saved)).exists)await login(JSON.parse(await FS.readAsStringAsync(saved)).origin);
  });},[]);
  const signOut=()=>run(async()=>{try{await profile.client.logout();}finally{select(null);user('');await FS.deleteAsync(saved,{idempotent:true});}});
  function changeMode(value){setMode(value);warn('');secret('');setCode('');}
  const pairing=mode==='pair';
  return <SafeAreaView style={[flex,{backgroundColor:c.bg,paddingTop:Platform.OS==='android'?StatusBar.currentHeight:0}]}>
    <StatusBar barStyle={c.bg===dark.bg?'light-content':'dark-content'}/>
    <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={flex}>
      {!!error&&<Label accessibilityRole="alert" style={{color:c.error,padding:12}}>{error}</Label>}
      {busy&&<ActivityIndicator color={c.accent}/>}
      {profile?<Chats {...profile} run={run} busy={busy} signOut={signOut} expired={()=>select(null)}/>:
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:26,gap:14}}>
        <View style={{alignItems:'center',gap:10,marginBottom:12}}><Mark size={70}/><Label size={32} strong>Hayate</Label><Label muted size={16} style={{textAlign:'center'}}>{t('Deine Agenten. Auch unterwegs.','Your agents, wherever you go.')}</Label></View>
        {mode==='scan'&&permission?.granted?<><CameraView style={{height:270}} barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={({data})=>{
          if(scanned.current)return;scanned.current=true;changeMode('pair');
          try {const info=JSON.parse(data),origin=serverOrigin(info.origin);if(!/^[\w-]{32}$/.test(info.code))throw Error();user('');setServer(origin);setCode(info.code);}
          catch {warn(t('Ungültiger QR-Code.','Invalid QR code.'));}
        }}/><Action name="x" label={t('Abbrechen','Cancel')} onPress={()=>changeMode('pair')}/></>:
        <>{pairing&&<><Action name="camera" primary disabled={busy} label={t('QR-Code scannen','Scan QR code')} onPress={()=>run(async()=>{if(!permission?.granted&&!(await ask()).granted)throw Error(t('Kamerazugriff erforderlich.','Camera access required.'));scanned.current=false;changeMode('scan');})}/>
        <Label muted size={13} style={{textAlign:'center'}}>{t('oder manuell verbinden','or connect manually')}</Label></>}
        <Field name={t('Server-Adresse','Server address')} keyboardType="url" editable={!busy} value={server} onChangeText={v=>{setServer(v);setCode('');secret('');}}/>
        {pairing?<Field name={t('Kopplungscode','Pairing code')} editable={!busy} secureTextEntry value={code} onChangeText={setCode}/>:<><Field name={t('Benutzername','Username')} editable={!busy} value={username} onChangeText={user}/><Field name={t('Passwort','Password')} editable={!busy} secureTextEntry value={password} onChangeText={secret}/></>}
        <Action name="arrow-right" primary={!pairing||!!code} disabled={busy||!server||(!pairing&&(!username||!password))} label={t('Verbinden','Connect')} onPress={()=>run(()=>login(server,code,!pairing))}/>
        <Action name={pairing?'key':'grid'} disabled={busy} label={pairing?t('Mit Passwort anmelden','Sign in with password'):t('Gerät koppeln','Pair device')} onPress={()=>changeMode(pairing?'password':'pair')}/></>}
      </ScrollView>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Question({question:q,submit,busy}){
  const [value,change]=useState(q.prefill??'');
  if(!['select','confirm','input','editor'].includes(q.method))return null;
  return <View style={{gap:8}}><Label strong>{q.title||t('Rückfrage','Agent question')}</Label><Label>{q.message}</Label>
    {q.method==='confirm'?[true,false].map(confirmed=><Action key={String(confirmed)} name={confirmed?'check':'x'} disabled={busy} label={confirmed?t('Bestätigen','Confirm'):t('Ablehnen','Decline')} onPress={()=>submit({confirmed})}/>):q.method==='select'?q.options?.map(option=><Action key={option} name="chevron-right" label={option} disabled={busy} onPress={()=>submit({value:option})}/>):<><Field name={t('Antwort','Answer')} value={value} onChangeText={change}/><Action name="send" disabled={busy} label={t('Antworten','Reply')} onPress={()=>submit({value})}/></>}
  </View>;
}
function Chats({ws,agents,run,busy,expired,signOut,origin}) {
  const c=theme(),attempt=useRef(),creation=useRef(),history=useRef(),follow=useRef(true);
  const [projects,setProjects]=useState([]),[projectId,project]=useState(null),[query,search]=useState('');
  const [agent,choose]=useState(),[streams,list]=useState([]),[stream,open]=useState();
  const [chat,show]=useState(),[text,edit]=useState(''),[offline,stale]=useState(false);
  const [detail,inspect]=useState(''),[records,work]=useState();
  const {prefs,save}=React.useContext(Preferences),wide=useWindowDimensions().width>=760;
  const [choice,pick]=useState({}),[catalog,models]=useState([]),[revision,version]=useState(-1);
  const [mode,delivery]=useState('followUp');
  const live=chat?.busy&&chat.activity?.text;
  const boards=React.useMemo(()=>programs(live?[...(chat.messages||[]),{role:'assistant',text:live}]:chat?.messages),[chat?.messages,live]);
  const selected=revision<0?boards.length-1:Math.min(revision,boards.length-1);
  const has=f=>agent?.features?.includes(f);
  const newChat=()=>{creation.current=null;delivery('followUp');version(-1);pick({});edit('');show({messages:[]});work(undefined);open({title:t('Neuer Chat','New chat'),projectId});};
  const drafts=useRef(new Map());
  const enter=s=>{show(null);delivery('followUp');pick({});version(-1);edit(drafts.current.get(JSON.stringify([agent.id,s.id]))||'');open(s);};
  const call=(cap,input)=>ws.peerRequest(agent.id,cap,input);
  useEffect(()=>{
    if(!stream?.id||detail!=='work')return;
    if(!agent.features?.includes('work-list-v1')){work(null);return;}
    let closed=false,timer;
    async function refresh(){
      try{if(AppState.currentState!=='background'){
        const result=await call('messages',{action:'work',streamId:stream.id});
        if(!closed)work(result.records||[]);
      }} catch(e){if(!closed){work(null);if(e.status===401)expired();}}
      finally{if(!closed)timer=setTimeout(refresh,4000);}
    }
    refresh();return()=>{closed=true;clearTimeout(timer);};
  },[stream,detail]);
  useEffect(()=>{
    if(!stream?.id)return;
    let closed=false,timer,pending=false;
    async function refresh(){
      clearTimeout(timer);if(closed||pending||AppState.currentState==='background')return;pending=true;
      try{const result=await call('messages',{action:'read',streamId:stream.id});if(!closed){show(result);stale(false);const title=displayTitle(result.title||stream.title,result.messages);if(title&&title!==stream.title)list(old=>old.map(s=>s.id===stream.id&&s.title!==title?{...s,title}:s));}}
      catch(e){if(!closed){stale(true);if(e.status===401)expired();}}
      finally{pending=false;if(!closed)timer=setTimeout(refresh,2000);}
    }
    const sub=AppState.addEventListener('change',refresh);refresh();return()=>{closed=true;clearTimeout(timer);sub.remove();};
  },[stream]);
  async function selectAgent(a){
    const snapshot=await ws.peerRequest(a.id,'streams',{action:'list'});
    const roster=await ws.peerRequest(a.id,'projects',{action:'list'}).catch(e=>{if([404,405].includes(e.status))return {};throw e;});
    setProjects((roster.projects||[]).filter(p=>!p.deleted&&!p.archived));project(null);creation.current=null;search('');
    list(snapshot.streams.filter(s=>!s.archived&&!s.deleted).sort((a,b)=>b.updatedAt-a.updatedAt));choose({...a,features:snapshot.features||a.features});
  }
  const content={padding:18,gap:10,paddingBottom:40,width:'100%',maxWidth:wide?850:680,alignSelf:'center'};
  const close=()=>inspect('');
  const titleOfChat=displayTitle(chat?.title||stream?.title,chat?.messages)||agent?.name;
  function leave(){if(busy)return;if(stream.id)drafts.current.set(JSON.stringify([agent.id,stream.id]),text);open(null);show(null);work(undefined);edit('');stale(false);follow.current=true;close();}
  async function loadModels(){
    const result=stream.id?await call('messages',{action:'models',streamId:stream.id}):await startup(call,agent.features,{action:'new-chat-models',projectId});
    models(result.models||[]);inspect('models');
  }
  function draft(prompt,separate=false){
    if(busy||typeof prompt!=='string'||!prompt.trim()||prompt.trimStart().startsWith('/'))return;
    if(separate){if(stream.id)drafts.current.set(JSON.stringify([agent.id,stream.id]),text);newChat();}
    edit(old=>old?old+'\n'+prompt:prompt);close();
  }
  function expand(source){version(boards.lastIndexOf(source));inspect('dashboard');}
  function createBoard(){draft(t('Erstelle ein interaktives OpenUI-Dashboard zu folgendem Thema: ','Create an interactive OpenUI dashboard about: '));}
  async function send(){
    let id=stream.id;
    if(!id){
      creation.current??={action:'create',projectId,title:titleFor(text),idempotencyKey:randomUUID()};
      const created=await startup(call,agent.features,creation.current);if(!created.id)throw Error('Missing chat ID');
      id=created.id;const next={...created,title:displayTitle(created.title,[{role:'user',text}])};
      list(old=>[next,...old.filter(s=>s.id!==id)]);open(next);creation.current=null;
      if(choice.model){pick({});if(!await applyModel(call,id,choice))throw Error(t('Modell nicht bestätigt. Entwurf erhalten, bitte Modell prüfen.','Model unconfirmed. Draft retained; check model before sending.'));}
    }
    const intent=chat?.busy?captureDeliveryIntent(agent.features,mode,chat):{};
    if(attempt.current?.text!==text||attempt.current?.streamId!==id||attempt.current?.agent!==agent.id)attempt.current={agent:agent.id,streamId:id,id:randomUUID(),text,intent};
    const result=await call('messages',{action:'send',streamId:id,id:attempt.current.id,text,...attempt.current.intent});
    if(result?.refused)throw Error(String(result.refused));attempt.current=null;edit('');drafts.current.delete(JSON.stringify([agent.id,id]));follow.current=true;
  }
  async function rename(title){const result=await call('streams',{action:'rename',streamId:stream.id,title});if(result?.refused)throw Error(t('Umbenennen abgelehnt','Rename refused'));list(old=>old.map(s=>s.id===stream.id?{...s,title}:s));open({...stream,title});show(old=>({...old,title}));close();}
  if(['settings','models','menu'].includes(detail))return <><Header title={detail==='settings'?t('Einstellungen','Settings'):detail==='models'?t('Modell auswählen','Choose model'):t('Chat verwalten','Chat controls')} back={close}/><Panels key={detail} {...{c,t,run,busy,call,agent,stream,chat,choice,pick,catalog,rename,createBoard,prefs,save,origin,signOut}} title={titleOfChat} page={detail} go={id=>id==='models'?run(loadModels):inspect(id)} insert={command=>{edit(command+text);close();}}/></>;
  if(!agent)return <><Header title="Hayate" right={<Action compact name="settings" label={t('Einstellungen','Settings')} disabled={busy} onPress={()=>inspect('settings')}/>}/>
    <ScrollView contentContainerStyle={content}><Label muted size={13}>{new URL(origin).host}</Label>
      <Label size={30} style={{fontFamily:Platform.OS==='ios'?'Georgia':'serif',marginBottom:10}}>{t('Deine Agenten','Your agents')}</Label>
      <Field name={t('Agenten suchen …','Search agents …')} value={query} onChangeText={search}/>
      {agents.filter(a=>(a.name||a.id).toLowerCase().includes(query.toLowerCase())).map(a=><Entry key={a.id} name="cpu" title={a.name||a.id} online={a.connected} subtitle={a.connected===false?'Offline':a.connected?'Online':t('Chats öffnen','Open chats')} disabled={busy} press={()=>run(()=>selectAgent(a))}/>)}
      {!agents.length&&<Label muted>{t('Keine Agenten verfügbar','No agents available')}</Label>}
    </ScrollView></>;
  if(!stream)return <><Header title={agent.name||agent.id} back={()=>{if(!busy){choose(null);search('');}}}/><ScrollView contentContainerStyle={content}>
    <Action name="plus" primary label={t('Neuer Chat','New chat')} disabled={busy} onPress={newChat}/>
    <Field name={t('Chats suchen …','Search chats …')} value={query} onChangeText={search}/>
    {!!projects.length&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{[{id:null,title:t('Alle Projekte','All projects')},...projects].map(p=><Pressable key={p.id||'all'} onPress={()=>project(p.id)} style={{backgroundColor:projectId===p.id?c.bubble:c.panel,borderRadius:16,padding:10}}><Label size={13} strong={p.id===projectId}>{p.title||p.id}</Label></Pressable>)}</ScrollView>}
    <Label muted size={13}>{t('Unterhaltungen','Conversations')}</Label>
    {streams.filter(s=>(!projectId||s.projectId===projectId)&&(s.title||s.id).toLowerCase().includes(query.toLowerCase())).map(s=><Entry key={s.id} name="message-square" title={s.title||s.id} disabled={busy} press={()=>enter(s)}/>)}
  </ScrollView></>;
  const control=has('order-control-v1')?(orderId,op)=>Alert.alert(t('Auftrag steuern','Control order'),op,[{text:t('Abbrechen','Cancel')},{text:'OK',onPress:()=>run(()=>call('messages',{action:'order',streamId:stream.id,orderId,op}))}]):null;
  const activity=<Activity chat={chat} records={records} c={c} t={t} control={control}/>;
  const board=<BoardPage {...{boards,selected,version,c,t}} act={draft}/>;
  if(!wide&&['work','dashboard'].includes(detail))return <><Header title={detail==='work'?t('Aktivität','Activity'):'Dashboard'} back={close}/>{detail==='work'?activity:board}</>;
  return <View style={[flex,{flexDirection:'row'}]}>{wide&&detail==='dashboard'&&<View style={[flex,{borderRightWidth:1,borderColor:c.line}]}>{board}</View>}<View style={flex}><Header title={titleOfChat} right={<View style={[row,{gap:0}]}>{!!boards.length&&<Action compact name="grid" label="Dashboard" onPress={()=>inspect(detail==='dashboard'?'':'dashboard')}/>}{!!stream.id&&<Action compact name="activity" label={t('Aktivität','Activity')} onPress={()=>inspect(detail==='work'?'':'work')}/>}<Action compact name="more-vertical" label={t('Chat verwalten','Chat controls')} onPress={()=>inspect('menu')}/></View>} back={leave}/>
    <ScrollView ref={history} contentContainerStyle={content} onScroll={({nativeEvent:e})=>{follow.current=e.contentSize.height-e.contentOffset.y-e.layoutMeasurement.height<100;}} scrollEventThrottle={100} onContentSizeChange={()=>{if(follow.current)history.current?.scrollToEnd({animated:false});}}>
    <Pressable disabled={busy||!has(stream.id?'session-model-v1':'new-chat-model-v1')} onPress={()=>run(loadModels)}><Label muted size={13}>{agent.name} · {choice.model||chat?.usage?.model||t('Agentenstandard','Agent default')} {has(stream.id?'session-model-v1':'new-chat-model-v1')?'⌄':''}</Label></Pressable>
    {!chat&&!offline&&<ActivityIndicator color={c.accent}/>}
    {chat&&!chat.messages?.length&&!chat.busy&&<View style={{alignItems:'center',paddingVertical:68,gap:16}}><Mark size={52}/><Label size={25} style={{textAlign:'center',fontFamily:Platform.OS==='ios'?'Georgia':'serif'}}>{t('Was möchtest du heute tun?','What would you like to do today?')}</Label></View>}
    {offline&&<Label style={{color:c.error}}>{t('Verbindung unterbrochen …','Reconnecting …')}</Label>}
    {chat?.messages?.map((m,i)=>{const mine=m.role==='user';return <View key={m.id||i} style={mine?{backgroundColor:c.bubble,borderRadius:18,alignSelf:'flex-end',maxWidth:'90%',padding:13}:{paddingVertical:8,gap:8}}>
      {!mine&&m.role==='assistant'&&<View style={row}><Mark size={22}/><Label strong size={14}>{agent.name||'Hayate'}</Label></View>}
      {!!m.thinking&&<Label muted size={14}>{m.thinking}</Label>}
      {m.toolCalls?.map((tool,i)=><View key={tool.id||i} style={row}><Feather name="tool" color={c.muted} size={15}/><Label muted size={14}>{tool.name}</Label></View>)}
      {!!m.text&&(m.role==='toolResult'||m.notice?<Label selectable muted size={13} style={{fontFamily:Platform.OS==='ios'?'Menlo':'monospace'}}>{m.text}</Label>:<Output c={c} text={m.text} assistant={m.role==='assistant'} act={draft} expand={expand} t={t}/>)}
      {!!m.error&&<Label style={{color:c.error}}>{m.error}</Label>}
    </View>;})}
    {chat?.busy&&<View style={{gap:8}}><Action name="activity" label={t('Hayate arbeitet …','Hayate is working …')} onPress={()=>inspect('work')}/>
      {!!chat.activity?.thinking&&<Label muted size={14}>{chat.activity.thinking}</Label>}
      {!!chat.activity?.text&&<Output c={c} text={chat.activity.text} assistant t={t} act={draft} expand={expand}/>}
    </View>}
    {chat?.dialogs?.map(q=><Question key={`${q.id}:${q.generation}`} question={q} busy={busy||offline} submit={answer=>run(()=>call(...dialogAnswerRequest(agent.features,stream.id,q,answer)))}/>)}
    </ScrollView>
    <View style={[row,{margin:12,borderWidth:1,borderColor:c.line,borderRadius:24,backgroundColor:c.panel,padding:6}]}>
      <TextInput editable={!busy} multiline style={{flex:1,fontSize:16,color:c.text,padding:10,maxHeight:130}} placeholderTextColor={c.muted} value={text} onChangeText={edit} placeholder={t('Nachricht an Hayate …','Message Hayate …')}/>
      {chat?.busy && canControlTurn(agent.features)&&<Action compact name="square" label={t('Stoppen','Stop')} disabled={busy} onPress={()=>run(()=>call(...stopRequest(agent.features,stream.id,chat.controlRef)))}/>}
      {chat?.busy&&has('turn-control-v1')&&<Pressable onPress={()=>delivery(mode==='steer'?'followUp':'steer')}><Label muted size={12}>{mode==='steer'?t('Steuern','Steer'):t('Danach','Queue')}</Label></Pressable>}
      <Action primary compact name="arrow-up" label={t('Senden','Send')} disabled={busy||!text.trim()||offline||chat?.busy&&!has('turn-control-v1')} onPress={()=>run(send)}/>
    </View></View>{wide&&detail==='work'&&<View style={{width:330,backgroundColor:c.panel}}>{activity}</View>}</View>;
}
registerRootComponent(App);
