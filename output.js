import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Linking, Platform } from 'react-native';
import { marked } from 'marked';
import {Dashboard} from './boards';

const mono=Platform.OS==='ios'?'Menlo':'monospace';
const str=v=>['string','number'].includes(typeof v)?String(v):'';
function link(url){
  try {const u=new URL(url);if(['https:','http:','mailto:'].includes(u.protocol)&&!u.username&&!u.password)return ()=>Linking.openURL(u.href).catch(()=>{});}catch{}
}
function Inline({tokens,c}) {
  return tokens.map((v,i)=>{
    const go=v.type==='link' && link(v.href);
    const style=v.type==='strong'?{fontWeight:'700'}:v.type==='em'?{fontStyle:'italic'}:v.type==='del'?{textDecorationLine:'line-through'}:v.type==='codespan'?{fontFamily:mono,backgroundColor:c.bubble}:go?{color:c.accent,textDecorationLine:'underline'}:{};
    return <Text key={i} style={style} onPress={go||undefined}>{v.type==='br'?'\n':v.tokens?<Inline tokens={v.tokens} c={c}/>:str(v.text??v.raw)}</Text>;
  });
}
function Grid({rows,c}) {
  return <ScrollView horizontal><View style={{borderRadius:10,overflow:'hidden',borderWidth:1,borderColor:c.line}}>{rows.map((r,i)=><View key={i} style={{flexDirection:'row',backgroundColor:i%2?c.bg:c.panel}}>{r.map((v,j)=><Text key={j} selectable style={{color:c.text,padding:10,width:142,fontSize:14,fontWeight:i?'400':'600'}}>{v}</Text>)}</View>)}</View></ScrollView>;
}
function Code({value,c,language}) {
  return <View style={{backgroundColor:c.panel,borderRadius:12,borderColor:c.line,borderWidth:1,padding:12,gap:8}}>
    <Text style={{color:c.muted,fontSize:12}}>{language||'Code'}</Text>
    <ScrollView horizontal><Text selectable style={{fontFamily:mono,color:c.text,fontSize:13,lineHeight:20}}>{value}</Text></ScrollView>
  </View>;
}
function Blocks({tokens,c,assistant,t,act,expand,docked}) {
  return tokens.map((v,i)=>{
    if(v.type==='space')return null;
    if(v.type==='code'){
      if(assistant&&v.lang?.trim().toLowerCase()==='openui')return <View key={i} style={{gap:10}}><Pressable accessibilityRole="button" style={{minHeight:44,justifyContent:'center'}} onPress={()=>expand(v.text)}><Text style={{color:c.accent,fontWeight:'600'}}>▦  Dashboard  ↗</Text></Pressable>{!docked&&<Dashboard source={v.text} c={c} t={t} act={act}/>}</View>;
      return <Code key={i} c={c} language={v.lang} value={v.text}/>;
    }
    if(v.type==='hr')return <View key={i} style={{height:1,backgroundColor:c.line}}/>;
    if(v.type==='table')return <Grid key={i} c={c} rows={[v.header,...v.rows].map(r=>r.map(cell=><Inline tokens={cell.tokens} c={c}/>))}/>;
    if(v.type==='blockquote')return <View key={i} style={{borderLeftWidth:3,borderColor:c.accent,paddingLeft:12}}><Blocks tokens={v.tokens} {...{c,assistant,t,act,expand,docked}}/></View>;
    if(v.type==='list')return <View key={i} style={{gap:6}}>{v.items.map((item,j)=><View key={j} style={{flexDirection:'row',gap:8}}><Text style={{color:c.accent,lineHeight:24}}>{item.task?(item.checked?'☑':'☐'):v.ordered?`${Number(v.start)+j}.`:'•'}</Text><View style={{flex:1}}><Blocks tokens={item.tokens} {...{c,assistant,t,act,expand,docked}}/></View></View>)}</View>;
    const heading=v.type==='heading';return <Text key={i} selectable style={{color:c.text,fontSize:heading?Math.max(17,25-v.depth*2):16,fontWeight:heading?'600':'400',lineHeight:heading?30:24}}>{v.tokens?<Inline tokens={v.tokens} c={c}/>:str(v.text??v.raw)}</Text>;
  });
}
export const Output=React.memo(function Output({text,c,assistant=false,t,act,expand,docked}){
  const tokens=useMemo(()=>{try{if(text.length<150000)return marked.lexer(text);}catch{}return [{type:'text',text}];},[text]);
  return <View style={{gap:9}}><Blocks tokens={tokens} c={c} docked={docked} assistant={assistant} t={t} act={act} expand={expand}/></View>;
});
export function Activity({chat,records,c,t,control}){
  const usage=chat?.usage,totals=usage?.totals||{};
  const [jobs,tab]=useState(false);
  const entries=records?.filter(r=>!!(r.backgroundJob||r.source==='job-run')===jobs);
  return <ScrollView contentContainerStyle={{padding:18,gap:12}}>
    <View style={{backgroundColor:c.panel,borderRadius:16,padding:16,gap:6}}>
      <Text style={{color:c.text,fontSize:19,fontWeight:'600'}}>{chat?.busy?t('In Arbeit …','Working …'):t('Bereit','Ready')}</Text>
      <Text style={{color:c.muted}}>{[usage?.model,usage?.thinkingLevel].filter(Boolean).join(' · ')}</Text>
      <Text style={{color:c.accent}}>{[['↑',totals.input],['↓',totals.output],['Cache',totals.cacheRead],[t('Kontext','Context'),usage?.tokens]].filter(([,n])=>Number.isFinite(n)).map(([k,n])=>`${k} ${n.toLocaleString()}`).join('   ')||t('Noch keine Verbrauchsdaten','No usage reported yet')}</Text>
      {Object.entries(chat?.activity?.tools||{}).filter(([,n])=>n).map(([k,n])=><Text key={k} style={{color:c.text}}>{k} × {n}</Text>)}
    </View>
    <View style={{flexDirection:'row',gap:10}}>{[t('Agenten','Agents'),'Jobs'].map((label,i)=><Pressable key={i} onPress={()=>tab(!!i)} style={{flex:1,padding:12,backgroundColor:jobs===!!i?c.bubble:c.panel,borderRadius:12}}><Text style={{color:c.accent,fontWeight:'600',textAlign:'center'}}>{label}</Text></Pressable>)}</View>
    {!entries?.length&&<Text style={{color:c.muted}}>{records===null?t('Nicht verfügbar','Not available'):records?t('Keine Einträge','No entries'):t('Wird geladen …','Loading …')}</Text>}
    {entries?.map(r=><View key={r.id} style={{padding:14,backgroundColor:c.panel,borderRadius:14,gap:6}}>
      <Text style={{color:c.accent,fontWeight:'600'}}>{[r.source,r.jobState||r.state].filter(Boolean).join(' · ')}</Text><Text style={{color:c.text}}>{r.goal||r.title||r.model}</Text>
      {!!control&&!!r.orderId&&r.actions?.filter(op=>['start','stop','done'].includes(op)).map(op=><Pressable key={op} onPress={()=>control(r.orderId,op)}><Text style={{color:c.accent,padding:9}}>{op==='start'?t('Starten','Start'):op==='stop'?t('Stoppen','Stop'):t('Abschließen','Finish')}</Text></Pressable>)}
      {r.tasks?.map((task,i)=><Text key={task.id||i} style={{color:c.muted}}>{task.state} · {task.title||task.label||task.name}</Text>)}
    </View>)}
  </ScrollView>;
}
