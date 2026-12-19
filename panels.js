import React, { useState } from 'react';
import Feather from '@expo/vector-icons/Feather';
import { Modal, KeyboardAvoidingView, Platform, AccessibilityInfo, Linking } from 'react-native';
import { nativeBuildVersion, nativeApplicationVersion } from 'expo-application';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlatList, ScrollView, View, Text, Pressable, TextInput } from 'react-native';
import { Dashboard } from './boards';
import { applyModel } from './controls.mjs';

export function Panels({
  page,
  go,
  c,
  t,
  run,
  busy,
  call,
  agent,
  stream,
  chat,
  title,
  choice,
  pick,
  catalog,
  rename,
  createBoard,
  insert,
  prefs,
  save,
  origin,
  signOut,
}) {
  const [filter, search] = useState(''),
    [name, setName] = useState(title),
    [model, choose] = useState();
  const header = { fontWeight: '600', color: c.text, fontSize: 18, marginVertical: 8 };
  const field = {
    color: c.text,
    padding: 14,
    borderRadius: 12,
    borderColor: c.line,
    borderWidth: 1,
    fontSize: 16,
  };
  const button = (label, press, active = false, key = label) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      key={key}
      onPress={press}
      style={({ pressed }) => ({
        padding: 15,
        borderRadius: 14,
        opacity: pressed ? 0.7 : 1,
        backgroundColor: active ? c.bubble : c.panel,
      })}
    >
      <Text style={{ fontWeight: '500', fontSize: 16, color: active ? c.accent : c.text }}>
        {active ? '✓  ' : ''}
        {label}
      </Text>
    </Pressable>
  );
  const content = { padding: 18, gap: 10, width: '100%', alignSelf: 'center', maxWidth: 650 };
  if (page === 'models')
    return model ? (
      <ScrollView contentContainerStyle={content}>
        <Text style={header}>{model.ref}</Text>
        <Text style={{ color: c.muted }}>Thinking</Text>
        {['', ...(model.reasoning || [])].map((level) =>
          button(
            level || t('Standard', 'Default'),
            () =>
              run(async () => {
                const next = { model: model.ref, ...(level ? { thinking: level } : {}) };
                if (stream.id && !(await applyModel(call, stream.id, next)))
                  throw Error(t('Auswahl nicht bestätigt', 'Selection unconfirmed'));
                pick(next);
                go('');
              }),
            !!level && level === (choice.thinking || chat?.usage?.thinkingLevel),
          ),
        )}
        {button(t('Andere Modelle', 'Other models'), () => choose(null))}
      </ScrollView>
    ) : (
      <>
        <View style={{ padding: 14 }}>
          <TextInput
            style={field}
            placeholderTextColor={c.muted}
            placeholder={t('Modell suchen …', 'Search models …')}
            autoCapitalize="none"
            autoCorrect={false}
            value={filter}
            onChangeText={search}
          />
        </View>
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={catalog.filter((m) => m.ref.toLowerCase().includes(filter.toLowerCase()))}
          keyExtractor={(m) => m.ref}
          contentContainerStyle={content}
          ListEmptyComponent={
            <Text style={{ color: c.muted }}>{t('Keine Modelle gefunden', 'No models found')}</Text>
          }
          renderItem={({ item: m }) =>
            button(m.ref, () => choose(m), m.ref === (choice.model || chat?.usage?.model))
          }
        />
      </>
    );
  if (page === 'settings')
    return (
      <ScrollView contentContainerStyle={content}>
        <Text style={header}>{t('Darstellung', 'Appearance')}</Text>
        {['system', 'light', 'dark'].map((m, i) =>
          button(
            t(['System', 'Hell', 'Dunkel'][i], ['System', 'Light', 'Dark'][i]),
            () => save({ mode: m }),
            (prefs.mode || 'system') === m,
          ),
        )}
        <Text style={header}>{t('Farbpalette', 'Palette')}</Text>
        {['green', 'blue'].map((p, i) =>
          button(
            i ? t('Blau', 'Blue') : t('Grün', 'Green'),
            () => save({ palette: p }),
            (prefs.palette || 'green') === p,
          ),
        )}
        <Text style={header}>{t('Verbindung', 'Connection')}</Text>
        <Text style={{ color: c.muted }}>{origin}</Text>
        {button(t('Abmelden', 'Sign out'), signOut)}
        {Platform.OS==='android'&&<>
          <Text style={header}>Hayate {nativeApplicationVersion} · Build {nativeBuildVersion}</Text>
          {process.env.EXPO_PUBLIC_ANDROID_RELEASES?.startsWith('https://') && button(t('Android-Updates öffnen','Open Android updates'),()=>run(()=>Linking.openURL(process.env.EXPO_PUBLIC_ANDROID_RELEASES)))}
        </>}
      </ScrollView>
    );
  return (
    <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">
      {button(t('Dashboard erstellen', 'Create dashboard'), createBoard)}
      {agent.features?.includes(stream.id ? 'session-model-v1' : 'new-chat-model-v1') &&
        button(t('Modell und Thinking', 'Model and thinking'), () => go('models'))}
      {stream.id && agent.features?.includes('rename-streams') && (
        <>
          <Text style={header}>{t('Chatname', 'Chat name')}</Text>
          <TextInput style={field} value={name} onChangeText={setName} maxLength={120} />
          {!!name.trim() && button(t('Umbenennen', 'Rename'), () => run(() => rename(name.trim())))}
        </>
      )}
      {agent.features?.includes('background-jobs-v1') &&
        button(t('Hintergrundjob vorbereiten', 'Prepare background job'), () => insert('/jobs run '))}
      {button(t('Einstellungen', 'Settings'), () => go('settings'))}
    </ScrollView>
  );
}
export function chatCaption(s, projects) {
  const date = new Date(s.updatedAt);
  const stamp =
    s.updatedAt && Number.isFinite(date.getTime())
      ? date.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
      : '';
  return [projects.find((p) => p.id === s.projectId)?.title, stamp].filter(Boolean).join(' · ');
}

export function Navigation({
  c,
  t,
  agent,
  agents,
  streams,
  projects,
  stream,
  projectId,
  selectProject,
  visit,
  start,
  pickAgent,
  settings,
  busy,
  showAgents,
  close,
  drawer,
  favorites,
  toggleFavorite,
  searchRef,
}) {
  const [query, search] = useState('');
  const [folders, expand] = useState(false);
  const icon = (name, color = c.muted, size = 18) => <Feather name={name} color={color} size={size} />;
  const caption = (s) => (
    <Text
      style={{
        color: c.muted,
        fontSize: 13,
        fontWeight: '600',
        marginTop: 20,
        marginBottom: 6,
        paddingHorizontal: 12,
      }}
    >
      {s}
    </Text>
  );
  function item(name, label, onPress, selected = false, key = label, longPress, tail, subtitle) {
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityState={{ selected, disabled: busy }}
        disabled={busy}
        accessibilityActions={
          longPress ? [{ name: 'longpress', label: t('Favorit umschalten', 'Toggle favorite') }] : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'longpress') longPress?.();
        }}
        onLongPress={longPress}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 46,
          paddingHorizontal: 12,
          paddingVertical: 9,
          borderRadius: 12,
          backgroundColor: pressed ? c.line : selected ? c.bubble : 'transparent',
        })}
      >
        {icon(name, selected ? c.accent : c.muted)}
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 15,
              fontWeight: selected ? '600' : '400',
              color: selected ? c.accent : c.text,
            }}
          >
            {label}
          </Text>
          {!!subtitle && (
            <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
              {subtitle}
            </Text>
          )}
        </View>
        {tail}
      </Pressable>
    );
  }
  const matches = (x) =>
    String(x.title || x.name || x.id)
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const chats = streams.filter((s) => (!projectId || s.projectId === projectId) && matches(s));
  const pinned = chats.filter((s) => favorites.includes(s.id));
  const project = projects.find((p) => p.id === projectId);
  const field = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        paddingHorizontal: 12,
        marginVertical: 8,
        backgroundColor: c.bg,
        borderRadius: 13,
      }}
    >
      {icon('search', c.muted, 16)}
      <TextInput
        ref={showAgents ? undefined : searchRef}
        accessibilityLabel={t('Suchen', 'Search')}
        style={{ flex: 1, fontSize: 16, color: c.text, minHeight: 44 }}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        placeholderTextColor={c.muted}
        placeholder={showAgents ? t('Agenten suchen', 'Find an agent') : t('Chats suchen', 'Search chats')}
        value={query}
        onChangeText={search}
      />
    </View>
  );
  const chatRow = ({ item: s }) =>
    item(
      favorites.includes(s.id) ? 'star' : 'message-square',
      s.title || s.id,
      () => visit(s),
      s.id === stream?.id,
      s.id,
      () => toggleFavorite(s.id),
      null,
      chatCaption(s, projects),
    );
  const footer = { borderTopWidth: 1, borderColor: c.line, paddingTop: 6 };
  return (
    <View style={{ flex: 1, backgroundColor: c.panel, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 10 }}>
        <Text style={{ flex: 1, color: c.text, fontSize: 22, fontWeight: '600', letterSpacing: -0.6 }}>
          {showAgents ? t('Agent wählen', 'Choose an agent') : 'Hayate'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Schließen', 'Close')}
          onPress={close}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          {icon(drawer || showAgents ? 'x' : 'sidebar')}
        </Pressable>
      </View>
      {field}
      {showAgents ? (
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={agents.filter(matches)}
          keyExtractor={(a) => a.id}
          renderItem={({ item: a }) =>
            item(
              'cpu',
              a.name || a.id,
              () => pickAgent(a),
              a.id === agent?.id,
              a.id,
              null,
              a.connected === false ? (
                <Text style={{ color: c.muted }}>Offline</Text>
              ) : a.connected ? (
                icon('circle', c.accent, 11)
              ) : null,
            )
          }
          ListEmptyComponent={caption(t('Keine Agenten gefunden', 'No agents found'))}
        />
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={start}
            style={({ pressed }) => ({
              backgroundColor: c.accent,
              opacity: pressed ? 0.75 : 1,
              borderRadius: 13,
              minHeight: 46,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 9,
            })}
          >
            {icon('edit', c.bg)}
            <Text style={{ color: c.bg, fontSize: 16, fontWeight: '600' }}>{t('Neuer Chat', 'New chat')}</Text>
          </Pressable>
          <FlatList
            keyboardShouldPersistTaps="handled"
            data={chats.filter((s) => !favorites.includes(s.id))}
            keyExtractor={(s) => s.id}
            renderItem={chatRow}
            ListHeaderComponent={
              <>
                {!!projects.length && (
                  <View style={{ marginTop: 10 }}>
                    {item(
                      'folder',
                      project?.title || t('Projekte', 'Projects'),
                      () => expand(!folders),
                      !!projectId,
                      'projects',
                      null,
                      icon(folders ? 'chevron-up' : 'chevron-down'),
                    )}
                    {folders &&
                      [{ id: null, title: t('Alle Projekte', 'All projects') }, ...projects].map((p) =>
                        item(
                          'folder',
                          p.title || p.id,
                          () => {
                            selectProject(p.id);
                            expand(false);
                          },
                          p.id === projectId,
                          p.id || 'all',
                        ),
                      )}
                  </View>
                )}
                {!!pinned.length && caption(t('Favoriten', 'Favorites'))}
                {pinned.map((s) => chatRow({ item: s }))}
                {caption(t('Letzte Chats', 'Recent chats'))}
              </>
            }
            ListEmptyComponent={!pinned.length ? caption(t('Keine Chats gefunden', 'No chats found')) : null}
          />
          <View style={footer}>
            {item(
              'cpu',
              agent.name || agent.id,
              () => pickAgent(null),
              false,
              'agent',
              null,
              icon('chevron-down'),
            )}
            {item('settings', t('Einstellungen', 'Settings'), settings)}
          </View>
        </>
      )}
    </View>
  );
}

export function Sheet({ children, c, close, drawer = false, wide = false }) {
  const [reduce, setReduce] = useState(true);
  React.useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
  }, []);
  return (
    <Modal
      transparent
      animationType={reduce ? 'none' : drawer ? 'fade' : 'slide'}
      onRequestClose={close}
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          justifyContent: drawer ? 'flex-start' : wide ? 'center' : 'flex-end',
          alignItems: drawer ? 'flex-start' : 'center',
          backgroundColor: '#09191255',
        }}
      >
        <Pressable accessibilityLabel="Close" onPress={close} style={{ position: 'absolute', inset: 0 }} />
        <SafeAreaView
          style={{
            height: drawer ? '100%' : '86%',
            width: drawer ? '87%' : '100%',
            maxWidth: drawer ? 360 : 560,
            backgroundColor: drawer ? c.panel : c.bg,
            borderRadius: drawer ? 0 : 22,
            overflow: 'hidden',
          }}
        >
          {children}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function BoardPage({ boards, selected, version, c, t, act }) {
  const [raw, toggle] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable disabled={selected <= 0} onPress={() => version(selected - 1)} style={{ padding: 10 }}>
          <Text style={{ color: c.accent, fontSize: 22 }}>‹</Text>
        </Pressable>
        <Text style={{ color: c.text, flex: 1 }}>
          Dashboard {selected + 1} / {boards.length}
        </Text>
        <Pressable
          disabled={selected >= boards.length - 1}
          onPress={() => version(selected + 1)}
          style={{ padding: 10 }}
        >
          <Text style={{ color: c.accent, fontSize: 22 }}>›</Text>
        </Pressable>
      </View>
      {boards[selected] && <Dashboard key={selected} source={boards[selected]} c={c} t={t} act={act} />}
      <Pressable onPress={() => toggle(!raw)}>
        <Text style={{ color: c.accent }}>
          {raw ? t('Code ausblenden', 'Hide source') : t('Code anzeigen', 'Show source')}
        </Text>
      </Pressable>
      {raw && (
        <Text selectable style={{ color: c.text }}>
          {boards[selected]}
        </Text>
      )}
    </ScrollView>
  );
}
