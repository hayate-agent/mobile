import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Keyboard,
  Linking,
  PanResponder,
  useWindowDimensions,
  Settings,
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  DeviceEventEmitter,
  NativeModules,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
  useColorScheme,
  ActivityIndicator,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

let windowFold = {};
if (Platform.OS === 'android') DeviceEventEmitter.addListener('HayateWindowLayout', value => { windowFold = value; });
import { registerRootComponent } from 'expo';
import { fetch } from 'expo/fetch';
import { randomUUID } from 'expo-crypto';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { connect, serverOrigin } from '@hayate-agent/sdk/http';
import { dialogAnswerRequest, stopRequest, canControlTurn, captureDeliveryIntent } from '@hayate-agent/sdk/agent';
import * as FS from 'expo-file-system/legacy';
import { Activity, Output } from './output';
import { programs } from './boards';
import { Navigation, Sheet, Panels, BoardPage, chatCaption } from './panels';
import { applyModel, displayTitle, startup, titleFor } from './controls.mjs';

if (!globalThis.crypto) globalThis.crypto = {};
globalThis.crypto.randomUUID ??= randomUUID;
const de = (
  Platform.OS === 'ios'
    ? Settings.get('AppleLanguages')?.[0] ||
      Settings.get('AppleLocale') ||
      Intl.DateTimeFormat().resolvedOptions().locale
    : Intl.DateTimeFormat().resolvedOptions().locale
).startsWith('de');
const t = (german, english) => (de ? german : english);
const icon = require('./icon.png');
const saved = FS.documentDirectory + 'hayate-server.json';
const light = {
  bg: '#fafaf8',
  panel: '#f0f1ed',
  text: '#252c29',
  muted: '#637069',
  line: '#d9dfd9',
  accent: '#266453',
  bubble: '#e8eee9',
  error: '#a63232',
};
const dark = {
  bg: '#171b19',
  panel: '#1d2420',
  text: '#e0e7e1',
  muted: '#9faea4',
  line: '#35423a',
  accent: '#98ceaf',
  bubble: '#25382d',
  error: '#ffaaaa',
};
const Preferences = React.createContext({});
const preferencesFile = FS.documentDirectory + 'preferences.json';
function theme() {
  const system = useColorScheme(),
    { prefs = {} } = React.useContext(Preferences);
  const c = (prefs.mode === 'system' || !prefs.mode ? system : prefs.mode) === 'dark' ? dark : light;
  return prefs.palette === 'blue'
    ? { ...c, accent: c === dark ? '#94c4ff' : '#295d9e', bubble: c === dark ? '#253449' : '#e7eff9' }
    : c;
}
const flex = { flex: 1 },
  row = { flexDirection: 'row', alignItems: 'center', gap: 12 };
function Label({ children, size = 16, muted = false, strong = false, style, ...rest }) {
  const c = theme();
  return (
    <Text
      {...rest}
      style={[
        {
          color: muted ? c.muted : c.text,
          fontSize: size,
          lineHeight: Math.round(size * 1.38),
          fontWeight: strong ? '600' : '400',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
function Mark({ size = 34 }) {
  return (
    <Image
      source={icon}
      accessibilityLabel="Hayate"
      style={{ width: size, height: size, borderRadius: size * 0.27 }}
    />
  );
}
function Action({ name, label, onPress, primary = false, compact = false, disabled = false, children }) {
  const c = theme();
  return (
    <Pressable
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        row,
        {
          minHeight: compact ? 44 : 50,
          minWidth: 44,
          paddingHorizontal: compact ? 9 : 15,
          justifyContent: 'center',
          borderRadius: compact ? 22 : 15,
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
          backgroundColor: primary ? c.accent : pressed ? c.bubble : 'transparent',
        },
      ]}
    >
      <Feather name={name} size={compact ? 20 : 18} color={primary ? c.bg : c.accent} />
      {!compact && (
        <Label strong style={{ color: primary ? c.bg : c.accent }}>
          {label}
        </Label>
      )}
      {children}
    </Pressable>
  );
}
function Field({ name, ...props }) {
  const c = theme();
  return (
    <TextInput
      autoCorrect={false}
      autoCapitalize="none"
      placeholderTextColor={c.muted}
      accessibilityLabel={name}
      placeholder={name}
      style={{
        color: c.text,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 14,
        backgroundColor: c.panel,
        padding: 15,
        fontSize: 16,
      }}
      {...props}
    />
  );
}
function Header({ title, back, right }) {
  const c = theme();
  return (
    <View
      style={[row, { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 0.5, borderColor: c.line }]}
    >
      {back ? <Action compact name="chevron-left" label={t('Zurück', 'Back')} onPress={back} /> : <Mark />}
      <Label strong size={19} style={flex} numberOfLines={1}>
        {title}
      </Label>
      {right}
    </View>
  );
}
function App() {
  const [prefs, set] = useState(null),
    latest = useRef({}),
    writes = useRef(Promise.resolve());
  useEffect(() => {
    FS.readAsStringAsync(preferencesFile)
      .then((s) => {
        const parsed = JSON.parse(s);
        if (parsed && typeof parsed === 'object') latest.current = parsed;
      })
      .catch(() => {})
      .finally(() => set(latest.current));
  }, []);
  function save(change) {
    const next = { ...latest.current, ...change };
    latest.current = next;
    set(next);
    writes.current = writes.current
      .then(() => FS.writeAsStringAsync(preferencesFile, JSON.stringify(next)))
      .catch(() => Alert.alert(t('Speichern fehlgeschlagen', 'Save failed')));
  }
  if (!prefs) return null;
  return (
    <Preferences.Provider value={{ prefs, save }}>
      <SafeAreaProvider><Home /></SafeAreaProvider>
    </Preferences.Provider>
  );
}
function Home() {
  const c = theme(),
    [permission, ask] = useCameraPermissions();
  const [mode, setMode] = useState('pair'),
    [server, setServer] = useState(''),
    [code, setCode] = useState('');
  const [username, user] = useState(''),
    [password, secret] = useState('');
  const [profile, select] = useState(null),
    [error, warn] = useState(''),
    [busy, working] = useState(true);
  const lock = useRef(false),
    scanned = useRef(false);
  async function run(action) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    warn('');
    try {
      await action();
    } catch (e) {
      warn(e.status === 401 ? t('Bitte erneut anmelden.', 'Please sign in again.') : e.message);
      if (e.status === 401) select(null);
    } finally {
      lock.current = false;
      working(false);
    }
  }
  async function login(address, grant = '', credentials = false) {
    const origin = serverOrigin(address.trim());
    setServer(origin);
    const client = connect(origin, async (url, opts) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        return await fetch(url, { ...opts, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    });
    if (grant) await client.redeem(grant.trim());
    else if (credentials) await client.login(username, password);
    setCode('');
    secret('');
    if (!(await client.auth()).authenticated)
      throw Error(t('Bitte anmelden oder koppeln.', 'Sign in or pair this phone.'));
    const ws = await client.workspace(),
      agents = await ws.agents();
    if (
      ws.capabilities['local-agent-protocol-v1'] === 1 &&
      ws.capabilities['local-agent'] !== false &&
      !agents.some((a) => a.id === 'local')
    )
      agents.unshift({ id: 'local', name: t('Server-Agent', 'Server agent') });
    await FS.writeAsStringAsync(saved, JSON.stringify({ origin }));
    select({ origin, client, ws, agents });
  }
  useEffect(() => {
    void run(async () => {
      if ((await FS.getInfoAsync(saved)).exists) await login(JSON.parse(await FS.readAsStringAsync(saved)).origin);
    });
  }, []);
  const { save: savePrefs } = React.useContext(Preferences);
  const signOut = () =>
    run(async () => {
      try {
        await profile.client.logout();
      } finally {
        savePrefs({ last: null });
        select(null);
        user('');
        await FS.deleteAsync(saved, { idempotent: true });
      }
    });
  function changeMode(value) {
    setMode(value);
    warn('');
    secret('');
    setCode('');
  }
  const pairing = mode === 'pair';
  return (
    <SafeAreaView
      style={[
        flex,
        { backgroundColor: c.bg },
      ]}
    >
      <StatusBar barStyle={c.bg === dark.bg ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={flex}>
        {!!error && (
          <Label accessibilityRole="alert" style={{ color: c.error, padding: 12 }}>
            {error}
          </Label>
        )}
        {busy && <ActivityIndicator color={c.accent} />}
        {profile ? (
          <Chats {...profile} run={run} busy={busy} signOut={signOut} expired={() => select(null)} />
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: 'center',
              padding: 26,
              gap: 14,
              width: '100%',
              maxWidth: 480,
              alignSelf: 'center',
            }}
          >
            <View style={{ alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Mark size={70} />
              <Label size={32} strong>
                Hayate
              </Label>
              <Label muted size={16} style={{ textAlign: 'center' }}>
                {t('Deine Agenten. Auch unterwegs.', 'Your agents, wherever you go.')}
              </Label>
            </View>
            {mode === 'scan' && permission?.granted ? (
              <>
                <CameraView
                  style={{ height: 270 }}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => {
                    if (scanned.current) return;
                    scanned.current = true;
                    changeMode('pair');
                    try {
                      const info = JSON.parse(data),
                        origin = serverOrigin(info.origin);
                      if (!/^[\w-]{32}$/.test(info.code)) throw Error();
                      user('');
                      setServer(origin);
                      setCode(info.code);
                    } catch {
                      warn(t('Ungültiger QR-Code.', 'Invalid QR code.'));
                    }
                  }}
                />
                <Action name="x" label={t('Abbrechen', 'Cancel')} onPress={() => changeMode('pair')} />
              </>
            ) : (
              <>
                {pairing && (
                  <>
                    <Action
                      name="camera"
                      primary
                      disabled={busy}
                      label={t('QR-Code scannen', 'Scan QR code')}
                      onPress={() =>
                        run(async () => {
                          if (!permission?.granted && !(await ask()).granted)
                            throw Error(t('Kamerazugriff erforderlich.', 'Camera access required.'));
                          scanned.current = false;
                          changeMode('scan');
                        })
                      }
                    />
                    <Label muted size={13} style={{ textAlign: 'center' }}>
                      {t('oder manuell verbinden', 'or connect manually')}
                    </Label>
                  </>
                )}
                <Field
                  name={t('Server-Adresse', 'Server address')}
                  keyboardType="url"
                  editable={!busy}
                  value={server}
                  onChangeText={(v) => {
                    setServer(v);
                    setCode('');
                    secret('');
                  }}
                />
                {pairing ? (
                  <Field
                    name={t('Kopplungscode', 'Pairing code')}
                    editable={!busy}
                    secureTextEntry
                    value={code}
                    onChangeText={setCode}
                  />
                ) : (
                  <>
                    <Field
                      name={t('Benutzername', 'Username')}
                      editable={!busy}
                      value={username}
                      onChangeText={user}
                    />
                    <Field
                      name={t('Passwort', 'Password')}
                      editable={!busy}
                      secureTextEntry
                      value={password}
                      onChangeText={secret}
                    />
                  </>
                )}
                <Action
                  name="arrow-right"
                  primary={!pairing || !!code}
                  disabled={busy || !server || (!pairing && (!username || !password))}
                  label={t('Verbinden', 'Connect')}
                  onPress={() => run(() => login(server, code, !pairing))}
                />
                <Action
                  name={pairing ? 'key' : 'grid'}
                  disabled={busy}
                  label={
                    pairing
                      ? t('Mit Passwort anmelden', 'Sign in with password')
                      : t('Gerät koppeln', 'Pair device')
                  }
                  onPress={() => changeMode(pairing ? 'password' : 'pair')}
                />
              </>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Question({ question: q, submit, busy }) {
  const [value, change] = useState(q.prefill ?? '');
  if (!['select', 'confirm', 'input', 'editor'].includes(q.method)) return null;
  return (
    <View style={{ gap: 8 }}>
      <Label strong>{q.title || t('Rückfrage', 'Agent question')}</Label>
      <Label>{q.message}</Label>
      {q.method === 'confirm' ? (
        [true, false].map((confirmed) => (
          <Action
            key={String(confirmed)}
            name={confirmed ? 'check' : 'x'}
            disabled={busy}
            label={confirmed ? t('Bestätigen', 'Confirm') : t('Ablehnen', 'Decline')}
            onPress={() => submit({ confirmed })}
          />
        ))
      ) : q.method === 'select' ? (
        q.options?.map((option) => (
          <Action
            key={option}
            name="chevron-right"
            label={option}
            disabled={busy}
            onPress={() => submit({ value: option })}
          />
        ))
      ) : (
        <>
          <Field name={t('Antwort', 'Answer')} value={value} onChangeText={change} />
          <Action name="send" disabled={busy} label={t('Antworten', 'Reply')} onPress={() => submit({ value })} />
        </>
      )}
    </View>
  );
}
function Chats({ ws, agents, run, busy, expired, signOut, origin }) {
  const c = theme(),
    attempt = useRef(),
    creation = useRef(),
    history = useRef(),
    follow = useRef(true);
  const [projects, setProjects] = useState([]),
    [projectId, project] = useState(null);
  const [drawer, slide] = useState(false),
    [collapsed, collapse] = useState(false),
    [starting, boot] = useState(true);
  const composer = useRef(),
    initialized = useRef(false),
    searchRef = useRef();
  const [agent, choose] = useState(),
    [streams, list] = useState([]),
    [stream, open] = useState();
  const [chat, show] = useState(),
    [text, edit] = useState(''),
    [offline, stale] = useState(false);
  const [detail, inspect] = useState(''),
    [records, work] = useState();
  const { prefs, save } = React.useContext(Preferences),
    { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [fold, setFold] = useState(windowFold);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = DeviceEventEmitter.addListener('HayateWindowLayout', setFold);
    setFold(windowFold);
    NativeModules.HayateWindow?.replay();
    return () => sub.remove();
  }, []);
  const book = fold.vertical === true && fold.left-insets.left >= 240 && width-fold.right-insets.right >= 300;
  const tabletop = fold.vertical === false && fold.top-insets.top >= 190 && height-fold.bottom-insets.bottom >= 136;
  const wide = book || (!tabletop && width >= 740 && height >= 500), short = height < 500;
  const split = wide && ['work', 'dashboard'].includes(detail);
  const sidebar = book ? !split : wide && !collapsed && (!split || width >= 1050);
  const seam = book ? fold.right-fold.left : 0;
  const favKey = JSON.stringify(['favorites', origin, agent?.id]);
  const favorites = prefs[favKey] || [];
  const toggleFavorite = (id) => {
    const chat = streams.find((s) => s.id === id);
    Alert.alert(chat?.title || t('Chat', 'Chat'), undefined, [
      {
        text: favorites.includes(id)
          ? t('Aus Favoriten entfernen', 'Remove from favorites')
          : t('Zu Favoriten hinzufügen', 'Add to favorites'),
        onPress: () =>
          save({ [favKey]: favorites.includes(id) ? favorites.filter((k) => k !== id) : [id, ...favorites] }),
      },
      { text: t('Abbrechen', 'Cancel'), style: 'cancel' },
    ]);
  };
  const [choice, pick] = useState({}),
    [catalog, models] = useState([]),
    [revision, version] = useState(-1);
  const [mode, delivery] = useState('followUp');
  const live = chat?.busy && chat.activity?.text;
  const boards = React.useMemo(
    () => programs(live ? [...(chat.messages || []), { role: 'assistant', text: live }] : chat?.messages),
    [chat?.messages, live],
  );
  const selected = revision < 0 ? boards.length - 1 : Math.min(revision, boards.length - 1);
  const has = (f) => agent?.features?.includes(f);
  const drafts = useRef(new Map());
  const draftKey = (a, s) => JSON.stringify([a.id, s.id || null, s.id ? null : s.projectId]);
  function visit(s, a = agent) {
    if (busy && agent === a) return;
    if (agent && stream)
      drafts.current.set(draftKey(agent, stream), {
        text,
        choice,
        creation: creation.current,
        attempt: attempt.current,
      });
    const restored = drafts.current.get(draftKey(a, s));
    creation.current = restored?.creation;
    attempt.current = restored?.attempt;
    delivery('followUp');
    version(-1);
    pick(restored?.choice || {});
    edit(restored?.text || '');
    stale(false);
    follow.current = true;
    work(undefined);
    inspect('');
    slide(false);
    if (!stream || s.id !== stream.id || a.id !== agent?.id) show(s.id ? null : { messages: [] });
    open(s);
    Keyboard.dismiss();
  }
  const fresh = (id) => ({ title: t('Neuer Chat', 'New chat'), projectId: id });
  const newChat = () => {
    visit(fresh(projectId));
    requestAnimationFrame(() => composer.current?.focus());
  };
  useEffect(() => {
    if (agent && stream) save({ last: { origin, agent: agent.id, stream: stream.id || null } });
  }, [agent?.id, stream?.id]);
  useEffect(() => {
    if (busy || initialized.current || !agents.length) return;
    initialized.current = true;
    const last = prefs.last?.origin === origin ? prefs.last : null;
    const initial =
      agents.find((a) => a.id === last?.agent && a.connected !== false) ||
      agents.find((a) => a.connected === true) ||
      agents.find((a) => a.connected !== false);
    if (!initial) {
      boot(false);
      return;
    }
    run(() => selectAgent(initial, initial.id === last?.agent ? last.stream : null)).finally(() => boot(false));
  }, [busy, agents]);
  const call = (cap, input) => ws.peerRequest(agent.id, cap, input);
  useEffect(() => {
    if (!stream?.id || detail !== 'work') return;
    if (!agent.features?.includes('work-list-v1')) {
      work(null);
      return;
    }
    let closed = false,
      timer;
    async function refresh() {
      try {
        if (AppState.currentState !== 'background') {
          const result = await call('messages', { action: 'work', streamId: stream.id });
          if (!closed) work(result.records || []);
        }
      } catch (e) {
        if (!closed) {
          work(null);
          if (e.status === 401) expired();
        }
      } finally {
        if (!closed) timer = setTimeout(refresh, 4000);
      }
    }
    refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [stream, detail]);
  useEffect(() => {
    if (!stream?.id) return;
    let closed = false,
      timer,
      pending = false;
    async function refresh() {
      clearTimeout(timer);
      if (closed || pending || AppState.currentState === 'background') return;
      pending = true;
      try {
        const result = await call('messages', { action: 'read', streamId: stream.id });
        if (!closed) {
          show(result);
          stale(false);
          const title = displayTitle(result.title || stream.title, result.messages);
          if (title && title !== stream.title)
            list((old) => old.map((s) => (s.id === stream.id && s.title !== title ? { ...s, title } : s)));
        }
      } catch (e) {
        if (!closed) {
          stale(true);
          if (e.status === 401) expired();
        }
      } finally {
        pending = false;
        if (!closed) timer = setTimeout(refresh, 2000);
      }
    }
    const sub = AppState.addEventListener('change', refresh);
    refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
      sub.remove();
    };
  }, [stream]);
  async function selectAgent(a, resume) {
    const snapshot = await ws.peerRequest(a.id, 'streams', { action: 'list' });
    const roster = await ws.peerRequest(a.id, 'projects', { action: 'list' }).catch((e) => {
      if ([404, 405].includes(e.status)) return {};
      throw e;
    });
    const available = snapshot.streams
      .filter((s) => !s.archived && !s.deleted)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    setProjects((roster.projects || []).filter((p) => !p.deleted && !p.archived));
    project(null);
    list(available);
    choose({ ...a, features: snapshot.features || a.features });
    visit(available.find((s) => s.id === resume) || fresh(null), a);
  }
  const content = {
    padding: 18,
    gap: 10,
    paddingBottom: 40,
    width: '100%',
    maxWidth: wide ? 850 : 680,
    alignSelf: 'center',
  };
  const close = () => inspect('');
  const titleOfChat = displayTitle(chat?.title || stream?.title, chat?.messages) || agent?.name;
  function toggleNav() {
    Keyboard.dismiss();
    if (book) { if (split) close(); else inspect('agents'); }
    else if (sidebar) collapse(true);
    else if (wide) {
      close();
      collapse(false);
    } else slide(!drawer);
  }
  function pickAgent(a) {
    if (!a) {
      Keyboard.dismiss();
      slide(false);
      inspect('agents');
    } else if (a.id === agent?.id) close();
    else run(() => selectAgent(a));
  }
  const swipe = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.x0 < 34 && g.dx > 16 && Math.abs(g.dy) < 10,
        onPanResponderRelease: (_, g) => {
          if (g.dx > 52) {
            Keyboard.dismiss();
            slide(true);
          }
        },
      }),
    [],
  );
  useEffect(() => {
    if (wide) slide(false);
  }, [wide]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (detail) {
        close();
        return true;
      }
      if (drawer) {
        slide(false);
        return true;
      }
      if (stream?.id && !busy) {
        newChat();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  });
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (
        !url.startsWith('hayate-key://local/') ||
        busy ||
        !agent ||
        !stream ||
        detail === 'agents' ||
        detail === 'settings' ||
        detail === 'menu' ||
        detail === 'models'
      )
        return;
      const key = url.slice('hayate-key://local/'.length);
      if (key === 'n') newChat();
      if (key === 'b') toggleNav();
      if (key === ',') {
        slide(false);
        inspect('settings');
      }
      if (key === 'k') {
        if (!sidebar && !drawer) toggleNav();
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (key.startsWith('drop/') && !drawer) {
        try {
          draft(decodeURIComponent(key.slice(5)));
        } catch {}
      }
    });
    return () => sub.remove();
  });
  async function loadModels() {
    const result = stream.id
      ? await call('messages', { action: 'models', streamId: stream.id })
      : await startup(call, agent.features, { action: 'new-chat-models', projectId: stream.projectId });
    models(result.models || []);
    inspect('models');
  }
  function draft(prompt, separate = false) {
    if (busy || typeof prompt !== 'string' || !prompt.trim() || prompt.trimStart().startsWith('/')) return;
    if (separate) newChat();
    edit((old) => (old ? old + '\n' + prompt : prompt));
    close();
    requestAnimationFrame(() => composer.current?.focus());
  }
  function expand(source) {
    version(boards.lastIndexOf(source));
    inspect('dashboard');
  }
  function createBoard() {
    draft(
      t(
        'Erstelle ein interaktives OpenUI-Dashboard zu folgendem Thema: ',
        'Create an interactive OpenUI dashboard about: ',
      ),
    );
  }
  async function send() {
    let id = stream.id;
    if (!id) {
      creation.current ??= {
        action: 'create',
        projectId: stream.projectId,
        title: titleFor(text),
        idempotencyKey: randomUUID(),
      };
      const created = await startup(call, agent.features, creation.current);
      if (!created.id) throw Error('Missing chat ID');
      id = created.id;
      const next = { ...created, title: displayTitle(created.title, [{ role: 'user', text }]) };
      drafts.current.delete(draftKey(agent, stream));
      list((old) => [next, ...old.filter((s) => s.id !== id)]);
      open(next);
      creation.current = null;
      if (choice.model) {
        pick({});
        if (!(await applyModel(call, id, choice)))
          throw Error(
            t(
              'Modell nicht bestätigt. Entwurf erhalten, bitte Modell prüfen.',
              'Model unconfirmed. Draft retained; check model before sending.',
            ),
          );
      }
    }
    const intent = chat?.busy ? captureDeliveryIntent(agent.features, mode, chat) : {};
    if (attempt.current?.text !== text || attempt.current?.streamId !== id || attempt.current?.agent !== agent.id)
      attempt.current = { agent: agent.id, streamId: id, id: randomUUID(), text, intent };
    const result = await call('messages', {
      action: 'send',
      streamId: id,
      id: attempt.current.id,
      text,
      ...attempt.current.intent,
    });
    if (result?.refused) throw Error(String(result.refused));
    attempt.current = null;
    edit('');
    drafts.current.delete(draftKey(agent, { id }));
    follow.current = true;
  }
  async function rename(title) {
    const result = await call('streams', { action: 'rename', streamId: stream.id, title });
    if (result?.refused) throw Error(t('Umbenennen abgelehnt', 'Rename refused'));
    list((old) => old.map((s) => (s.id === stream.id ? { ...s, title } : s)));
    open({ ...stream, title });
    show((old) => ({ ...old, title }));
    close();
  }
  const nav = (showAgents) => (
    <Navigation
      key={showAgents ? 'agents' : agent?.id}
      {...{
        c,
        t,
        agent,
        agents,
        streams,
        projects,
        projectId,
        stream,
        visit,
        pickAgent,
        busy,
        drawer,
        showAgents,
        favorites,
        toggleFavorite,
        searchRef,
      }}
      start={newChat}
      selectProject={(id) => {
        project(id);
        if (!stream.id) visit(fresh(id));
      }}
      close={showAgents ? close : toggleNav}
      settings={() => {
        slide(false);
        inspect('settings');
      }}
    />
  );
  const sheet = ['settings', 'models', 'menu', 'agents'].includes(detail) && (
    <Sheet c={c} close={close} wide={wide}>
      {detail === 'agents' ? (
        nav(true)
      ) : (
        <>
          <Header
            title={
              detail === 'settings'
                ? t('Einstellungen', 'Settings')
                : detail === 'models'
                  ? t('Modell auswählen', 'Choose model')
                  : t('Chat verwalten', 'Chat controls')
            }
            back={close}
          />
          <Panels
            key={detail}
            {...{
              c,
              t,
              run,
              busy,
              call,
              agent,
              stream,
              chat,
              choice,
              pick,
              catalog,
              rename,
              createBoard,
              prefs,
              save,
              origin,
              signOut,
            }}
            title={titleOfChat}
            page={detail}
            go={(id) => (id === 'models' ? run(loadModels) : inspect(id))}
            insert={(command) => {
              edit(command + text);
              close();
            }}
          />
        </>
      )}
    </Sheet>
  );
  if (!agent || !stream)
    return (
      <>
        {sheet}
        <Header
          title="Hayate"
          right={
            <Action
              compact
              name="settings"
              label={t('Einstellungen', 'Settings')}
              onPress={() => inspect('settings')}
            />
          }
        />
        {starting && agents.length ? <ActivityIndicator color={c.accent} /> : nav(true)}
      </>
    );
  const control = has('order-control-v1')
    ? (orderId, op) =>
        Alert.alert(t('Auftrag steuern', 'Control order'), op, [
          { text: t('Abbrechen', 'Cancel') },
          {
            text: 'OK',
            onPress: () => run(() => call('messages', { action: 'order', streamId: stream.id, orderId, op })),
          },
        ])
    : null;
  const activity = <Activity chat={chat} records={records} c={c} t={t} control={control} />;
  const board = <BoardPage {...{ boards, selected, version, c, t }} act={draft} />;
  if (!wide && ['work', 'dashboard'].includes(detail))
    return (
      <>
        <Header title={detail === 'work' ? t('Aktivität', 'Activity') : 'Dashboard'} back={close} />
        {detail === 'work' ? activity : board}
      </>
    );
  const recent = streams.filter((s) => !projectId || s.projectId === projectId).slice(0, 4);
  const canModel = has(stream.id ? 'session-model-v1' : 'new-chat-model-v1');
  const model = choice.model || chat?.usage?.model || t('Agentenstandard', 'Agent default');
  const agentName = agent.name || agent.id;
  const folder = projects.find((p) => p.id === stream.projectId);
  return (
    <View style={[flex, { flexDirection: 'row' }]} {...(!wide ? swipe.panHandlers : {})}>
      {sheet}
      {drawer && !wide && (
        <Sheet drawer c={c} close={() => slide(false)}>
          {nav(false)}
        </Sheet>
      )}
      {sidebar && (
        <View style={{ width: book ? fold.left-insets.left : width >= 1100 ? 290 : 258, marginRight: seam, borderRightWidth: 0.5, borderColor: c.line }}>
          {nav(false)}
        </View>
      )}
      <View style={flex}>
        <View
          style={[
            row,
            {
              paddingHorizontal: 6,
              gap: 0,
              minHeight: short ? 44 : 60,
              borderBottomWidth: 0.5,
              borderColor: c.line,
            },
          ]}
        >
          {!sidebar && (
            <Action
              compact
              name={wide ? 'sidebar' : 'menu'}
              label={t('Navigation', 'Navigation')}
              onPress={toggleNav}
            />
          )}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => pickAgent(null)}
            style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
          >
            <Label strong size={17} numberOfLines={1}>
              {stream.id ? titleOfChat : agentName + '  ⌄'}
            </Label>
            {!short && (
              <Label muted size={13} numberOfLines={1}>
                {[stream.id ? agentName + '  ⌄' : t('Neuer Chat', 'New chat'), folder?.title]
                  .filter(Boolean)
                  .join(' · ')}
              </Label>
            )}
          </Pressable>
          {!!boards.length && (
            <Action
              compact
              name="grid"
              label="Dashboard"
              onPress={() => inspect(detail === 'dashboard' ? '' : 'dashboard')}
            />
          )}
          {!!stream.id && (
            <Action
              compact
              name="activity"
              label={t('Aktivität', 'Activity')}
              onPress={() => inspect(detail === 'work' ? '' : 'work')}
            />
          )}
          {!sidebar && (
            <Action compact name="edit" label={t('Neuer Chat', 'New chat')} disabled={busy} onPress={newChat} />
          )}
          <Action
            compact
            name="more-horizontal"
            label={t('Chat verwalten', 'Chat controls')}
            disabled={busy}
            onPress={() => inspect('menu')}
          />
        </View>
        <ScrollView
          key={JSON.stringify([agent.id, stream.id])}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          ref={history}
          contentContainerStyle={content}
          onScroll={({ nativeEvent: e }) => {
            follow.current = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 100;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (follow.current && chat?.messages?.length) history.current?.scrollToEnd({ animated: false });
          }}
        >
          {!chat && !offline && <ActivityIndicator color={c.accent} />}
          {chat && !chat.messages?.length && !chat.busy && (
            <View style={{ paddingTop: short ? 2 : wide ? 80 : 30, gap: 15 }}>
              {!short && <Mark size={44} />}
              <Label
                size={short ? 24 : wide ? 38 : 31}
                style={{ letterSpacing: -0.8, fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' }}
              >
                {t('Woran möchtest du arbeiten?', 'What would you like to work on?')}
              </Label>
              <View style={[row, { flexWrap: 'wrap', gap: 8 }]}>
                {[
                  ['grid', t('Dashboard erstellen', 'Create dashboard'), createBoard],
                  ['cpu', t('Agent wechseln', 'Switch agent'), () => pickAgent(null)],
                ].map(([name, label, fn]) => (
                  <Pressable
                    accessibilityRole="button"
                    key={name}
                    disabled={busy}
                    onPress={fn}
                    style={[
                      row,
                      {
                        gap: 8,
                        borderRadius: 22,
                        minHeight: 44,
                        paddingHorizontal: 14,
                        borderWidth: 1,
                        borderColor: c.line,
                      },
                    ]}
                  >
                    <Feather name={name} size={16} color={c.accent} />
                    <Label size={14}>{label}</Label>
                  </Pressable>
                ))}
              </View>
              {!sidebar && !!recent.length && (
                <View style={{ marginTop: 16 }}>
                  <Label muted strong size={14}>
                    {t('Zuletzt geöffnet', 'Recent chats')}
                  </Label>
                  {recent.map((s) => (
                    <Pressable
                      key={s.id}
                      disabled={busy}
                      accessibilityRole="button"
                      onLongPress={() => toggleFavorite(s.id)}
                      onPress={() => visit(s)}
                      style={[row, { minHeight: 54, borderBottomColor: c.line, borderBottomWidth: 0.5 }]}
                    >
                      <Feather
                        name={favorites.includes(s.id) ? 'star' : 'message-square'}
                        size={17}
                        color={c.muted}
                      />
                      <View style={[flex, { paddingVertical: 8 }]}>
                        <Label numberOfLines={1}>{s.title || s.id}</Label>
                        {!!chatCaption(s, projects) && (
                          <Label muted size={13} numberOfLines={1}>
                            {chatCaption(s, projects)}
                          </Label>
                        )}
                      </View>
                      <Feather name="chevron-right" size={16} color={c.muted} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}
          {offline && <Label style={{ color: c.error }}>{t('Verbindung unterbrochen …', 'Reconnecting …')}</Label>}
          {chat?.messages?.map((m, i) => {
            const mine = m.role === 'user';
            return (
              <View
                key={m.id || i}
                style={
                  mine
                    ? {
                        backgroundColor: c.bubble,
                        borderRadius: 18,
                        alignSelf: 'flex-end',
                        maxWidth: '90%',
                        padding: 13,
                      }
                    : { paddingVertical: 8, gap: 8 }
                }
              >
                {!mine && m.role === 'assistant' && (
                  <View style={row}>
                    <Mark size={22} />
                    <Label strong size={14}>
                      {agent.name || 'Hayate'}
                    </Label>
                  </View>
                )}
                {!!m.thinking && (
                  <Label muted size={14}>
                    {m.thinking}
                  </Label>
                )}
                {m.toolCalls?.map((tool, i) => (
                  <View key={tool.id || i} style={row}>
                    <Feather name="tool" color={c.muted} size={15} />
                    <Label muted size={14}>
                      {tool.name}
                    </Label>
                  </View>
                ))}
                {!!m.text &&
                  (m.role === 'toolResult' || m.notice ? (
                    <Label
                      selectable
                      muted
                      size={13}
                      style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}
                    >
                      {m.text}
                    </Label>
                  ) : (
                    <Output
                      c={c}
                      docked={split && detail === 'dashboard'}
                      text={m.text}
                      assistant={m.role === 'assistant'}
                      act={draft}
                      expand={expand}
                      t={t}
                    />
                  ))}
                {!!m.error && <Label style={{ color: c.error }}>{m.error}</Label>}
              </View>
            );
          })}
          {chat?.busy && (
            <View style={{ gap: 8 }}>
              <Action
                name="activity"
                label={t('Hayate arbeitet …', 'Hayate is working …')}
                onPress={() => inspect('work')}
              />
              {!!chat.activity?.thinking && (
                <Label muted size={14}>
                  {chat.activity.thinking}
                </Label>
              )}
              {!!chat.activity?.text && (
                <Output
                  c={c}
                  docked={split && detail === 'dashboard'}
                  text={chat.activity.text}
                  assistant
                  t={t}
                  act={draft}
                  expand={expand}
                />
              )}
            </View>
          )}
          {chat?.dialogs?.map((q) => (
            <Question
              key={`${q.id}:${q.generation}`}
              question={q}
              busy={busy || offline}
              submit={(answer) => run(() => call(...dialogAnswerRequest(agent.features, stream.id, q, answer)))}
            />
          ))}
        </ScrollView>
        {tabletop && <View style={{height:fold.bottom-fold.top}}/>}
        <View
          style={{
            height:tabletop ? height-fold.bottom-insets.bottom : undefined,
            justifyContent:tabletop?'center':undefined,
            alignSelf: 'center',
            width: '100%',
            maxWidth: 820,
            paddingHorizontal: 12,
            paddingVertical: short ? 3 : 10,
          }}
        >
          <View
            style={{
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 24,
              backgroundColor: c.panel,
              padding: 6,
              flexDirection: short ? 'row' : 'column',
              alignItems: short ? 'center' : 'stretch',
            }}
          >
            <TextInput
              ref={composer}
              editable={!busy}
              multiline
              style={{
                flex: short ? 1 : undefined,
                fontSize: 17,
                color: c.text,
                padding: 10,
                minHeight: 44,
                maxHeight: short ? 66 : 132,
              }}
              placeholderTextColor={c.muted}
              value={text}
              onChangeText={edit}
              placeholder={t('Nachricht an ', 'Message ') + agentName + ' …'}
            />
            <View style={[row, { gap: 4, width: short ? '46%' : '100%' }]}>
              <Pressable
                accessibilityRole="button"
                disabled={busy || !canModel}
                onPress={() => run(loadModels)}
                style={[row, { gap: 6, flex: 1, minHeight: 44, paddingHorizontal: 10 }]}
              >
                <Feather name="layers" color={c.accent} size={16} />
                <Label style={{ flexShrink: 1 }} muted size={13} numberOfLines={1}>
                  {model.split('/').pop()}
                  {choice.thinking ? ' · ' + choice.thinking : ''}
                </Label>
                {canModel && <Feather name="chevron-down" size={14} color={c.muted} />}
              </Pressable>
              {chat?.busy && canControlTurn(agent.features) && (
                <Action
                  compact
                  name="square"
                  label={t('Stoppen', 'Stop')}
                  disabled={busy}
                  onPress={() => run(() => call(...stopRequest(agent.features, stream.id, chat.controlRef)))}
                />
              )}
              {chat?.busy && has('turn-control-v1') && (
                <Pressable
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}
                  onPress={() => delivery(mode === 'steer' ? 'followUp' : 'steer')}
                >
                  <Label muted size={12}>
                    {mode === 'steer' ? t('Steuern', 'Steer') : t('Danach', 'Queue')}
                  </Label>
                </Pressable>
              )}
              <Action
                primary
                compact
                name="arrow-up"
                label={t('Senden', 'Send')}
                disabled={busy || !text.trim() || offline || (chat?.busy && !has('turn-control-v1'))}
                onPress={() => run(send)}
              />
            </View>
          </View>
        </View>
      </View>
      {split && (
        <View
          style={{
            width: book ? width-fold.right-insets.right : Math.min(420, Math.max(300, width * 0.32)),
            marginLeft: seam,
            borderLeftWidth: 0.5,
            borderColor: c.line,
            backgroundColor: c.bg,
          }}
        >
          <Header
            title={detail === 'work' ? t('Aktivität', 'Activity') : 'Dashboard'}
            right={<Action compact name="x" label={t('Schließen', 'Close')} onPress={close} />}
          />
          {detail === 'work' ? activity : board}
        </View>
      )}
    </View>
  );
}
registerRootComponent(App);
