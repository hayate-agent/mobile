import 'react-native-url-polyfill/auto';
import React, { useEffect, useState, useRef } from 'react';
import { AppState, Button, SafeAreaView, ScrollView, Text, TextInput, View } from 'react-native';
import { registerRootComponent } from 'expo';
import { fetch } from 'expo/fetch';
import { randomUUID } from 'expo-crypto';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { connect, serverOrigin } from '@hayate-agent/sdk/http';
import { dialogAnswerRequest, stopRequest, canControlTurn } from '@hayate-agent/sdk/agent';

if (!globalThis.crypto) globalThis.crypto = {};
globalThis.crypto.randomUUID ??= randomUUID;
const field = { borderWidth: 1, borderColor: '#98a3b2', borderRadius: 10, padding: 12, color: '#16213b' };
function App() {
  const [permission, ask] = useCameraPermissions();
  const [scan, scanning] = useState(false), [server, setServer] = useState(''), [code, setCode] = useState('');
  const [username, user] = useState(''), [password, secret] = useState('');
  const [profile, select] = useState(null), [error, warn] = useState(''), [busy, working] = useState(false);
  async function run(action) {
    working(true); warn('');
    try { await action(); } catch (e) { warn(e.message); if (e.status === 401) select(null); } finally { working(false); }
  }
  async function login() {
    const origin = serverOrigin(server), client = connect(origin, fetch);
    if (code) await client.redeem(code.trim());
    else if (username) await client.login(username, password);
    setCode(''); secret('');
    if (!(await client.auth()).authenticated) throw Error('Sign in or pair this phone.');
    const ws = await client.workspace();
    const agents = await ws.agents();
    if (ws.capabilities['local-agent-protocol-v1'] === 1 && ws.capabilities['local-agent'] !== false && !agents.some(a => a.id === 'local')) agents.unshift({ id: 'local', name: 'Server agent' });
    select({ origin, client, ws, agents });
  }
  return <SafeAreaView style={{ flex: 1, backgroundColor: 'white' }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, gap: 14 }}>
    <Text style={{ fontSize: 28, fontWeight: '700' }}>Hayate</Text>
    {!!error && <Text accessibilityRole="alert" style={{ color: '#b22028' }}>{error}</Text>}
    {profile ? <>
      <Text>{profile.origin}</Text>
      <Button disabled={busy} title="Sign out" onPress={() => run(async () => { try { await profile.client.logout(); } finally { select(null); } })}/>
      <Chats {...profile} run={run} busy={busy} expired={() => select(null)}/>
    </> : <>
      {scan && permission?.granted && <CameraView style={{ height: 280 }} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => {
        scanning(false);
        try {
          const info = JSON.parse(data); const origin = serverOrigin(info.origin);
          if (!/^[\w-]{32}$/.test(info.code)) throw Error();
          user(''); secret(''); setServer(origin); setCode(info.code); warn('');
        } catch { warn('Invalid Hayate QR code'); }
      }}/>}
      <Button disabled={busy} title={scan ? 'Cancel' : 'Scan pairing QR'} onPress={() => run(async () => scanning(!scan && (permission?.granted || (await ask()).granted)))}/>
      <TextInput editable={!busy} style={field} autoCapitalize="none" placeholder="https://server.example" value={server} onChangeText={v => { setServer(v); setCode(''); secret(''); }}/>
      <TextInput editable={!busy} style={field} autoCapitalize="none" secureTextEntry placeholder="Pairing code" value={code} onChangeText={setCode}/>
      {!code && <><TextInput editable={!busy} style={field} placeholder="Username" autoCapitalize="none" value={username} onChangeText={user}/>
      <TextInput editable={!busy} style={field} secureTextEntry placeholder="Password" value={password} onChangeText={secret}/></>}
      <Button disabled={busy || scan} title={code ? 'Pair with displayed server' : 'Connect'} onPress={() => run(login)}/>
    </>}
  </ScrollView></SafeAreaView>;
}

function Question({ question: q, submit, busy }) {
  const [value, change] = useState(q.prefill ?? '');
  if (!['select', 'confirm', 'input', 'editor'].includes(q.method)) return null;
  return <View style={{ gap: 8 }}><Text>{q.title || 'Agent question'}</Text><Text>{q.message}</Text>
    {q.method === 'confirm' ? [true, false].map(confirmed => <Button key={String(confirmed)} disabled={busy} title={confirmed ? 'Confirm' : 'Decline'} onPress={() => submit({ confirmed })}/>)
      : q.method === 'select' ? q.options?.map(option => <Button key={option} title={option} disabled={busy} onPress={() => submit({ value: option })}/>)
      : <><TextInput style={field} value={value} onChangeText={change}/><Button disabled={busy} title="Answer" onPress={() => submit({ value })}/></>}
  </View>;
}

function Chats({ ws, agents, run, busy, expired }) {
  const attempt = useRef(), creation = useRef();
  const [projects, setProjects] = useState([]), [projectId, project] = useState(null);
  const [agent, choose] = useState(), [streams, list] = useState([]), [stream, open] = useState();
  const [chat, show] = useState(), [text, edit] = useState(''), [offline, stale] = useState(false);
  const call = (cap, input) => ws.peerRequest(agent.id, cap, input);
  useEffect(() => {
    if (!stream) return;
    let closed = false, timer, pending = false;
    async function refresh() {
      clearTimeout(timer);
      if (closed || pending || AppState.currentState === 'background') return;
      pending = true;
      try {
        const result = await call('messages', { action: 'read', streamId: stream.id });
        if (!closed) { show(result); stale(false); }
      } catch (e) { if (!closed) { stale(true); if (e.status === 401) expired(); } }
      finally { pending = false; if (!closed) timer = setTimeout(refresh, 3500); }
    }
    const sub = AppState.addEventListener('change', refresh); refresh();
    return () => { closed = true; clearTimeout(timer); sub.remove(); };
  }, [stream]);
  const button = (label, action, key = label) => <Button key={key} disabled={busy} title={label} onPress={() => run(action)}/>;
  if (!agent) return agents.length ? agents.map(a => button(a.name || a.id, async () => {
    const snapshot = await ws.peerRequest(a.id, 'streams', { action: 'list' });
    const roster = await ws.peerRequest(a.id, 'projects', { action: 'list' }).catch(e => { if ([404, 405].includes(e.status)) return {}; throw e; });
    setProjects(roster.projects || []); project(null); creation.current = null;
    list(snapshot.streams); choose({ ...a, features: snapshot.features || a.features });
  }, a.id)) : <Text>No agents available</Text>;
  if (!stream) return <>{button('All agents', () => choose(null))}
    {button('All chats', () => project(null))}
    {projects.map(p => button((projectId === p.id ? '✓ ' : '') + (p.title || p.id), () => project(p.id), p.id))}
    {button('New chat', async () => {
      if (creation.current?.projectId !== projectId) creation.current = { action: 'create', projectId, title: 'New chat', idempotencyKey: randomUUID() };
      const s = await call('streams', creation.current); creation.current = null; list([s, ...streams]); open(s);
    })}
    {streams.filter(s => !projectId || s.projectId === projectId).map(s => button(s.title || s.id, () => open(s), s.id))}</>;
  return <View style={{ gap: 12 }}>
    {button('Chats', () => { open(null); show(null); edit(''); stale(false); })}
    <Text>{agent.name} · {stream.title}</Text>{offline && <Text>Connection lost. Refreshing…</Text>}
    {chat?.messages?.map((m, i) => <Text selectable key={m.id || i}>{m.role}: {m.text}</Text>)}
    <TextInput style={field} editable={!busy} multiline value={text} onChangeText={edit} placeholder="Message"/>
    {chat?.dialogs?.map(q => <Question key={`${q.id}:${q.generation}`} question={q} busy={busy || offline} submit={answer => run(() => call(...dialogAnswerRequest(agent.features, stream.id, q, answer)))}/>)}
    {!!text.trim() && button('Send', async () => {
      if (attempt.current?.text !== text || attempt.current?.streamId !== stream.id || attempt.current?.agent !== agent.id) {
        attempt.current = { agent: agent.id, streamId: stream.id, id: randomUUID(), text };
      }
      const { id } = attempt.current;
      await call('messages', { action: 'send', streamId: stream.id, id, text }); attempt.current = null; edit('');
    })}
    {chat?.busy && canControlTurn(agent.features) && button('Stop', () => call(...stopRequest(agent.features, stream.id, chat.controlRef)))}
  </View>;
}
registerRootComponent(App);
