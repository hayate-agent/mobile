import React,{useState} from 'react';
import {View,Text,Pressable,TextInput,ScrollView,Linking,Alert} from 'react-native';
import {parseExpression,tokenize,split} from '@openuidev/lang-core';
import {marked} from 'marked';
const text=x=>['string','number'].includes(typeof x)?String(x):'';
const array=x=>Array.isArray(x)?x:[];
const color=(x,c)=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x)?x:c.accent;
export function programs(messages){
  const result=[];
  for(const m of messages||[]){
    if(m.role!=='assistant'||typeof m.text!=='string'||!/openui/i.test(m.text)||m.text.length>150000)continue;
    try{marked.walkTokens(marked.lexer(m.text),v=>{if(v.type==='code'&&v.lang?.trim().toLowerCase()==='openui'&&v.text.trim())result.push(v.text);});}catch{}
  }
  return result.slice(-50);
}
// Interpret data, not code. Unknown components do not discard their siblings.
export function dashboard(source){
  if(source.length>80000)throw Error('limit');
  const statements=new Map(split(tokenize(source)).map(s=>[s.id,parseExpression(s.tokens)]));
  let budget=1800;
  function read(v,depth=0){
    if(depth>32||--budget<0)throw Error('limit');
    if(!v)return null;
    const child=x=>read(x,depth+1);
    if(v.k==='Ref')return child(statements.get(v.n));
    if(v.k==='Arr')return v.els.map(child);
    if(v.k==='Obj')return Object.fromEntries(v.entries.filter(([key])=>['name','values','color','required'].includes(key)).map(([key,val])=>[key,child(val)]));
    if(['Bool','Str','Num'].includes(v.k))return v.v;
    if(v.k==='Comp')return {name:v.name,args:v.args.map(child)};
    return null;
  }
  const result=read(statements.get('root')||statements.values().next().value);
  if(!result?.name)throw Error('empty');return result;
}
function Item({node,c,t,values,set,act}){
  const [tab,select]=useState(0);
  if(!node?.name||!Array.isArray(node.args))return <Text style={{color:c.text}}>{text(node)}</Text>;
  const {name,args:[a,b,d,e,f]}=node;
  const card={borderWidth:1,borderColor:c.line,backgroundColor:c.panel,borderRadius:15,padding:14,gap:9};
  const title={color:c.text,fontSize:17,fontWeight:'600'};
  const body={color:c.text,fontSize:16,lineHeight:24};
  const one=(n,key)=> <Item key={key} node={n} c={c} t={t} values={values} set={set} act={act}/>;
  const children=items=>array(items).map(one);
  const button=(label,press,key=label,active=false)=><Pressable accessibilityRole="button" key={key} onPress={press} style={{padding:11,backgroundColor:active?c.accent:c.bubble,borderRadius:11}}><Text style={{color:active?c.bg:c.accent,fontWeight:'600'}}>{label}</Text></Pressable>;
  const hint=()=> <Text style={{color:c.muted}}>{name} · {t('Im Web verfügbar','Available on the web')}</Text>;
  if(name==='Tabs')return <View style={{gap:10}}><ScrollView horizontal contentContainerStyle={{gap:6}}>{array(a).map((item,i)=>button(text(item?.args?.[0]),()=>select(i),i,i===tab))}</ScrollView>{children(a?.[tab]?.args?.[1])}</View>;
  if(['Stack','Buttons'].includes(name))return <View style={{gap:10}}>{children(a)}</View>;
  if(name==='Grid')return <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{array(a).map((n,i)=><View key={i} style={{minWidth:140,flexGrow:1,flexBasis:n?.name==='Metric'?'45%':'100%'}}>{one(n,i)}</View>)}</View>;
  if(name==='Panel'||name==='TabPanel')return <View style={[card,{borderTopColor:color(d,c),borderTopWidth:2}]}><Text style={title}>{text(a)}</Text>{children(b)}</View>;
  if(name==='Metric')return <View style={card}><Text style={{color:c.muted}}>{text(a)}</Text><Text style={{color:c.text,fontSize:26,fontWeight:'600'}}>{text(b)}</Text>{!!text(d)&&<Text style={{color:color(f,c)}}>{text(d)}</Text>}</View>;
  if(name==='Progress'){
    const ratio=typeof b==='number'&&Number.isFinite(b)?Math.max(0,Math.min(1,b/(typeof d==='number'&&d>0?d:100))):0;
    return <View style={card}><Text style={body}>{text(a)} · {text(e)||`${Math.round(ratio*100)}%`}</Text><View style={{height:6,backgroundColor:c.line,borderRadius:5}}><View style={{height:6,backgroundColor:color(f,c),width:`${ratio*100}%`,borderRadius:5}}/></View></View>;
  }
  if(['BarChart','LineChart','PieChart'].includes(name)){
    const pie=name==='PieChart',sets=pie?[{values:b}]:array(b);
    if(sets.length*array(a).length>1800)return hint();
    const max=Math.max(1,...sets.flatMap(s=>array(s?.values)).filter(Number.isFinite).map(Math.abs));
    return <View style={card}><Text style={title}>{text(pie?e:d)}</Text>{sets.map((s,i)=><View key={i} style={{gap:8}}>{!!text(s?.name)&&<Text style={{color:c.muted}}>{s.name}</Text>}{array(a).map((label,j)=>{const v=s?.values?.[j];return <View key={j} style={{gap:4}}><Text style={{color:c.text}}>{text(label)} · {text(v)}</Text><View style={{backgroundColor:c.line,borderRadius:5}}><View style={{height:7,borderRadius:5,backgroundColor:color(pie?d?.[j]:s?.color,c),width:`${Number.isFinite(v)?100*Math.abs(v)/max:0}%`}}/></View></View>;})}</View>)}</View>;
  }
  if(name==='Table'||name==='Heatmap')return <ScrollView horizontal><View style={card}>{[a,...array(b)].map((r,i)=><View key={i} style={{flexDirection:'row',gap:8}}>{array(r).map((cell,j)=><Text key={j} selectable style={{width:130,color:c.text,fontWeight:i?'400':'700'}}>{text(cell)}</Text>)}{name==='Table'&&i>0&&!!text(d?.[i-1])&&button(text(e)||'Chat',()=>act(d[i-1],true))}</View>)}</View></ScrollView>;
  if(name==='Form')return <View style={card}>{children(d)}{one(b,'buttons')}</View>;
  if(name==='FormControl')return <View style={{gap:6}}><Text style={title}>{text(a)}</Text>{one(b,'control')}{!!text(d)&&<Text style={{color:c.muted}}>{text(d)}</Text>}</View>;
  if(name==='Input'||name==='TextArea')return d==='password'?hint():<TextInput multiline={name==='TextArea'} style={{...body,borderWidth:1,borderColor:c.line,borderRadius:10,padding:10}} placeholder={text(b)} placeholderTextColor={c.muted} value={values[text(a)]||''} onChangeText={v=>set({...values,[text(a)]:v})}/>;
  if(name==='Select')return <View style={{gap:5}}>{array(b).map((o,i)=>button(text(o?.args?.[1])||text(o?.args?.[0]),()=>set({...values,[text(a)]:text(o?.args?.[0])}),i,values[text(a)]===o?.args?.[0]))}</View>;
  if(name==='Button'||name==='Btn'){
    if(b?.name==='OpenUrl'){
      let url;try{url=new URL(b.args[0]);}catch{return hint();}
      if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return hint();
      return button(text(a),()=>Alert.alert(text(a),url.href,[{text:t('Abbrechen','Cancel')},{text:t('Öffnen','Open'),onPress:()=>Linking.openURL(url.href).catch(()=>{})}]));
    }
    if(b && !['ToAssistant','StartChat'].includes(b.name))return hint();
    return button(text(a),()=>act([text(b?.args?.[0])||text(a),...Object.entries(values).map(([k,v])=>`${k}: ${v}`)].join('\n'),b?.name==='StartChat'));
  }
  if(name==='Tag')return <Text style={{color:c.accent,backgroundColor:c.bubble,padding:7,borderRadius:8,alignSelf:'flex-start'}}>{text(a)}</Text>;
  if(['Text','TextContent','Notice','Heading','Callout'].includes(name))return <Text selectable style={[body,name==='Heading'&&{...title,fontSize:21},name==='Text'&&b===true&&{color:c.muted},d===true&&{fontWeight:'600'}]}>{name==='Callout'&&text(b)?`${b}\n`:''}{text(a)}</Text>;
  return hint();
}
export function Dashboard({source,c,t,act}){
  const [values,set]=useState({});
  let node;try{node=dashboard(source);}catch{return <Text style={{color:c.muted}}>{t('Vorschau nicht verfügbar','Preview unavailable')}</Text>;}
  return <Item node={node} c={c} t={t} act={act} values={values} set={set}/>;
}
