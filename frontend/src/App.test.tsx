import { Capacitor } from '@capacitor/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EncryptedChat, EncryptedChatSummary, Me } from './api';
import App from './App';
import breakingVersion from './breakingVersion.json';
import { navigate } from './router';
import { fakeServer } from './fakeServer';

// Real encryption is tested in e2e.test.ts and account.test.ts. Here keys are strings: the password "pw" derives the auth key
// "auth(pw)" and wrapping key "wrap(pw)", which wraps the private key as "wrap(pw):key"; chat texts are left as they are.
const device = vi.hoisted(() => ({ key: 'key' as string | undefined, save: vi.fn(async () => {}), forget: vi.fn(async () => {}) }));
vi.mock('./e2e', () => ({
  passwordKeys: async (password: string) => ({ authKey: `auth(${password})`, wrapKey: `wrap(${password})` }),
  newAccountKeys: async (wrapKey: string) =>
    ({ keys: { publicKey: 'pk-me', wrappedKey: `${wrapKey}:key`, recoveryWrappedKey: 'rec:key', recoveryAuth: 'rec-auth' }, recoveryCode: 'CODE-1234', privateKey: 'key' }),
  unwrapPrivateKey: async (wrapped: string, wrapKey: string) => wrapped === `${wrapKey}:key` ? 'key' : Promise.reject(new Error('bad key')),
  KeyFormatError: class extends Error {},
  rewrap: async (wrapped: string, from: string, to: string) => wrapped === `${from}:key` ? `${to}:key` : Promise.reject(new Error('bad key')),
  recoveryKeys: async (code: string) => ({ recoveryAuth: `auth(${code})`, recoveryKey: 'rec' }),
  newRecoveryCode: () => 'NEW-CODE',
  ownsPublicKey: async () => true,
  loadDeviceKey: async (_: string, publicKey: string) => publicKey === 'pk-me' ? device.key : undefined,
  saveDeviceKey: device.save,
  forgetDeviceKey: device.forget,
  openChatKey: async () => 'chat-key',
  shareSender: () => 'pk-me',
  identityKey: (publicKey: string) => publicKey,
  decryptText: async (_: string, text: string) => text,
  encryptText: async (_: string, text: string) => text,
  newChatKey: async (recipients: { id: string; publicKey: string }[]) =>
    ({ key: 'chat-key', keys: Object.fromEntries(recipients.map(r => [r.id, { sealed: 'sealed', publicKey: r.publicKey }])) }),
}));

// The suite's PBKDF2 tests (account.test.ts, e2e.test.ts) hog the CPU while this file runs alongside them.
vi.setConfig({ testTimeout: 20_000 });

vi.mock('./chatHub', () => ({ connectChatHub: () => () => {}, onChatChanged: () => () => {}, onTyping: () => () => {} }));
const push = vi.hoisted(() => ({ permission: 'unsupported', sync: vi.fn(async () => {}) }));
vi.mock('./notifications', () => ({
  pushPermission: () => push.permission,
  requestPushPermission: async () => 'unsupported',
  onPermissionChange: () => () => {},
  onPushNavigate: () => () => {},
  syncPush: push.sync,
  stopPush: async () => {},
}));
const compress = vi.hoisted(() => vi.fn(async (f: File) => f));
vi.mock('./compressImage', () => ({ compressImage: compress }));

const me: Me = { id: 'me', email: 'me@sea.dog', role: 'user', pendingInvites: 0, friends: [], publicKey: 'pk-me', wrappedKey: 'wrap(password1):key' };
const chat = (id: string, name: string, sentAt: string | null): EncryptedChat => ({
  id, participants: ['me', name], firstMessageIndex: 0, hasOlder: false, epoch: 0, keys: { 0: 'sealed' }, needsNewKey: false,
  members: [{ id: 'me', email: 'me@sea.dog', publicKey: 'pk-me' }, { id: name, email: `${name}@sea.dog`, name }],
  messages: sentAt ? [{ senderId: name, text: `from ${name}`, sentAt, epoch: 0, likedBy: [] }] : [],
});

const summary = (c: EncryptedChat, unread = false): EncryptedChatSummary => ({
  id: c.id, participants: c.participants, unread, members: c.members, keys: c.keys,
  lastMessageAt: c.messages[c.messages.length - 1]?.sentAt ?? null, title: c.title, firstText: c.firstText,
});

let mobile = true;
beforeEach(() => {
  history.replaceState(null, '', '/');
  window.matchMedia = () => ({ matches: mobile }) as MediaQueryList;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mobile = true;
  device.key = 'key';
  push.permission = 'unsupported';
  push.sync.mockClear();
  device.save.mockClear();
  device.forget.mockClear();
});

const chatLinks = () => screen.getAllByRole('link').filter(a => a.getAttribute('href')?.startsWith('/chat/'));

const loggedIn = () => fakeServer({
  'GET /api/version': { version: 'dev' },
  'GET /api/users/me': me,
  'GET /api/chats': [summary(chat('old', 'Ann', '2026-01-01T10:00:00Z')), summary(chat('empty', 'Bob', null)), summary(chat('new', 'Cid', '2026-01-02T10:00:00Z'), true)],
  'GET /api/chats/old': chat('old', 'Ann', '2026-01-01T10:00:00Z'),
  'GET /api/chats/new': chat('new', 'Cid', '2026-01-02T10:00:00Z'),
  'POST /api/chats/new/read': undefined,
});

it('lists chats with messages, latest first, and flags unread in the tab title', async () => {
  loggedIn();
  render(<App />);

  await waitFor(() => expect(chatLinks().map(a => a.textContent?.replace(a.querySelector('time')?.textContent ?? '', ''))).toEqual(['Cid (unread)', 'Ann']));
  await waitFor(() => expect(document.title).toBe('SeaDog - Unread messages'));
});

it('lists chats from one request, titled by their custom title or first text', async () => {
  const trip = { ...chat('trip', 'Dee', '2026-01-03T10:00:00Z'), title: { text: 'Trip', epoch: 0 }, firstText: { text: 'from Dee', epoch: 0 } };
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [summary(trip), { ...summary(chat('old', 'Ann', '2026-01-01T10:00:00Z')), firstText: { text: 'hello   there', epoch: 0 } }],
  });
  render(<App />);

  expect(await screen.findByText('Trip')).toBeTruthy();
  expect(screen.getByText('hello there')).toBeTruthy();
  expect(calls.filter(c => c.path.startsWith('/api/chats/'))).toEqual([]);
});

it('opens the latest chat on wide screens', async () => {
  mobile = false;
  loggedIn();
  render(<App />);
  await waitFor(() => expect(location.pathname).toBe('/chat/new'));
});

it('keeps the pane loading on wide screens while the chats load', async () => {
  mobile = false;
  let release = () => {};
  const held = new Promise<void>(r => { release = r; });
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': () => held.then(() => [summary(chat('new', 'Cid', '2026-01-02T10:00:00Z'))]),
    'GET /api/chats/new': chat('new', 'Cid', '2026-01-02T10:00:00Z'),
  });
  render(<App />);

  expect(await screen.findByRole('button', { name: me.email })).toBeTruthy();
  expect(document.querySelector('main ol[aria-busy="true"]')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();

  act(release);
  await waitFor(() => expect(location.pathname).toBe('/chat/new'));
  expect(await screen.findByText('from Cid')).toBeTruthy();
});

it('requests an invite instead of registering', async () => {
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'POST /api/invites': undefined,
  });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'No account? Request an invite' }));
  expect(screen.queryByLabelText('Password')).toBeNull();
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.click(screen.getByRole('button', { name: 'Request invite' }));

  expect(await screen.findByText(/once an admin approves/)).toBeTruthy();
  expect(calls.filter(c => c.method === 'POST').map(c => [c.path, c.body])).toEqual([['/api/invites', { email: 'me@sea.dog' }]]);
});

/** Records each step's heading with its button's state in the render that first shows it, which `findBy` may miss. */
const recordSteps = () => {
  const seen: string[] = [];
  let last = '';
  new MutationObserver(() => {
    const heading = document.querySelector('h2')?.textContent ?? '';
    if (heading === last) return;
    last = heading;
    seen.push(`${heading}: ${document.querySelector<HTMLButtonElement>('form button:not([type="button"])')?.disabled ? 'disabled' : 'enabled'}`);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  return seen;
};

const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

it('registers through an invite link with keys, sets up two-factor authentication, then shows the recovery code once', async () => {
  history.replaceState(null, '', '/register/tok');
  let signedIn = false;
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => (signedIn ? me : new Response(null, { status: 401 })),
    'GET /api/invites/tok': { needsEmail: false },
    'POST /api/users': { id: 'me', email: 'me@sea.dog', name: 'Me' },
    'POST /api/users/login': (body: { code?: string }) => {
      if (!body.code) return { step: 'setup', secret, uri: `otpauth://totp/SeaDog:me?secret=${secret}` };
      if (body.code === '000000') return new Response('{"detail":"Invalid code."}', { status: 401 });
      signedIn = true;
    },
    'GET /api/chats': [],
  });
  render(<App />);

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Register' }).disabled).toBe(false));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Me' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Register' }));

  expect(await screen.findByRole('heading', { name: 'Set up two-factor authentication' })).toBeTruthy();
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify' }).disabled).toBe(false));
  expect(screen.getByLabelText<HTMLInputElement>('Key').value).toBe(secret);
  fireEvent.change(screen.getByLabelText('Code'), { target: { value: '000000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  expect(await screen.findByText('Invalid code.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Code'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

  expect(await screen.findByRole('heading', { name: 'Save your recovery code' })).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Recovery code').value).toBe('CODE-1234');
  fireEvent.click(screen.getByRole('button', { name: 'I’ve saved it' }));

  expect(await screen.findByText('Pick a chat or start one with a friend.')).toBeTruthy();
  expect(location.pathname).toBe('/');
  expect(device.save).not.toHaveBeenCalled();
  const login = { email: 'me@sea.dog', password: 'auth(password1)', rememberMe: false };
  expect(calls.filter(c => c.method === 'POST').map(c => [c.path, c.body])).toEqual([
    ['/api/users', { token: 'tok', email: 'me@sea.dog', password: 'auth(password1)', name: 'Me',
      keys: { publicKey: 'pk-me', wrappedKey: 'wrap(password1):key', recoveryWrappedKey: 'rec:key', recoveryAuth: 'rec-auth' } }],
    ['/api/users/login', login],
    ['/api/users/login', { ...login, code: '000000', secret }],
    ['/api/users/login', { ...login, code: '123456', secret }],
  ]);
});

it('asks for the authenticator code after the password, and can go back', async () => {
  let signedIn = false;
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => (signedIn ? me : new Response(null, { status: 401 })),
    'POST /api/users/login': (body: { code?: string }) => body.code ? void (signedIn = true) : { step: 'code' },
    'GET /api/chats': [],
  });
  const steps = recordSteps();
  render(<App />);

  const logIn = async () => {
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'me@sea.dog' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  };
  fireEvent.click(await screen.findByLabelText('Remember me'));
  await logIn();
  fireEvent.click(await screen.findByRole('button', { name: 'Back to log in' }));
  await logIn();
  expect(screen.queryByLabelText('Key')).toBeNull();
  fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '123456' } });
  expect(steps).toContain('Enter your code: enabled');
  expect(steps).not.toContain('Enter your code: disabled');
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

  expect(await screen.findByText('Pick a chat or start one with a friend.')).toBeTruthy();
  expect(calls.filter(c => c.method === 'POST').pop()?.body).toEqual({ email: 'me@sea.dog', password: 'auth(password1)', rememberMe: true, code: '123456' });
  expect(device.save).toHaveBeenCalledWith('me', 'key', 'pk-me');
});

it('shows a new recovery code before requiring an app update', async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  history.replaceState(null, '', '/register/tok');
  let signedIn = false;
  fakeServer({
    'GET /api/version': { version: 'dev', breaking: breakingVersion.appSupports + 1 },
    'GET /api/users/me': () => (signedIn ? me : new Response(null, { status: 401 })),
    'GET /api/invites/tok': { needsEmail: false },
    'POST /api/users': { id: 'me', email: 'me@sea.dog', name: 'Me' },
    'POST /api/users/login': () => { signedIn = true; },
  });
  render(<App />);

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Register' }).disabled).toBe(false));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Me' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Register' }));

  expect(await screen.findByLabelText<HTMLInputElement>('Recovery code')).toHaveProperty('value', 'CODE-1234');
  fireEvent.click(screen.getByRole('button'));

  expect(await screen.findByRole('heading', { name: 'Update required' })).toBeTruthy();
});

it('chooses a new password with new keys through a reset link, shows the new recovery code, then asks to log in', async () => {
  history.replaceState(null, '', '/reset-password/rtok');
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'POST /api/password-resets': undefined,
  });
  const steps = recordSteps();
  render(<App />);

  expect(await screen.findByText(/can’t open your old messages/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

  expect(await screen.findByLabelText<HTMLInputElement>('Recovery code')).toHaveProperty('value', 'CODE-1234');
  expect(steps).toContain('Save your recovery code: enabled');
  fireEvent.click(screen.getByRole('button', { name: 'I’ve saved it' }));

  expect(await screen.findByText('Password changed. Log in with your new password.')).toBeTruthy();
  expect(location.pathname).toBe('/');
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
  expect(calls.filter(c => c.method === 'POST').map(c => [c.path, c.body])).toEqual([['/api/password-resets', {
    token: 'rtok', email: 'me@sea.dog', password: 'auth(new password)',
    keys: { publicKey: 'pk-me', wrappedKey: 'wrap(new password):key', recoveryWrappedKey: 'rec:key', recoveryAuth: 'rec-auth' },
  }]]);
});

it('sets a new password with the recovery code from the login page, then shows the code that replaces it', async () => {
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'POST /api/users/recovery-key': { recoveryWrappedKey: 'rec:key' },
    'POST /api/users/recover': undefined,
  });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Forgot your password?' }));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Recovery code'), { target: { value: 'CODE-1234' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

  expect(await screen.findByRole('heading', { name: 'Save your recovery code' })).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Recovery code').value).toBe('NEW-CODE');
  fireEvent.click(screen.getByRole('button', { name: 'I’ve saved it' }));

  expect(await screen.findByText('Password changed. Log in with your new password.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
  expect(calls.filter(c => c.method === 'POST').map(c => [c.path, c.body])).toEqual([
    ['/api/users/recovery-key', { email: 'me@sea.dog', recoveryAuth: 'auth(CODE-1234)' }],
    ['/api/users/recover', {
      email: 'me@sea.dog', recoveryAuth: 'auth(CODE-1234)', password: 'auth(new password)', wrappedKey: 'wrap(new password):key',
      recoveryWrappedKey: 'rec:key', newRecoveryAuth: 'auth(NEW-CODE)',
    }],
  ]);
});

it('asks for the authenticator code as its own step when recovering, keeping what was typed', async () => {
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'POST /api/users/recovery-key': { recoveryWrappedKey: 'rec:key', needsCode: true },
    'POST /api/users/recover': (body: { code: string }) => body.code === '123456' ? undefined : new Response('{"detail":"Invalid code."}', { status: 401 }),
  });
  const steps = recordSteps();
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Forgot your password?' }));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Recovery code'), { target: { value: 'CODE-1234' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

  const enter = async (code: string) => {
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  };
  expect(await screen.findByRole('heading', { name: 'Enter your code' })).toBeTruthy();
  expect(calls.filter(c => c.path === '/api/users/recover')).toHaveLength(0);
  await enter('000000');
  expect(await screen.findByText('Invalid code.')).toBeTruthy();
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verify' }).disabled).toBe(false));
  await enter('123456');

  expect(await screen.findByRole('heading', { name: 'Save your recovery code' })).toBeTruthy();
  expect(steps).toEqual(expect.arrayContaining(['Enter your code: enabled', 'Save your recovery code: enabled']));
  const recovers = calls.filter(c => c.path === '/api/users/recover').map(c => c.body as { code: string; password: string; recoveryAuth: string });
  expect(recovers.map(b => [b.code, b.password, b.recoveryAuth])).toEqual([
    ['000000', 'auth(new password)', 'auth(CODE-1234)'],
    ['123456', 'auth(new password)', 'auth(CODE-1234)'],
  ]);
});

it('goes back from the recovery code step to the recover form', async () => {
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'POST /api/users/recovery-key': { recoveryWrappedKey: 'rec:key', needsCode: true },
  });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Forgot your password?' }));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Recovery code'), { target: { value: 'CODE-1234' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Back to log in' }));

  expect(await screen.findByRole('heading', { name: 'Use your recovery code' })).toBeTruthy();
});

it.each([true, false])('asks for the password on a device without the key, and keeps the key only if asked to (%s)', async remember => {
  device.key = undefined;
  loggedIn();
  render(<App />);

  const unlockWith = async (password: string) => {
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
  };
  expect(await screen.findByRole('heading', { name: 'Unlock your messages' })).toBeTruthy();
  if (remember) fireEvent.click(screen.getByLabelText('Remember me'));
  await unlockWith('nope');
  expect(await screen.findByText('Wrong password.')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Remember me').checked).toBe(remember);
  await unlockWith('password1');

  await waitFor(() => expect(chatLinks()).toHaveLength(2));
  expect(device.save.mock.calls).toEqual(remember ? [['me', 'key', 'pk-me']] : []);
});

it('forgets the device key on logout', async () => {
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [],
    'POST /api/users/logout': undefined,
  });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Log out', hidden: true }));

  expect(await screen.findByRole('button', { name: 'Log in' })).toBeTruthy();
  expect(device.forget).toHaveBeenCalledWith('me');
});

it('starts a chat with its key sealed to both people', async () => {
  history.replaceState(null, '', '/friends');
  const ann = { id: 'ann', email: 'ann@sea.dog', name: 'Ann', publicKey: 'pk-ann' };
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': { ...me, friends: [ann] },
    'GET /api/chats': [],
    'POST /api/users/me/chats': { id: 'c9' },
  });
  render(<App />);

  fireEvent.click(within((await screen.findByText('Ann')).closest('li')!).getByRole('button', { name: 'New chat' }));

  await waitFor(() => expect(calls.find(c => c.path === '/api/users/me/chats')?.body).toEqual({
    friendId: 'ann', keys: { me: { sealed: 'sealed', publicKey: 'pk-me' }, ann: { sealed: 'sealed', publicKey: 'pk-ann' } },
  }));
});

it('starts a chat with yourself, sealed to only you, as often as you like', async () => {
  history.replaceState(null, '', '/friends?q=nobody');
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/users/me/friends?q=nobody': [],
    'GET /api/chats': [],
    'POST /api/users/me/chats': { id: 'c9' },
  });
  render(<App />);

  fireEvent.click(within((await screen.findByText('me@sea.dog (you)')).closest('li')!).getByRole('button', { name: 'New chat' }));
  await waitFor(() => expect(location.pathname).toBe('/chat/c9'));
  act(() => navigate('/friends'));
  fireEvent.click(within((await screen.findByText('me@sea.dog (you)')).closest('li')!).getByRole('button', { name: 'New chat' }));

  await waitFor(() => expect(calls.filter(c => c.path === '/api/users/me/chats')).toHaveLength(2));
  expect(calls.find(c => c.path === '/api/users/me/chats')?.body).toEqual({ friendId: 'me', keys: { me: { sealed: 'sealed', publicKey: 'pk-me' } } });
});

it('names a chat with only yourself "You"', async () => {
  const notes = { ...chat('notes', 'me', '2026-01-01T10:00:00Z'), participants: ['me'], members: [{ id: 'me', email: 'me@sea.dog', publicKey: 'pk-me' }] };
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [summary(notes)],
    'GET /api/chats/notes': notes,
  });
  render(<App />);

  await waitFor(() => expect(chatLinks()[0].textContent).toMatch(/^You/));
});

it('asks for an email on the admin setup link', async () => {
  history.replaceState(null, '', '/register/setup');
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'GET /api/invites/setup': { needsEmail: true },
  });
  render(<App />);
  expect(await screen.findByLabelText('Email')).toBeTruthy();
});

it('says when an invite link is no longer valid', async () => {
  history.replaceState(null, '', '/register/old');
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'GET /api/invites/old': new Response('{"detail":"This invite link is invalid or has already been used."}', { status: 404 }),
  });
  render(<App />);

  expect(await screen.findByText('This invite link is invalid or has already been used.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Have an account? Log in' }));
  expect(location.pathname).toBe('/');
  expect(await screen.findByRole('button', { name: 'Log in' })).toBeTruthy();
});

it('gives admins the invites and statistics pages', async () => {
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': { ...me, role: 'admin', pendingInvites: 1 },
    'GET /api/chats': [],
    'GET /api/invites': [{ id: 'i1', email: 'new@sea.dog', requestedAt: '2026-11-14T10:00:00Z', approved: false }],
    'GET /api/statistics': { registeredUsers: 5, messagesLastWeek: 9 },
  });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: /^Invites ?\(1 pending\)$/, hidden: true }));
  expect(await screen.findByText(/new@sea.dog/)).toBeTruthy();

  fireEvent.click(screen.getByText('Statistics'));
  expect(await screen.findByText('9')).toBeTruthy();
});

it('hides admin pages from other users', async () => {
  history.replaceState(null, '', '/invites');
  loggedIn();
  render(<App />);

  await screen.findAllByRole('link');
  expect(screen.queryByText('Invites')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Invites' })).toBeNull();
});

it('shows one avatar per chat, with the number of other people in a group', async () => {
  const group = { ...chat('group', 'Ann', '2026-01-03T10:00:00Z'), participants: ['me', 'Ann', 'Bob', 'Cid'] };
  group.members = [...group.members, { id: 'Bob', email: 'bob@sea.dog' }, { id: 'Cid', email: 'cid@sea.dog' }];
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [summary(chat('old', 'Ann', '2026-01-01T10:00:00Z')), summary(group)],
    'GET /api/chats/old': chat('old', 'Ann', '2026-01-01T10:00:00Z'),
    'GET /api/chats/group': group,
  });
  render(<App />);

  await screen.findByRole('link', { name: /Ann, bob@sea.dog, cid@sea.dog/ });
  expect(screen.getAllByTestId('avatar').map(a => [a.dataset.initial, a.dataset.more])).toEqual([['A', '+2'], ['A', undefined]]);
});

it('uploads a compressed avatar from settings and shows it', async () => {
  history.replaceState(null, '', '/settings');
  let current: Me = me;
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => current,
    'GET /api/chats': [],
    'POST /api/users/me/avatar': () => { current = { ...me, avatarId: 'p1' }; return { avatarId: 'p1' }; },
  });
  render(<App />);

  const photo = new File(['x'], 'me.png', { type: 'image/png' });
  fireEvent.change(await screen.findByLabelText('Avatar image'), { target: { files: [photo] } });

  await waitFor(() => expect(screen.getByTestId('avatar').querySelector('img')?.getAttribute('src')).toBe('/api/users/me/avatars/p1'));
  expect(compress).toHaveBeenCalledWith(photo, 512);
  const upload = calls.find(c => c.path === '/api/users/me/avatar')!.body as FormData;
  expect((upload.get('file') as File).name).toBe('avatar.jpg');
  expect(screen.getByRole('button', { name: 'Change photo' })).toBeTruthy();
});

it('shows avatar upload errors', async () => {
  history.replaceState(null, '', '/settings');
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [],
    'POST /api/users/me/avatar': new Response('{"detail":"Avatar is larger than 1 MB."}', { status: 413 }),
  });
  render(<App />);

  fireEvent.change(await screen.findByLabelText('Avatar image'), { target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] } });
  expect(await screen.findByText('Avatar is larger than 1 MB.')).toBeTruthy();
});

it('changes your own password from settings, rewrapping the private key', async () => {
  history.replaceState(null, '', '/settings');
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [],
    'POST /api/users/me/password': undefined,
  });
  render(<App />);

  const change = async (currentPassword: string) => {
    fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: currentPassword } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  };
  await change('nope');
  expect(await screen.findByText('Current password is wrong.')).toBeTruthy();
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Change password' }).disabled).toBe(false));
  await change('password1');

  expect(await screen.findByText('Password changed.')).toBeTruthy();
  expect(screen.queryByText('Current password is wrong.')).toBeNull();
  // A wrong current password can't unwrap the key, so it never reaches the server.
  expect(calls.filter(c => c.method === 'POST').map(c => c.body)).toEqual([
    { currentPassword: 'auth(password1)', newPassword: 'auth(new password)', wrappedKey: 'wrap(new password):key', stopPushes: true },
  ]);
});

it('registers this device for pushes again after a password change', async () => {
  push.permission = 'granted';
  history.replaceState(null, '', '/settings');
  fakeServer({ 'GET /api/version': { version: 'dev' }, 'GET /api/users/me': me, 'GET /api/chats': [], 'POST /api/users/me/password': undefined });
  render(<App />);

  fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: 'password1' } });
  await waitFor(() => expect(push.sync).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

  expect(await screen.findByText('Password changed.')).toBeTruthy();
  expect(push.sync).toHaveBeenCalledTimes(2);
});

it.each([1, 2])('retries registering for pushes after a password change, and says so if that fails too (%i failures)', async failures => {
  push.permission = 'granted';
  history.replaceState(null, '', '/settings');
  fakeServer({ 'GET /api/version': { version: 'dev' }, 'GET /api/users/me': me, 'GET /api/chats': [], 'POST /api/users/me/password': undefined });
  render(<App />);

  fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: 'password1' } });
  await waitFor(() => expect(push.sync).toHaveBeenCalledTimes(1));
  for (let i = 0; i < failures; i++) push.sync.mockRejectedValueOnce(new Error('offline'));
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

  await waitFor(() => expect(push.sync).toHaveBeenCalledTimes(3));
  await act(async () => {});
  expect(screen.getByText('Password changed.')).toBeTruthy();
  expect(!!screen.queryByText(/Notifications are off on this device/)).toBe(failures === 2);
});

it('gets a new recovery code from settings and shows it', async () => {
  history.replaceState(null, '', '/settings');
  const calls = fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': me,
    'GET /api/chats': [],
    'POST /api/users/me/recovery-code': undefined,
  });
  render(<App />);

  const change = async (password: string) => {
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Get a new recovery code' }));
  };
  await change('nope');
  expect(await screen.findByText('Current password is wrong.')).toBeTruthy();
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Get a new recovery code' }).disabled).toBe(false));
  await change('password1');

  expect(await screen.findByLabelText<HTMLInputElement>('New recovery code')).toHaveProperty('value', 'NEW-CODE');
  expect(screen.queryByText('Current password is wrong.')).toBeNull();
  expect(calls.filter(c => c.method === 'POST').map(c => [c.path, c.body])).toEqual([
    ['/api/users/me/recovery-code', { currentPassword: 'auth(password1)', recoveryWrappedKey: 'rec:key', recoveryAuth: 'auth(NEW-CODE)' }],
  ]);

  // Shown once: leaving Settings forgets it.
  act(() => navigate('/'));
  act(() => navigate('/settings'));
  expect(await screen.findByRole('button', { name: 'Get a new recovery code' })).toBeTruthy();
  expect(screen.queryByLabelText('New recovery code')).toBeNull();
});

it('shows login errors', async () => {
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': new Response(null, { status: 401 }),
    'POST /api/users/login': () => new Response('{"detail":"Invalid email or password."}', { status: 401 }),
  });
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByText('Invalid email or password.')).toBeTruthy();
});

const showTab = () => {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
};

it('keeps the recovery code when a tab recheck happens during registration unlock', async () => {
  device.key = undefined;
  history.replaceState(null, '', '/register/tok');
  let phase = 0;
  let release!: (value: Me) => void;
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => {
      phase++;
      if (phase === 1) return new Response(null, { status: 401 });
      if (phase === 2) return new Promise<Me>(resolve => { release = resolve; });
      return me;
    },
    'GET /api/invites/tok': { needsEmail: false },
    'POST /api/users': { id: 'me', email: 'me@sea.dog', name: 'Me' },
    'POST /api/users/login': undefined,
    'GET /api/chats': [],
  });
  render(<App />);

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Register' }).disabled).toBe(false));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Me' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Register' }));
  await waitFor(() => expect(release).toBeDefined());

  showTab();
  await act(async () => {
    release(me);
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  expect(await screen.findByRole('heading', { name: 'Save your recovery code' })).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Recovery code').value).toBe('CODE-1234');
});

it('leaves the loading state when the initial account load and a recheck both fail', async () => {
  let phase = 0;
  let releaseFirst!: () => void;
  let releaseSecond!: () => void;
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => {
      phase++;
      return new Promise<Response>(resolve => {
        if (phase === 1) releaseFirst = () => resolve(new Response(null, { status: 500 }));
        else releaseSecond = () => resolve(new Response(null, { status: 503 }));
      });
    },
  });
  render(<App />);
  await waitFor(() => expect(releaseFirst).toBeDefined());

  showTab();
  await waitFor(() => expect(releaseSecond).toBeDefined());
  await act(async () => {
    releaseSecond();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  await act(async () => {
    releaseFirst();
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  expect(await screen.findByRole('button', { name: 'Log in' })).toBeTruthy();
});

it('ignores an account response that finishes after a newer one', async () => {
  let release!: (value: Me) => void;
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => new Promise<Me>(resolve => { release = resolve; }),
    'GET /api/chats': [],
  });
  render(<App />);
  await waitFor(() => expect(release).toBeDefined());

  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': { ...me, id: 'other', email: 'other@sea.dog' },
    'GET /api/chats': [],
  });
  showTab();
  expect(await screen.findByRole('button', { name: 'other@sea.dog' })).toBeTruthy();

  await act(async () => {
    release(me);
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(screen.getByRole('button', { name: 'other@sea.dog' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'me@sea.dog' })).toBeNull();
});

it('ignores an account error from an older load', async () => {
  let release!: () => void;
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => new Promise<Response>(resolve => { release = () => resolve(new Response(null, { status: 401 })); }),
    'GET /api/chats': [],
  });
  render(<App />);
  await waitFor(() => expect(release).toBeDefined());

  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': { ...me, id: 'other', email: 'other@sea.dog' },
    'GET /api/chats': [],
  });
  showTab();
  expect(await screen.findByRole('button', { name: 'other@sea.dog' })).toBeTruthy();

  await act(async () => {
    release();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(screen.getByRole('button', { name: 'other@sea.dog' })).toBeTruthy();
});

it('does not let an older account load override a fresh login', async () => {
  let release!: (value: Me) => void;
  let phase = 0;
  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': () => {
      phase++;
      if (phase === 1) return new Response(null, { status: 401 });
      if (phase === 2) return new Promise<Me>(resolve => { release = resolve; });
      return me;
    },
    'POST /api/users/login': undefined,
    'GET /api/chats': [],
  });
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'me@sea.dog' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  showTab();
  await waitFor(() => expect(release).toBeDefined());

  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByRole('button', { name: 'me@sea.dog' })).toBeTruthy();
  await act(async () => {
    release({ ...me, id: 'other', email: 'other@sea.dog' });
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(screen.getByRole('button', { name: 'me@sea.dog' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'other@sea.dog' })).toBeNull();
});

it('requires unlock again when the account public key changes', async () => {
  loggedIn();
  render(<App />);
  expect(await screen.findByRole('button', { name: 'me@sea.dog' })).toBeTruthy();

  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': { ...me, publicKey: 'pk-new', wrappedKey: 'wrap(new password):key' },
    'GET /api/chats': [],
  });
  showTab();
  expect(await screen.findByRole('heading', { name: 'Unlock your messages' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'me@sea.dog' })).toBeNull();

  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'new password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
  expect(await screen.findByRole('button', { name: 'me@sea.dog' })).toBeTruthy();
});

it('keeps the current unlock when storage is empty and the public key is unchanged', async () => {
  device.key = undefined;
  loggedIn();
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Unlock your messages' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
  expect(await screen.findByRole('button', { name: 'me@sea.dog' })).toBeTruthy();

  await act(async () => {
    showTab();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(screen.getByRole('button', { name: 'me@sea.dog' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Unlock your messages' })).toBeNull();
});

it('switches to whoever the session belongs to when the tab is shown again', async () => {
  loggedIn();
  render(<App />);
  expect(await screen.findByRole('button', { name: 'me@sea.dog' })).toBeTruthy();

  fakeServer({
    'GET /api/version': { version: 'dev' },
    'GET /api/users/me': { ...me, id: 'other', email: 'other@sea.dog' },
    'GET /api/chats': [],
  });
  showTab();

  expect(await screen.findByRole('button', { name: 'other@sea.dog' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'me@sea.dog' })).toBeNull();
});

it('logs out a tab whose session was ended elsewhere, but not on network errors', async () => {
  loggedIn();
  render(<App />);
  expect(await screen.findByRole('button', { name: 'me@sea.dog' })).toBeTruthy();

  fakeServer({ 'GET /api/users/me': new Response(null, { status: 500 }) });
  showTab();
  await new Promise(r => setTimeout(r, 50));
  expect(screen.getByRole('button', { name: 'me@sea.dog' })).toBeTruthy();

  fakeServer({ 'GET /api/version': { version: 'dev' }, 'GET /api/users/me': new Response(null, { status: 401 }) });
  showTab();
  expect(await screen.findByRole('button', { name: 'Log in' })).toBeTruthy();
});

it('links to the calendar above the user menu, and marks it while there', async () => {
  loggedIn();
  render(<App />);

  // The loading skeleton has the link too; wait for the real sidebar.
  await waitFor(() => expect(chatLinks()).toHaveLength(2));
  const link = screen.getByRole('link', { name: 'Calendar' });
  expect(link.getAttribute('aria-current')).toBeNull();
  fireEvent.click(link);
  expect(location.pathname).toBe('/calendar');
  expect(await screen.findByRole('heading', { name: 'Calendar' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Calendar' }).getAttribute('aria-current')).toBe('page');
});
