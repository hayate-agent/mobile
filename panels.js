import React,{useState} from 'react';
import {FlatList,ScrollView,View,Text,Pressable,TextInput} from 'react-native';
import {Dashboard} from './boards';
import {applyModel} from './controls.mjs';

export function Panels({page,go,c,t,run,busy,call,agent,stream,chat,title,choice,pick,catalog,rename,createBoard,insert,prefs,save,origin,signOut}){
 const [filter,search]=useState(''),[name,setName]=useState(title),[model,choose]=useState();
 const header={fontWeight:'600',color:c.text,fontSize:18,marginVertical:8};
 const field={color:c.text,padding:14,borderRadius:12,borderColor:c.line,borderWidth:1,fontSize:16};
 const button=(label,press,active=false,key=label)=><Pressable accessibilityRole="button" disabled={busy} key={key} onPress={press} style={({pressed})=>({padding:15,borderRadius:14,opacity:pressed?.7:1,backgroundColor:active?c.bubble:c.panel})}><Text style={{fontWeight:'500',fontSize:16,color:active?c.accent:c.text}}>{active?'✓  ':''}{label}</Text></Pressable>;
 const content={padding:18,gap:10,width:'100%',alignSelf:'center',maxWidth:650};
 if(page==='models')return model?<ScrollView contentContainerStyle={content}><Text style={header}>{model.ref}</Text><Text style={{color:c.muted}}>Thinking</Text>{['',...(model.reasoning||[])].map(level=>button(level||t('Standard','Default'),()=>run(async()=>{
   const next={model:model.ref,...(level?{thinking:level}:{})};
   if(stream.id&&!await applyModel(call,stream.id,next))throw Error(t('Auswahl nicht bestätigt','Selection unconfirmed'));
   pick(next);go('');
 }),!!level&&level===(choice.thinking||chat?.usage?.thinkingLevel)))}{button(t('Andere Modelle','Other models'),()=>choose(null))}</ScrollView>:<><View style={{padding:14}}><TextInput style={field} placeholderTextColor={c.muted} placeholder={t('Modell suchen …','Search models …')} autoCapitalize="none" autoCorrect={false} value={filter} onChangeText={search}/></View><FlatList keyboardShouldPersistTaps="handled" data={catalog.filter(m=>m.ref.toLowerCase().includes(filter.toLowerCase()))} keyExtractor={m=>m.ref} contentContainerStyle={content} ListEmptyComponent={<Text style={{color:c.muted}}>{t('Keine Modelle gefunden','No models found')}</Text>} renderItem={({item:m})=>button(m.ref,()=>choose(m),m.ref===(choice.model||chat?.usage?.model))}/></>;
 if(page==='settings')return <ScrollView contentContainerStyle={content}><Text style={header}>{t('Darstellung','Appearance')}</Text>
 {['system','light','dark'].map((m,i)=>button(t(['System','Hell','Dunkel'][i],['System','Light','Dark'][i]),()=>save({mode:m}),(prefs.mode||'system')===m))}
 <Text style={header}>{t('Farbpalette','Palette')}</Text>{['green','blue'].map((p,i)=>button(i?t('Blau','Blue'):t('Grün','Green'),()=>save({palette:p}),(prefs.palette||'green')===p))}
 <Text style={header}>{t('Verbindung','Connection')}</Text><Text style={{color:c.muted}}>{origin}</Text>{button(t('Abmelden','Sign out'),signOut)}</ScrollView>;
 return <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">
 {button(t('Dashboard erstellen','Create dashboard'),createBoard)}
 {agent.features?.includes(stream.id?'session-model-v1':'new-chat-model-v1')&&button(t('Modell und Thinking','Model and thinking'),()=>go('models'))}
 {stream.id&&agent.features?.includes('rename-streams')&&<><Text style={header}>{t('Chatname','Chat name')}</Text><TextInput style={field} value={name} onChangeText={setName} maxLength={120}/>{!!name.trim()&&button(t('Umbenennen','Rename'),()=>run(()=>rename(name.trim())))}</>}
 {agent.features?.includes('background-jobs-v1')&&button(t('Hintergrundjob vorbereiten','Prepare background job'),()=>insert('/jobs run '))}
 {button(t('Einstellungen','Settings'),()=>go('settings'))}</ScrollView>;
}
export function BoardPage({boards,selected,version,c,t,act}){
 const [raw,toggle]=useState(false);
 return <ScrollView contentContainerStyle={{padding:16,gap:14}}><View style={{flexDirection:'row',alignItems:'center',gap:12}}>
 <Pressable disabled={selected<=0} onPress={()=>version(selected-1)} style={{padding:10}}><Text style={{color:c.accent,fontSize:22}}>‹</Text></Pressable>
 <Text style={{color:c.text,flex:1}}>Dashboard {selected+1} / {boards.length}</Text>
 <Pressable disabled={selected>=boards.length-1} onPress={()=>version(selected+1)} style={{padding:10}}><Text style={{color:c.accent,fontSize:22}}>›</Text></Pressable></View>
 {boards[selected]&&<Dashboard key={selected} source={boards[selected]} c={c} t={t} act={act}/>}
 <Pressable onPress={()=>toggle(!raw)}><Text style={{color:c.accent}}>{raw?t('Code ausblenden','Hide source'):t('Code anzeigen','Show source')}</Text></Pressable>{raw&&<Text selectable style={{color:c.text}}>{boards[selected]}</Text>}
 </ScrollView>;
}
