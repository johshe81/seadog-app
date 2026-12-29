import { Capacitor } from '@capacitor/core';
import { startTransition, useActionState, useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { flushSync } from 'react-dom';
import { compressImage } from './compressImage';
import { changePassword as changeAccountPassword, changeRecoveryCode as changeAccountRecoveryCode, logIn, recover, register, resetPassword, unlock, type LoginStep } from './account';
import { api, ApiError, AVATAR_SIDE, displayName, message, type ChatSummary, type EncryptedChatSummary, type Me, type UserView } from './api';
import { decryptChatSummary, newEpoch, trustKey } from './chatKeys';
import { forgetDeviceKey, loadDeviceKey, saveDeviceKey, type PrivateKey } from './e2e';
import { InvitesPane, StatisticsPane } from './Admin';
import { canInstallUpdate, installUpdate } from './appUpdate';
import { CalendarPane } from './Calendar';
import { ChatView } from './Chat';
import { connectChatHub, onChatChanged } from './chatHub';
import { onPermissionChange, onPushNavigate, pushPermission, requestPushPermission, stopPush, syncPush, type PushPermission } from './notifications';
import { AppLayout } from './components/AppLayout';
import { AppSkeleton } from './components/AppSkeleton';
import { ChatPaneSkeleton } from './components/ChatPaneSkeleton';
import { AudioPlayer } from './components/AudioPlayer';
import { AuthForm, type AuthMode } from './components/AuthForm';
import { ChatList } from './components/ChatList';
import { Note } from './components/Note';
import { SearchForm } from './components/SearchForm';
import { SettingsPage } from './components/SettingsPage';
import { Sidebar } from './components/Sidebar';
import { UpdateBanner } from './components/UpdateBanner';
import { UpdateRequired } from './components/UpdateRequired';
import { UserMenu } from './components/UserMenu';
import { closePlayer, setPlaying, useNowPlaying } from './nowPlaying';
import { followLink, navigate, useUrl } from './router';
import { SearchPane } from './Search';
import { getTheme, setTheme, type Theme } from './theme';
import { canBlockScreenCapture, getScreenCaptureAllowed, setScreenCaptureAllowed } from './screenCapture';
import { fullVersion, isNewerThanThisBuild, requiresNewApp, useServerVersion } from './version';

/** Whose private key this tab has unlocked, and which account public key validated it. */
type Unlocked = { userId: string; publicKey: string; key: PrivateKey } | null;

/** What a successful login hands over to unlock the private key; `recoveryCode` is set when registering made one. */
type Login = { password: string; rememberMe: boolean; recoveryCode?: string };

function App() {
  const [me, setMe] = useState<Me | null>();
  const [unlocked, setUnlocked] = useState<Unlocked>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const accountGeneration = useRef(0);
  const activeUnlocks = useRef(0);

  const loadMe = useCallback(async (onError: (e: unknown) => void = () => setMe(null)) => {
    if (activeUnlocks.current > 0) return;
    const generation = ++accountGeneration.current;
    let next: Me;
    try {
      next = await api<Me>('/api/users/me');
    } catch (e) {
      if (generation === accountGeneration.current) onError(e);
      return;
    }
    const publicKey = next.publicKey;
    const stored = publicKey ? await loadDeviceKey(next.id, publicKey).catch(() => undefined) : undefined;
    if (generation !== accountGeneration.current) return;
    setUnlocked(current => current?.userId === next.id && current.publicKey === publicKey ? current
      : stored && publicKey ? { userId: next.id, publicKey, key: stored } : null);
    setMe(next);
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);

  // Tabs share one session cookie, so a login, logout or block elsewhere changes who this tab is; recheck when it comes back into view.
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState === 'visible') loadMe(e => {
        setMe(current => current === undefined || (e instanceof ApiError && e.status === 401) ? null : current);
      });
    };
    document.addEventListener('visibilitychange', recheck);
    return () => document.removeEventListener('visibilitychange', recheck);
  }, [loadMe]);

  const unlockWith = async ({ password, rememberMe, recoveryCode }: Login) => {
    activeUnlocks.current++;
    const generation = ++accountGeneration.current;
    try {
      const account = await api<Me>('/api/users/me');
      if (generation !== accountGeneration.current) return;
      const { key, publicKey } = await unlock(account, password);
      if (generation !== accountGeneration.current) return;
      if (rememberMe) await saveDeviceKey(account.id, key, publicKey);
      if (generation !== accountGeneration.current) return;
      setRecoveryCode(recoveryCode ?? '');
      setUnlocked({ userId: account.id, publicKey, key });
      // unlock checked that this public key belongs to the private key, so it's safe to pin even after a reset.
      trustKey(account.id, account);
      setMe(account);
    } catch (e) {
      if (generation === accountGeneration.current) throw e;
    } finally {
      activeUnlocks.current--;
    }
  };

  const logout = async () => {
    ++accountGeneration.current;
    if (me) await forgetDeviceKey(me.id);
    await stopPush().catch(() => {});
    await api('/api/users/logout', {}).catch(() => {});
    ++accountGeneration.current;
    closePlayer();
    // Home must unmount first, or landing on '/' redirects back into the latest chat.
    flushSync(() => { setMe(null); setUnlocked(null); });
    navigate('/');
  };

  const server = useServerVersion();
  const [dismissedVersion, setDismissedVersion] = useState<string>();
  const [updating, startUpdate] = useTransition();
  const [updateError, setUpdateError] = useState('');
  const update = () => startUpdate(async () => {
    setUpdateError('');
    await installUpdate().catch(e => setUpdateError(message(e)));
  });

  const isNative = Capacitor.isNativePlatform();
  // The download link is only handed to logged-in users.
  const onUpdate = me && canInstallUpdate() ? update : undefined;
  // A logged-out Android user has to log in first, to be able to download the update. A new recovery code is shown only once, so it goes first.
  if (isNative && requiresNewApp(server) && !recoveryCode && (onUpdate || !canInstallUpdate())) {
    return <UpdateRequired onUpdate={onUpdate} updating={updating} error={updateError} />;
  }

  // The App Store offers iPhones their updates, and may not have this build yet.
  const offersUpdate = !isNative || canInstallUpdate();
  return (
    <>
      {offersUpdate && isNewerThanThisBuild(server) && server?.version !== dismissedVersion && (
        <UpdateBanner
          onRefresh={isNative ? undefined : () => location.reload()}
          onUpdate={onUpdate}
          updating={updating}
          error={updateError}
          onClose={() => setDismissedVersion(server?.version)} />
      )}
      {me === undefined
        ? <AppSkeleton showList={location.pathname === '/'} onNewChat={() => navigate('/friends')} onCalendarClick={followLink} />
        : me === null
          ? <Auth onLoggedIn={unlockWith} />
          : unlocked?.userId !== me.id
            ? <Unlock onUnlock={unlockWith} onLogout={logout} />
            : recoveryCode
              ? <AuthForm mode="recoveryCode" recoveryCode={recoveryCode} action={() => setRecoveryCode('')} />
              : <Home key={me.id} me={me} privateKey={unlocked.key} version={fullVersion(server)} reloadMe={loadMe} onLogout={logout} />}
    </>
  );
}

/** A session without this device's key (a new device, or storage cleared) can't read anything until the password unlocks it. */
function Unlock({ onUnlock, onLogout }: { onUnlock: (login: Login) => Promise<void>; onLogout: () => void }) {
  const [error, submit, pending] = useActionState(async (_: string, form: FormData) => {
    try {
      await onUnlock({ password: String(form.get('password')), rememberMe: form.has('rememberMe') });
      return '';
    } catch (e) {
      return message(e);
    }
  }, '');
  return <AuthForm mode="unlock" error={error} pending={pending} action={submit} onToggleMode={onLogout} />;
}

type AuthState = { mode: AuthMode; email: string; name: string; error: string; notice: string };

/** What an invite link resolves to: an error when it can't be used. */
type InviteLookup = { token: string; error: string };

/** What worked is sent again with the code, since nothing is signed in until then. */
type SecondFactor = LoginStep & { email: string; credential: string; login: Login };

const PASSWORD_CHANGED = 'Password changed. Log in with your new password.';

function Auth({ onLoggedIn }: { onLoggedIn: (login: Login) => Promise<void> }) {
  const url = useUrl();
  const token = url.match(/^\/register\/([^/?]+)/)?.[1];
  const resetToken = url.match(/^\/reset-password\/([^/?]+)/)?.[1];
  const [choice, setChoice] = useState<'login' | 'invite' | 'recover'>('login');
  const [second, setSecond] = useState<SecondFactor>();
  // What the recover form had, kept while the authenticator code is asked for, as login does.
  const [recovering, setRecovering] = useState<{ email: string; code: string; password: string }>();
  // A reset or recovery ends with a new recovery code, which is shown before going on to log in.
  const [newCode, setNewCode] = useState('');
  const mode: AuthMode = newCode ? 'recoveryCode' : second?.step ?? (recovering ? 'code' : token ? 'register' : resetToken ? 'reset' : choice);

  const [lookup, setLookup] = useState<InviteLookup>();
  useEffect(() => {
    if (!token) return;
    api(`/api/invites/${token}`).then(() => setLookup({ token, error: '' }), e => setLookup({ token, error: message(e) }));
  }, [token]);
  const invite = lookup?.token === token ? lookup : undefined;

  const [state, submit, pending] = useActionState(async (_: AuthState, form: FormData): Promise<AuthState> => {
    let email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');
    const name = String(form.get('name') ?? '');
    const done = (notice = ''): AuthState => ({ mode, email, name, error: '', notice });
    try {
      if (mode === 'invite') {
        await api('/api/invites', { email });
        return done('Thanks! You’ll get an invite link once an admin approves your request.');
      }
      if (mode === 'recoveryCode') {
        setNewCode('');
        setChoice('login');
        navigate('/', true);
        return { mode: 'login', email: '', name: '', error: '', notice: PASSWORD_CHANGED };
      }
      if (mode === 'reset') {
        const code = await resetPassword(resetToken!, email, password);
        // After an await, only a transition shows the next step together with the end of pending; otherwise its button starts out disabled.
        startTransition(() => setNewCode(code));
        return { ...done(), mode: 'recoveryCode' };
      }
      if (mode === 'recover' || recovering) {
        const typed = recovering ?? { email, code: String(form.get('recoveryCode')), password };
        const result = await recover(typed.email, typed.code, typed.password, recovering ? String(form.get('code')) : '');
        if ('needsCode' in result) {
          startTransition(() => setRecovering(typed));
          return { ...done(), mode: 'code' };
        }
        startTransition(() => {
          setRecovering(undefined);
          setNewCode(result.newCode);
        });
        return { ...done(), mode: 'recoveryCode' };
      }
      if (second) {
        const { email, credential, login, secret } = second;
        await api('/api/users/login', { email, password: credential, rememberMe: login.rememberMe, code: String(form.get('code')), secret });
        await onLoggedIn(login);
        return done();
      }
      let recoveryCode: string | undefined;
      if (mode === 'register') {
        ({ email, recoveryCode } = await register(token!, email, password, name));
        navigate('/', true);
      }
      const login = { password, rememberMe: form.has('rememberMe'), recoveryCode };
      const { next, credential } = await logIn(email, password, login.rememberMe);
      if (next) {
        startTransition(() => setSecond({ ...next, email, credential, login }));
        return { ...done(), mode: next.step };
      }
      await onLoggedIn(login);
      return done();
    } catch (err) {
      return { mode, email, name, error: message(err), notice: '' };
    }
  }, { mode, email: '', name: '', error: '', notice: '' });

  const current = state.mode === mode ? state : undefined;

  const recoverInstead = () => {
    if (resetToken) navigate('/');
    setChoice('recover');
  };

  return (
    <AuthForm mode={mode} email={current?.email} name={current?.name}
      totp={second?.secret && second.uri ? { secret: second.secret, uri: second.uri } : undefined} recoveryCode={newCode}
      error={current?.error || invite?.error} notice={current?.notice} pending={pending || (!!token && !invite)} action={submit}
      onRecover={recoverInstead}
      onToggleMode={mode === 'recoveryCode' ? undefined
        : () => second ? setSecond(undefined) : recovering ? setRecovering(undefined) : token || resetToken ? navigate('/') : setChoice(choice === 'login' ? 'invite' : 'login')} />
  );
}

const sentTime = (c: ChatSummary) => new Date(c.lastMessageAt).getTime();

type HomeProps = { me: Me; privateKey: PrivateKey; version?: string; reloadMe: () => void; onLogout: () => Promise<void> };

function Home({ me, privateKey, version, reloadMe, onLogout }: HomeProps) {
  const [chats, setChats] = useState<ChatSummary[]>();
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const [theme, setThemeState] = useState(getTheme);
  const changeTheme = (t: Theme) => { setTheme(t); setThemeState(t); };
  const [screenCaptureAllowed, setScreenCaptureState] = useState(getScreenCaptureAllowed);
  const changeScreenCapture = (allowed: boolean) => { setScreenCaptureAllowed(allowed); setScreenCaptureState(allowed); };

  const { pathname, searchParams } = new URL(useUrl(), location.origin);
  const query = searchParams.get('q') ?? '';
  const activeChat = pathname.match(/^\/chat\/([^/]+)$/)?.[1] ?? null;

  const latestLoad = useRef(0);
  const loadChats = useCallback(async () => {
    const id = ++latestLoad.current;
    try {
      const list = await Promise.all((await api<EncryptedChatSummary[]>('/api/chats')).map(c => decryptChatSummary(c, privateKey)));
      if (id === latestLoad.current) setChats(list.filter(c => c !== null).sort((a, b) => sentTime(b) - sentTime(a)));
    } catch (e) {
      setError(message(e));
    }
  }, [privateKey]);

  const [permission, setPermission] = useState<PushPermission>(pushPermission);
  const enableNotifications = () => requestPushPermission().then(setPermission);
  useEffect(() => {
    // Re-registering on every load re-links this browser to whoever is logged in now.
    if (permission === 'granted') syncPush().catch(e => setError(message(e)));
  }, [permission]);
  useEffect(() => onPushNavigate(navigate), []);
  useEffect(() => onPermissionChange(setPermission), []);

  useEffect(() => {
    loadChats();
    return onChatChanged(() => loadChats());
  }, [loadChats]);

  useEffect(connectChatHub, []);

  const [unansweredInvites, setUnansweredInvites] = useState(0);
  const loadUnanswered = useCallback(() => api<{ count: number }>('/api/events/unanswered').then(r => setUnansweredInvites(r.count), () => {}), []);
  useEffect(() => {
    loadUnanswered();
    // An invite arrives as a push, which brings the app back into view.
    const recheck = () => { if (document.visibilityState === 'visible') loadUnanswered(); };
    document.addEventListener('visibilitychange', recheck);
    return () => document.removeEventListener('visibilitychange', recheck);
  }, [loadUnanswered]);

  const hasUnread = chats?.some(c => c.unread) ?? false;
  useEffect(() => {
    document.title = hasUnread ? 'SeaDog - Unread messages' : 'SeaDog';
    return () => { document.title = 'SeaDog'; };
  }, [hasUnread]);

  const { track, playing } = useNowPlaying();

  const chatUrl = (c: ChatSummary) => `/chat/${c.id}`;

  const othersIn = (c: ChatSummary) => c.members.filter(m => m.id !== me.id);

  const onFriendsPage = pathname === '/friends';
  const onCalendar = pathname === '/calendar';
  const admin = me.role === 'admin';
  const adminPage = admin && (pathname === '/invites' || pathname === '/statistics');
  const noChatOpen = !activeChat && pathname !== '/settings' && !onFriendsPage && !adminPage && !onCalendar;
  const latestChatUrl = chats?.[0] && chatUrl(chats[0]);
  useEffect(() => {
    // On mobile '/' is the chat list. Query must match the breakpoint in AppLayout.module.css.
    if (noChatOpen && latestChatUrl && !matchMedia('(max-width: 700px)').matches) navigate(latestChatUrl, true);
  }, [noChatOpen, latestChatUrl]);

  const saveName = (name: string) => startTransition(async () => {
    setError('');
    try {
      await api('/api/users/me/name', { name });
      reloadMe();
    } catch (e) {
      setError(message(e));
    }
  });

  const [passwordResult, setPasswordResult] = useState<{ error?: string; notice?: string }>();
  const changePassword = (currentPassword: string, newPassword: string) => startTransition(async () => {
    setPasswordResult(undefined);
    try {
      await changeAccountPassword(me, currentPassword, newPassword);
      const notice = 'Password changed.';
      setPasswordResult({ notice });
      if (permission === 'granted') {
        syncPush()
          .catch(() => new Promise(resolve => setTimeout(resolve, 2000)).then(syncPush))
          .catch(() => setPasswordResult({ notice, error: 'Notifications are off on this device until you reopen SeaDog.' }));
      }
      reloadMe();
    } catch (e) {
      setPasswordResult({ error: message(e) });
    }
  });

  const [recoveryResult, setRecoveryResult] = useState<{ error?: string; code?: string }>();
  // The new code is shown once: leaving Settings forgets it.
  if (recoveryResult && pathname !== '/settings') setRecoveryResult(undefined);
  const changeRecoveryCode = (currentPassword: string) => startTransition(async () => {
    setRecoveryResult(undefined);
    try {
      setRecoveryResult({ code: await changeAccountRecoveryCode(me, currentPassword) });
    } catch (e) {
      setRecoveryResult({ error: message(e) });
    }
  });

  const [avatarError, setAvatarError] = useState('');
  const [uploadingAvatar, startAvatarUpload] = useTransition();
  const uploadAvatar = (file: File) => startAvatarUpload(async () => {
    setAvatarError('');
    try {
      const form = new FormData();
      form.append('file', await compressImage(file, AVATAR_SIDE), 'avatar.jpg');
      await api('/api/users/me/avatar', form);
      reloadMe();
    } catch (e) {
      setAvatarError(message(e));
    }
  });

  const startChat = (friend: UserView) => startTransition(async () => {
    setError('');
    try {
      const { keys } = await newEpoch(me.id, privateKey, friend.id === me.id ? [me] : [me, friend]);
      const { id } = await api<{ id: string }>(`/api/users/${me.id}/chats`, { friendId: friend.id, keys });
      await loadChats();
      navigate(`/chat/${id}`);
    } catch (e) {
      setError(message(e));
    }
  });

  const logout = () => startTransition(onLogout);

  return (
    <AppLayout
      showList={noChatOpen}
      player={track && <AudioPlayer key={track.src} src={track.src} title={track.title} playing={playing} onPlayingChange={setPlaying} onClose={closePlayer} />}
      sidebar={
        <Sidebar
          error={onFriendsPage ? '' : error}
          onCalendarClick={followLink}
          onCalendar={onCalendar}
          unansweredInvites={unansweredInvites}
          menu={
            <UserMenu
              username={me.name || me.email}
              userId={me.id}
              pending={pending}
              pendingInvites={me.pendingInvites}
              onInvites={admin ? () => navigate('/invites') : undefined}
              onStatistics={admin ? () => navigate('/statistics') : undefined}
              onSettings={() => navigate('/settings')}
              onLogout={logout}
            />
          }
        >
          <ChatList
            chats={chats?.map(c => { const others = othersIn(c); return { id: c.id, href: chatUrl(c), name: others.length ? others.map(displayName).join(', ') : 'You', avatar: others[0] ?? me, more: others.length - 1, title: c.title, sentAt: c.lastMessageAt, unread: c.unread }; })}
            activeId={activeChat}
            onLinkClick={followLink}
            onNewChat={() => navigate('/friends')}
          />
        </Sidebar>
      }
    >
      {onCalendar
        // Keyed so a notification opened while here jumps to its event.
        ? <CalendarPane key={searchParams.toString()} me={me} at={searchParams.get('at')} openEventId={searchParams.get('event')} onAnswered={loadUnanswered} onBack={() => navigate('/')} />
        : adminPage
        ? pathname === '/invites'
          ? <InvitesPane onChanged={reloadMe} onBack={() => navigate('/')} />
          : <StatisticsPane onBack={() => navigate('/')} />
        : pathname === '/settings'
        ? <SettingsPage user={me} avatarPending={uploadingAvatar} avatarError={avatarError} onUploadAvatar={uploadAvatar} name={me.name} version={version} pending={pending} notificationPermission={permission} theme={theme} onChangeTheme={changeTheme} screenCaptureAllowed={canBlockScreenCapture() ? screenCaptureAllowed : undefined} onChangeScreenCapture={changeScreenCapture} onEnableNotifications={enableNotifications} onSaveName={saveName} password={passwordResult} onChangePassword={changePassword} recovery={recoveryResult} onChangeRecoveryCode={changeRecoveryCode} onBack={() => navigate('/')} />
        : onFriendsPage
          ? <>
              <SearchForm q={query} me={me} pending={pending} onStartChat={startChat} onSearch={q => navigate(q ? `/friends?q=${encodeURIComponent(q)}` : '/friends', true)} onBack={() => navigate('/')} />
              <SearchPane q={query} me={me} pending={pending} chatError={error} recentIds={chats?.flatMap(c => c.members.map(m => m.id))} onStartChat={startChat} onFriendsChanged={reloadMe} />
            </>
          : activeChat
            ? <ChatView key={activeChat} chatId={activeChat} meId={me.id} privateKey={privateKey} friends={me.friends} onRead={loadChats} onFriendsChanged={reloadMe} onSend={() => permission === 'default' && enableNotifications()} />
            // Until the chats load, and for the render before the latest one opens.
            : chats?.length === 0 ? <Note center>Pick a chat or start one with a friend.</Note> : <ChatPaneSkeleton />}
    </AppLayout>
  );
}

export default App;
