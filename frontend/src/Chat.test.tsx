import { Capacitor } from '@capacitor/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EncryptedChat } from './api';
import type { PrivateKey } from './e2e';
import { ChatView } from './Chat';
import avatarStyles from './components/Avatar.module.css';
import { trustKey } from './chatKeys';
import { fakeServer } from './fakeServer';
import { goBack } from './router';

const hub = vi.hoisted(() => ({ changed: (() => {}) as (chatId?: string) => void, typing: (() => {}) as (chatId: string, userId: string) => void }));
vi.mock('./chatHub', () => ({
  onChatChanged: (l: typeof hub.changed) => { hub.changed = l; return () => {}; },
  onTyping: (l: typeof hub.typing) => { hub.typing = l; return () => {}; },
}));
const compress = vi.hoisted(() => vi.fn(async (f: File) => f));
vi.mock('./compressImage', () => ({ compressImage: compress, imageSize: async () => ({ width: 40, height: 30 }) }));
// Real encryption is tested in e2e.test.ts; here a chat key is its sealed name, and ciphertext is "<key>:<text>".
vi.mock('./e2e', () => {
  type Key = { name: string };
  return {
    openChatKey: async (sealed: string) => sealed === 'broken' ? Promise.reject(new Error('bad share')) : { name: sealed },
    // Shares are made by Ann unless named "anonymous".
    shareSender: (sealed: string) => sealed === 'anonymous' ? undefined : 'pk-ann',
    identityKey: (publicKey: string) => publicKey,
    encryptText: async (key: Key, text: string) => `${key.name}:${text}`,
    fromBase64: (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0)),
    decryptText: async (key: Key, text: string) => text.startsWith(`${key.name}:`) ? text.slice(key.name.length + 1) : Promise.reject(new Error('wrong key')),
    encrypt: async (_: Key, data: ArrayBuffer) => new Uint8Array(data),
    decrypt: async (_: Key, data: Uint8Array) => data,
    newChatKey: async (recipients: { id: string; publicKey: string }[]) =>
      ({ key: { name: 'k-new' }, keys: Object.fromEntries(recipients.map(r => [r.id, { sealed: 'k-new', publicKey: r.publicKey }])) }),
  };
});

const now = () => new Date().toISOString();
const chat: EncryptedChat = {
  id: 'c1', title: { text: 'k0:Trip', epoch: 0 }, participants: ['me', 'ann'], firstMessageIndex: 3, hasOlder: false,
  members: [{ id: 'me', email: 'me@sea.dog', publicKey: 'pk-me' }, { id: 'ann', email: 'ann@sea.dog', name: 'Ann', publicKey: 'pk-ann' }],
  messages: [
    { senderId: 'ann', text: 'k0:ahoy', sentAt: now(), epoch: 0, likedBy: [] },
    { senderId: 'me', text: 'k0:helo', sentAt: now(), epoch: 0, likedBy: [] },
  ],
  epoch: 0, keys: { 0: 'k0' }, needsNewKey: false,
};
const privateKey = {} as PrivateKey;

let calls: ReturnType<typeof fakeServer>;
beforeEach(() => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  calls = fakeServer({
    'GET /api/chats/c1': chat,
    'GET /api/chats/c1?from=3': chat,
    'POST /api/chats/c1/read': undefined,
    'POST /api/chats/c1/messages': { index: 5 },
    'PUT /api/chats/c1/messages/4': undefined,
    'POST /api/chats/c1/messages/3/likes': undefined,
    'PUT /api/chats/c1/title': undefined,
    'POST /api/chats/c1/gifs': undefined,
    'DELETE /api/chats/c1/messages/3/gif': undefined,
    'GET /api/gifs?q=': { results: [{ url: 'https://static.klipy.com/a.gif', previewUrl: 'https://static.klipy.com/a-sm.gif', width: 200, height: 150, title: 'Party' }] },
    'POST /api/chats/c1/participants/mary': undefined,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

const typeAndSend = async (press: (box: HTMLElement) => void = () => fireEvent.click(screen.getByRole('button', { name: 'Send' }))) => {
  const box = screen.getByRole('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'hello' } });
  await act(async () => press(box));
};
const trustButton = () => screen.queryByRole('button', { name: 'Trust new key' });

it('warns in the page when someone’s key changed, and sends nothing until the user trusts it', async () => {
  trustKey('me', { id: 'ann', email: 'ann@sea.dog', publicKey: 'pk-ann-before' });
  const confirm = vi.spyOn(window, 'confirm');
  await renderChat();
  expect(screen.getByRole('alert').textContent).toMatch(/^Ann has a new security key/);

  await typeAndSend(box => fireEvent.keyDown(box, { key: 'Enter' }));
  expect(await screen.findByText('Trust the new security key first.')).toBeTruthy();
  expect(sent('POST', '/api/chats/c1/messages')).toHaveLength(0);

  fireEvent.click(trustButton()!);
  await waitFor(() => expect(trustButton()).toBeNull());
  expect(screen.queryByRole('alert')).toBeNull();
  await typeAndSend();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/messages')).toHaveLength(1));
  expect(confirm).not.toHaveBeenCalled();
});

it('blocks sending when a key changes while the chat is open, until the user trusts it', async () => {
  const withBob = (publicKey: string, epoch: number): EncryptedChat => ({
    ...chat, participants: [...chat.participants, 'bob'], epoch, keys: { 0: 'k0', [epoch]: `k${epoch}` },
    members: [...chat.members, { id: 'bob', email: 'bob@sea.dog', name: 'Bob', publicKey }],
  });
  const serve = (c: EncryptedChat) => fakeServer({
    'GET /api/chats/c1': c, 'GET /api/chats/c1?from=3': c,
    'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/typing': undefined, 'POST /api/chats/c1/messages': { index: 5 },
  });
  calls = serve(withBob('pk-bob', 0));
  await renderChat();
  expect(trustButton()).toBeNull();

  calls = serve(withBob('pk-bob-new', 1));
  act(() => hub.changed('c1'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/^Bob has a new security key/);
  act(() => hub.changed('c1'));
  await waitFor(() => expect(sent('POST', '/api/chats/c1/read')).toHaveLength(2));
  await typeAndSend();
  expect(sent('POST', '/api/chats/c1/messages')).toHaveLength(0);

  fireEvent.click(trustButton()!);
  await waitFor(() => expect(trustButton()).toBeNull());
  await typeAndSend();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/messages')[0]?.body).toEqual({ text: 'k1:hello', epoch: 1 }));
});

it('replaces the key again when another one changes in the same visit, and sends nothing until the new key is loaded', async () => {
  const withBob = (publicKey: string, epoch: number, needsNewKey: boolean): EncryptedChat => ({
    ...chat, participants: [...chat.participants, 'bob'], epoch, keys: { 0: 'k0', [epoch]: `k${epoch}` }, needsNewKey,
    members: [...chat.members, { id: 'bob', email: 'bob@sea.dog', name: 'Bob', publicKey }],
  });
  let current = withBob('pk-bob', 0, true);
  calls = fakeServer({
    'GET /api/chats/c1': () => current, 'GET /api/chats/c1?from=3': () => current, 'POST /api/chats/c1/keys': undefined,
    'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/typing': undefined, 'POST /api/chats/c1/messages': { index: 5 },
  });
  await renderChat();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(1));

  current = withBob('pk-bob-new', 1, true);
  act(() => hub.changed('c1'));
  fireEvent.click(await screen.findByRole('button', { name: 'Trust new key' }));
  await waitFor(() => expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(2));
  expect(sent('POST', '/api/chats/c1/keys')[1].body).toMatchObject({ epoch: 1, keys: { bob: { publicKey: 'pk-bob-new' } } });
  await waitFor(() => expect(trustButton()).toBeNull());
  await typeAndSend();
  expect((await screen.findByRole('alert')).textContent).toMatch(/^This chat’s key is being replaced/);
  expect(sent('POST', '/api/chats/c1/messages')).toHaveLength(0);

  current = { ...withBob('pk-bob-new', 2, false), messages: [...chat.messages, { ...chat.messages[0], text: 'k2:rekeyed', epoch: 2 }] };
  act(() => hub.changed('c1'));
  await screen.findByText('rekeyed');
  await typeAndSend();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/messages')[0]?.body).toEqual({ text: 'k2:hello', epoch: 2 }));
});

it('tries replacing the key again on sending when that failed, but not on every reload', async () => {
  const lost = { ...chat, needsNewKey: true };
  calls = fakeServer({
    'GET /api/chats/c1': lost, 'GET /api/chats/c1?from=3': lost, 'POST /api/chats/c1/typing': undefined,
    'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/keys': () => new Response('{}', { status: 500 }),
  });
  await renderChat();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/read')).toHaveLength(1));
  act(() => hub.changed('c1'));
  await waitFor(() => expect(sent('POST', '/api/chats/c1/read')).toHaveLength(2));
  expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(1);

  await typeAndSend();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(2));
  expect(sent('POST', '/api/chats/c1/messages')).toHaveLength(0);
});

const friends = [{ id: 'ann', email: 'ann@sea.dog' }, { id: 'mary', email: 'mary@sea.dog', name: 'Mary', publicKey: 'pk-mary' }];
const renderChat = async () => {
  const onRead = vi.fn();
  render(<ChatView chatId="c1" meId="me" privateKey={privateKey} friends={friends} onRead={onRead} />);
  await screen.findByText('ahoy');
  return { onRead };
};
const sent = (method: string, path: string) => calls.filter(c => c.method === method && c.path === path);
const uploads = () => calls.filter(c => c.path.startsWith('/api/chats/c1/attachments?'));

it('loads and decrypts the chat, names the others, and marks it read while focused', async () => {
  const { onRead } = await renderChat();
  expect(screen.getByRole('heading', { name: 'Ann' })).toBeTruthy();
  expect(screen.getByText('helo')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Trip' })).toBeTruthy();
  await waitFor(() => expect(onRead).toHaveBeenCalled());
  expect(sent('POST', '/api/chats/c1/read')).toHaveLength(1);
});

it('does not mark read in a background window', async () => {
  vi.mocked(document.hasFocus).mockReturnValue(false);
  await renderChat();
  expect(sent('POST', '/api/chats/c1/read')).toHaveLength(0);
});

it('sends a message encrypted with the current key and clears the box', async () => {
  await renderChat();
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(box.value).toBe(''));
  expect(sent('POST', '/api/chats/c1/messages')[0].body).toEqual({ text: 'k0:hello', epoch: 0 });
});

it('reloads when the key changed while sending', async () => {
  calls = fakeServer({
    'GET /api/chats/c1': chat,
    'GET /api/chats/c1?from=3': chat,
    'POST /api/chats/c1/read': undefined,
    'POST /api/chats/c1/messages': () => new Response('{"detail":"This chat\'s key just changed. Try again."}', { status: 409 }),
  });
  await renderChat();
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('This chat\'s key just changed. Try again.')).toBeTruthy();
  await waitFor(() => expect(sent('GET', '/api/chats/c1?from=3')).toHaveLength(1));
});

it('inserts picked emojis at the caret and converts smileys on send', async () => {
  await renderChat();
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'hi :) there' } });
  box.setSelectionRange(2, 2);
  // jsdom has no popover support, so the open toggle is dispatched by hand.
  const picker = document.getElementById(screen.getByRole('button', { name: 'Insert emoji' }).getAttribute('popovertarget')!)!;
  fireEvent(picker, Object.assign(new Event('toggle'), { newState: 'open' }));
  fireEvent.click(await screen.findByRole('button', { name: 'fire', hidden: true }));
  expect(box.value).toBe('hi🔥 :) there');
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(box.value).toBe(''));
  expect(sent('POST', '/api/chats/c1/messages')[0].body).toEqual({ text: 'k0:hi🔥 🙂 there', epoch: 0 });
});

it('addresses likes and edits by the full-chat index, and encrypts edits with the message’s own key', async () => {
  const later: EncryptedChat = { ...chat, epoch: 1, keys: { 0: 'k0', 1: 'k1' } };
  calls = fakeServer({ 'GET /api/chats/c1': later, 'GET /api/chats/c1?from=3': later, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages/3/likes': undefined, 'PUT /api/chats/c1/messages/4': undefined });
  await renderChat();
  fireEvent.click(screen.getAllByRole('button', { name: 'Like message' })[0]);
  await waitFor(() => expect(sent('POST', '/api/chats/c1/messages/3/likes')).toHaveLength(1));

  fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Edit message' });
  expect(box.value).toBe('helo');
  fireEvent.change(box, { target: { value: 'hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/4')[0]?.body).toEqual({ text: 'k0:hello' }));
});

it('cancels editing on the back gesture before leaving the chat', async () => {
  history.replaceState(null, '', '/chat/c1');
  await renderChat();
  fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
  act(() => { expect(goBack()).toBe(true); });
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value).toBe('');
  expect(location.pathname).toBe('/chat/c1');
  act(() => { goBack(); });
  expect(location.pathname).toBe('/');
});

it('loads older messages a page at a time, keeps them on reload, and addresses them by full-chat index', async () => {
  const older = { senderId: 'ann', text: 'k0:earlier', sentAt: now(), epoch: 0, likedBy: [] };
  const recent: EncryptedChat = { ...chat, firstMessageIndex: 25, hasOlder: true };
  const all: EncryptedChat = { ...chat, firstMessageIndex: 5, hasOlder: false, messages: [older, ...chat.messages] };
  calls = fakeServer({
    'GET /api/chats/c1': recent,
    'GET /api/chats/c1?from=5': all,
    'POST /api/chats/c1/read': undefined,
    'POST /api/chats/c1/messages/5/likes': undefined,
  });
  await renderChat();
  // jsdom lays nothing out, so the short first page reads as not filling the pane and pulls the next one.
  await screen.findByText('earlier');
  expect(sent('GET', '/api/chats/c1?from=5')).toHaveLength(1);

  fireEvent.click(screen.getAllByRole('button', { name: 'Like message' })[0]);
  await waitFor(() => expect(sent('POST', '/api/chats/c1/messages/5/likes')).toHaveLength(1));
  await waitFor(() => expect(sent('GET', '/api/chats/c1?from=5')).toHaveLength(2));
});

it('renames the chat with an encrypted title', async () => {
  await renderChat();
  fireEvent.click(screen.getByRole('button', { name: 'Trip' }));
  const input = screen.getByRole('textbox', { name: 'Chat title' });
  fireEvent.change(input, { target: { value: 'Voyage' } });
  fireEvent.blur(input);
  await waitFor(() => expect(sent('PUT', '/api/chats/c1/title')[0]?.body).toEqual({ title: 'k0:Voyage', epoch: 0 }));
});

it('offers only friends not in the chat and adds them with a new key that carries the title over', async () => {
  await renderChat();
  expect(screen.queryByRole('button', { name: 'Add ann@sea.dog', hidden: true })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add Mary', hidden: true }));
  await waitFor(() => expect(sent('POST', '/api/chats/c1/participants/mary')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/participants/mary')[0].body).toEqual({
    epoch: 0,
    keys: { me: { sealed: 'k-new', publicKey: 'pk-me' }, ann: { sealed: 'k-new', publicKey: 'pk-ann' }, mary: { sealed: 'k-new', publicKey: 'pk-mary' } },
    title: 'k-new:Trip',
  });
});

it('replaces a key someone lost to a password reset', async () => {
  calls = fakeServer({
    'GET /api/chats/c1': { ...chat, needsNewKey: true, members: [...chat.members, { id: 'gone', email: 'gone@sea.dog' }] },
    'POST /api/chats/c1/read': undefined,
    'POST /api/chats/c1/keys': undefined,
  });
  await renderChat();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/keys')[0].body).toEqual({
    epoch: 0, keys: { me: { sealed: 'k-new', publicKey: 'pk-me' }, ann: { sealed: 'k-new', publicKey: 'pk-ann' } }, title: 'k-new:Trip',
  });
});

it('replaces a key no member provably made, and won’t send with it', async () => {
  const anonymous: EncryptedChat = { ...chat, title: { text: 'anonymous:Trip', epoch: 0 }, messages: [{ ...chat.messages[0], text: 'anonymous:ahoy' }], keys: { 0: 'anonymous' } };
  calls = fakeServer({
    'GET /api/chats/c1': anonymous, 'GET /api/chats/c1?from=3': anonymous,
    'POST /api/chats/c1/read': undefined,
    'POST /api/chats/c1/keys': undefined,
  });
  await renderChat();
  await waitFor(() => expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/keys')[0].body).toEqual({
    epoch: 0, keys: { me: { sealed: 'k-new', publicKey: 'pk-me' }, ann: { sealed: 'k-new', publicKey: 'pk-ann' } }, title: 'k-new:Trip',
  });

  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/^This chat’s key is being replaced/));
  expect(sent('POST', '/api/chats/c1/messages')).toHaveLength(0);
});

it('replaces a key whose share for this user won’t open, once per visit', async () => {
  calls = fakeServer({
    'GET /api/chats/c1': { ...chat, title: null, messages: [], keys: { 0: 'broken' } },
    'POST /api/chats/c1/read': undefined,
    'POST /api/chats/c1/keys': () => new Response('{"detail":"This chat\'s key just changed. Try again."}', { status: 409 }),
  });
  render(<ChatView chatId="c1" meId="me" privateKey={privateKey} friends={[]} />);
  await waitFor(() => expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/keys')[0].body).toEqual({ epoch: 0, keys: { me: { sealed: 'k-new', publicKey: 'pk-me' }, ann: { sealed: 'k-new', publicKey: 'pk-ann' } }, title: '' });
  await new Promise(r => setTimeout(r, 50));
  expect(sent('POST', '/api/chats/c1/keys')).toHaveLength(1);
});

it('encrypts attachments and their names, and rejects files over 25 MB before uploading', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined });
  await renderChat();
  const picker = document.querySelector('input[type=file]')!;

  const big = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
  Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 + 1 });
  fireEvent.change(picker, { target: { files: [big] } });
  expect(await screen.findByText('File is larger than 25 MB.')).toBeTruthy();
  expect(uploads()).toHaveLength(0);
  await waitFor(() => expect((screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled).toBe(false));

  fireEvent.change(picker, { target: { files: [new File(['x'], 'song.mp3', { type: 'audio/mpeg' })] } });
  await waitFor(() => expect(uploads()).toHaveLength(1));
  expect(uploads()[0].path).toBe(`/api/chats/c1/attachments?epoch=0&name=${encodeURIComponent('k0:song.mp3')}`);
  const file = (uploads()[0].body as FormData).get('file') as File;
  expect(file.type).toBe('audio/mpeg');
  expect(await file.text()).toBe('x');
});

it('names compressed photos after the original, sends image sizes, refuses SVGs, uploads GIFs uncompressed and types Office files the browser left untyped', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined });
  await renderChat();
  const picker = document.querySelector('input[type=file]')!;
  const names = () => uploads().map(c => decodeURIComponent(new URL(c.path, location.origin).searchParams.get('name')!));
  const types = () => uploads().map(c => ((c.body as FormData).get('file') as File).type);
  const sizes = () => uploads().map(c => { const q = new URL(c.path, location.origin).searchParams; return [q.get('width'), q.get('height')]; });
  const ready = () => waitFor(() => expect((screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled).toBe(false));

  fireEvent.change(picker, { target: { files: [new File(['x'], 'IMG_1.heic', { type: 'image/heic' })] } });
  await waitFor(() => expect(uploads()).toHaveLength(1));
  expect(compress).toHaveBeenCalled();
  expect(names()[0]).toBe('k0:IMG_1.jpg');
  await ready();
  compress.mockClear();

  fireEvent.change(picker, { target: { files: [new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })] } });
  expect(await screen.findByText('SVG images can’t be sent. Save it as a PNG first.')).toBeTruthy();
  expect(uploads()).toHaveLength(1);
  expect(compress).not.toHaveBeenCalled();
  await ready();

  fireEvent.change(picker, { target: { files: [new File(['GIF89a'], 'party.gif', { type: 'image/gif' })] } });
  await waitFor(() => expect(uploads()).toHaveLength(2));
  expect(compress).not.toHaveBeenCalled();
  expect(names()[1]).toBe('k0:party.gif');
  await ready();

  fireEvent.change(picker, { target: { files: [new File(['x'], 'deck.pptx')] } });
  await waitFor(() => expect(uploads()).toHaveLength(3));
  expect(types()[2]).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
  expect(names()[2]).toBe('k0:deck.pptx');
  expect(sizes()).toEqual([['40', '30'], ['40', '30'], [null, null]]);
});

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const GROUP = '0-0-0-0-1';
const photoUpload = (name: string) => `/api/chats/c1/attachments?epoch=0&name=${encodeURIComponent(`k0:${name}`)}&width=40&height=30&group=${GROUP}`;
beforeEach(() => { vi.spyOn(crypto, 'randomUUID').mockReturnValue(GROUP); });
const reloadedAfterUploads = () => {
  const lastUpload = calls.length - 1 - [...calls].reverse().findIndex(c => c.path.startsWith('/api/chats/c1/attachments?'));
  return calls.slice(lastUpload + 1).some(c => c.method === 'GET' && c.path.startsWith('/api/chats/c1'));
};

it('sends several picked photos at once, in the order picked, then reloads the chat', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined,
    [`POST ${photoUpload('a.jpg')}`]: undefined, [`POST ${photoUpload('b.jpg')}`]: undefined, [`POST ${photoUpload('c.jpg')}`]: undefined });
  await renderChat();

  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')] } });
  await waitFor(() => expect(uploads()).toHaveLength(3));
  expect(uploads().map(c => c.path)).toEqual([photoUpload('a.jpg'), photoUpload('b.jpg'), photoUpload('c.jpg')]);
  await waitFor(() => expect(reloadedAfterUploads()).toBe(true));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('shows how far a batch has got while it uploads, and nothing once it is sent', async () => {
  let releaseFirst = () => {};
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined,
    [`POST ${photoUpload('a.jpg')}`]: new Promise<undefined>(r => { releaseFirst = () => r(undefined); }), [`POST ${photoUpload('b.jpg')}`]: undefined });
  await renderChat();

  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [photo('a.jpg'), photo('b.jpg')] } });
  expect((await screen.findByRole('status')).textContent).toBe('Sending 1 of 2 photos…');
  await waitFor(() => expect(uploads()).toHaveLength(1));
  releaseFirst();
  await waitFor(() => expect(uploads()).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
});

it('says file rather than photo for anything else, and stops showing progress when sending fails', async () => {
  let fail = () => {};
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined,
    [`POST /api/chats/c1/attachments?epoch=0&name=${encodeURIComponent('k0:song.mp3')}`]:
      new Promise<Response>(r => { fail = () => r(new Response(JSON.stringify({ detail: 'Storage is down.' }), { status: 500 })); }) });
  await renderChat();

  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'song.mp3', { type: 'audio/mpeg' })] } });
  expect((await screen.findByRole('status')).textContent).toBe('Sending file…');
  await waitFor(() => expect(uploads()).toHaveLength(1));
  fail();
  expect(await screen.findByText('Storage is down.')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
});

it('sends none of the batch when one file can’t be sent, and names that file', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined });
  await renderChat();

  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [photo('a.jpg'), new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })] } });
  expect(await screen.findByText('logo.svg: SVG images can’t be sent. Save it as a PNG first.')).toBeTruthy();
  expect(uploads()).toHaveLength(0);
});

it('refuses more than 10 files at once before preparing any', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined });
  await renderChat();
  compress.mockClear();

  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: Array.from({ length: 11 }, (_, i) => photo(`${i}.jpg`)) } });
  expect(await screen.findByText('You can send up to 10 files at once.')).toBeTruthy();
  expect(compress).not.toHaveBeenCalled();
  expect(uploads()).toHaveLength(0);
});

it('stops at a failed upload and reloads so the files already sent show', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined,
    [`POST ${photoUpload('a.jpg')}`]: undefined,
    [`POST ${photoUpload('b.jpg')}`]: new Response(JSON.stringify({ detail: 'Storage is down.' }), { status: 500 }) });
  await renderChat();

  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')] } });
  expect(await screen.findByText('Storage is down.')).toBeTruthy();
  expect(uploads().map(c => c.path)).toEqual([photoUpload('a.jpg'), photoUpload('b.jpg')]);
  await waitFor(() => expect(reloadedAfterUploads()).toBe(true));
});

it('deletes every photo of a stack, one after another, then reloads', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const photos = ['p1', 'p2'].map(id => ({ senderId: 'me', text: '', sentAt: now(), epoch: 0, likedBy: [], attachment: { id, contentType: 'image/jpeg', group: GROUP } }));
  const stacked = { ...chat, messages: [...chat.messages, ...photos] };
  let releaseFirst = () => {};
  calls = fakeServer({ 'GET /api/chats/c1': stacked, 'GET /api/chats/c1?from=3': stacked, 'POST /api/chats/c1/read': undefined,
    'DELETE /api/chats/c1/attachments/p1': new Promise<undefined>(r => { releaseFirst = () => r(undefined); }), 'DELETE /api/chats/c1/attachments/p2': undefined });
  await renderChat();
  const deletes = () => calls.filter(c => c.method === 'DELETE').map(c => c.path);

  fireEvent.click(screen.getByRole('button', { name: 'Delete 2 photos' }));
  await waitFor(() => expect(deletes()).toEqual(['/api/chats/c1/attachments/p1']));
  const before = calls.length;
  releaseFirst();
  await waitFor(() => expect(deletes()).toEqual(['/api/chats/c1/attachments/p1', '/api/chats/c1/attachments/p2']));
  await waitFor(() => expect(calls.slice(before).some(c => c.method === 'GET')).toBe(true));
});

it('shows server errors', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': new Response('{"detail":"Not a participant."}', { status: 403 }) });
  render(<ChatView chatId="c1" meId="me" privateKey={privateKey} friends={[]} />);
  expect(await screen.findByText('Not a participant.')).toBeTruthy();
});

it('sends a picked GIF as an encrypted link without the preview', async () => {
  await renderChat();
  const picker = document.getElementById(screen.getByRole('button', { name: 'Send a GIF' }).getAttribute('popovertarget')!)!;
  // jsdom has no popover support, so the open toggle is dispatched by hand.
  fireEvent(picker, Object.assign(new Event('toggle'), { newState: 'open' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Party', hidden: true }));
  await waitFor(() => expect(sent('POST', '/api/chats/c1/gifs')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/gifs')[0].body).toEqual({ url: 'k0:https://static.klipy.com/a.gif', width: 200, height: 150, title: 'k0:Party', epoch: 0 });
});

it('deletes a GIF by its full-chat index', async () => {
  const gif = { url: 'k0:https://static.klipy.com/a.gif', width: 200, height: 150, title: 'k0:Party' };
  calls = fakeServer({ 'GET /api/chats/c1': { ...chat, messages: [{ senderId: 'me', text: '', sentAt: now(), epoch: 0, likedBy: [], gif }] }, 'POST /api/chats/c1/read': undefined, 'DELETE /api/chats/c1/messages/3/gif': undefined });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<ChatView chatId="c1" meId="me" privateKey={privateKey} friends={[]} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete GIF' }));
  await waitFor(() => expect(sent('DELETE', '/api/chats/c1/messages/3/gif')).toHaveLength(1));
});

it('closes the photo viewer to show why a download failed', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const withPhoto = { ...chat, messages: [...chat.messages, { senderId: 'ann', text: '', sentAt: now(), epoch: 0, likedBy: [], attachment: { id: 'gone', contentType: 'image/jpeg' } }] };
  calls = fakeServer({ 'GET /api/chats/c1': withPhoto, 'GET /api/chats/c1?from=3': withPhoto, 'POST /api/chats/c1/read': undefined });
  await renderChat();

  fireEvent.click(screen.getByRole('button', { name: 'Open photo' }));
  const viewer = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Photo' });
  fireEvent.click(screen.getByRole('button', { name: 'Download photo' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Request failed (404)');
  await waitFor(() => expect(viewer.open).toBe(false));
});

const previewLookups = () => calls.filter(c => c.path.startsWith('/api/link-preview')).map(c => c.path);

it('on the web asks the server only about links that are sent, then adds the preview with the image shrunk and uploaded encrypted', async () => {
  calls = fakeServer({
    'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages': { index: 5 },
    'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': { title: 'A page', image: 'data:image/png;base64,eA==' },
    'POST /api/chats/c1/link-images?epoch=0': { id: 'img1' },
    'PUT /api/chats/c1/messages/5/preview': undefined,
  });
  await renderChat();
  const box = screen.getByRole('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'see https://a.draft' } });
  fireEvent.change(box, { target: { value: 'see https://a.b/x.' } });
  await act(() => new Promise(r => setTimeout(r, 400)));
  expect(previewLookups()).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));

  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/5/preview')).toHaveLength(1));
  expect(previewLookups()).toEqual(['/api/link-preview?url=https%3A%2F%2Fa.b%2Fx']);
  expect(sent('POST', '/api/chats/c1/messages')[0].body).toEqual({ text: 'k0:see https://a.b/x.', epoch: 0 });
  expect(sent('PUT', '/api/chats/c1/messages/5/preview')[0].body).toEqual({ title: 'k0:A page', imageId: 'img1' });
  expect(compress).toHaveBeenCalledWith(expect.any(Blob), 640);
  expect((compress.mock.calls[0][0] as Blob).type).toBe('image/png');
  const image = (sent('POST', '/api/chats/c1/link-images?epoch=0')[0].body as FormData).get('file') as File;
  expect([image.type, await image.text()]).toEqual(['image/jpeg', 'x']);
});

it('on native asks the server only about links that are sent, never directly or while typing', async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  calls = fakeServer({
    'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages': { index: 5 },
    'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': { title: 'A page' },
    'PUT /api/chats/c1/messages/5/preview': undefined,
  });
  await renderChat();
  const box = screen.getByRole('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'https://a.b/x' } });
  await act(() => new Promise(r => setTimeout(r, 400)));
  expect(previewLookups()).toEqual([]);
  expect(sent('GET', 'https://a.b/x')).toHaveLength(0);

  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/5/preview')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/messages')[0].body).toEqual({ text: 'k0:https://a.b/x', epoch: 0 });
  expect(sent('PUT', '/api/chats/c1/messages/5/preview')[0].body).toEqual({ title: 'k0:A page', imageId: null });
  expect(previewLookups()).toEqual(['/api/link-preview?url=https%3A%2F%2Fa.b%2Fx']);
  expect(sent('GET', 'https://a.b/x')).toHaveLength(0);
});

it('sends right away and adds a preview that wasn’t ready yet once it is, without marking the message edited', async () => {
  calls = fakeServer({
    'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages': { index: 5 },
    'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': { title: 'A page', image: 'data:image/png;base64,eA==' },
    'POST /api/chats/c1/link-images?epoch=0': { id: 'img1' },
    'PUT /api/chats/c1/messages/5/preview': undefined,
  });
  await renderChat();
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'https://a.b/x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));

  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/5/preview')).toHaveLength(1));
  expect(sent('POST', '/api/chats/c1/messages')[0].body).toEqual({ text: 'k0:https://a.b/x', epoch: 0 });
  expect(sent('PUT', '/api/chats/c1/messages/5/preview')[0].body).toEqual({ title: 'k0:A page', imageId: 'img1' });
});

it('drops a late preview for a message that was edited meanwhile', async () => {
  let finish!: () => void;
  const slow = () => new Response(new ReadableStream({ start: c => { finish = () => { c.enqueue(new TextEncoder().encode('{"title":"Old"}')); c.close(); }; } }));
  calls = fakeServer({
    'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages': { index: 4 },
    'PUT /api/chats/c1/messages/4': undefined, 'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': slow,
  });
  await renderChat();
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'https://a.b/x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(box.value).toBe(''));

  fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit message' }), { target: { value: 'no link' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/4')).toHaveLength(1));
  finish();
  await act(() => new Promise(r => setTimeout(r, 20)));

  expect(sent('PUT', '/api/chats/c1/messages/4/preview')).toHaveLength(0);
});

it('sends the message without the parts of a preview that couldn’t be made', async () => {
  calls = fakeServer({
    'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages': { index: 5 },
    'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': { title: 'A page', image: 'data:image/png;base64,eA==' },
    'PUT /api/chats/c1/messages/5/preview': undefined,
  });
  await renderChat();
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });

  fireEvent.change(box, { target: { value: 'https://a.b/x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/5/preview')).toHaveLength(1));
  fireEvent.change(box, { target: { value: 'https://no.preview' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(sent('GET', '/api/link-preview?url=https%3A%2F%2Fno.preview')).toHaveLength(1));
  await act(() => new Promise(r => setTimeout(r, 20)));

  expect(sent('POST', '/api/chats/c1/messages').map(c => c.body)).toEqual([
    { text: 'k0:https://a.b/x', epoch: 0 },
    { text: 'k0:https://no.preview', epoch: 0 },
  ]);
  expect(sent('PUT', '/api/chats/c1/messages/5/preview').map(c => c.body)).toEqual([{ title: 'k0:A page', imageId: null }]);
});

it('builds a new preview for an edited message with the message’s own key', async () => {
  const linked: EncryptedChat = { ...chat, epoch: 1, keys: { 0: 'k0', 1: 'k1' }, messages: [chat.messages[0], { ...chat.messages[1], text: 'k0:https://old.link' }] };
  calls = fakeServer({
    'GET /api/chats/c1': linked, 'GET /api/chats/c1?from=3': linked, 'POST /api/chats/c1/read': undefined, 'PUT /api/chats/c1/messages/4': undefined,
    'GET /api/link-preview?url=https%3A%2F%2Fnew.link': { title: 'New' }, 'PUT /api/chats/c1/messages/4/preview': undefined,
  });
  await renderChat();
  fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit message' }), { target: { value: 'https://new.link' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/4/preview')[0]?.body).toEqual({ title: 'k0:New', imageId: null }));
  expect(sent('PUT', '/api/chats/c1/messages/4')[0].body).toEqual({ text: 'k0:https://new.link' });
});

it('keeps the message’s preview, re-sealed, when an edit keeps its link', async () => {
  const linked: EncryptedChat = { ...chat, messages: [chat.messages[0], { ...chat.messages[1], text: 'k0:se https://old.link', preview: { title: 'k0:Old', imageId: 'img9' } }] };
  calls = fakeServer({ 'GET /api/chats/c1': linked, 'GET /api/chats/c1?from=3': linked, 'POST /api/chats/c1/read': undefined, 'PUT /api/chats/c1/messages/4': undefined });
  await renderChat();
  fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit message' }), { target: { value: 'see https://old.link' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(sent('PUT', '/api/chats/c1/messages/4')[0]?.body).toEqual({ text: 'k0:see https://old.link', preview: { title: 'k0:Old', imageId: 'img9' } }));
});

const zed = { id: 'zed', email: 'zed@sea.dog', name: 'Zed', publicKey: 'pk-zed' };
const group: EncryptedChat = {
  ...chat, participants: ['me', 'ann', 'zed'], members: [...chat.members, zed],
  messages: [...chat.messages, { senderId: 'zed', text: 'k0:hi all', sentAt: now(), epoch: 0, likedBy: [] }],
};
const renderGroup = async (routes: Record<string, unknown> = {}, withPhoto = false) => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); });
  let photo = withPhoto ? 'p1' : null;
  const reply = () => ({ ...group, members: group.members.map(m => m.id === 'ann' ? { ...m, customAvatarId: photo } : m) });
  calls = fakeServer({
    'GET /api/chats/c1': reply, 'GET /api/chats/c1?from=3': reply, 'POST /api/chats/c1/read': undefined,
    'POST /api/users/me/friends/ann/avatar': () => { photo = 'p2'; return { avatarId: 'p2' }; },
    'DELETE /api/users/me/friends/ann/avatar': () => { photo = null; },
    ...routes,
  });
  const onFriendsChanged = vi.fn();
  render(<ChatView chatId="c1" meId="me" privateKey={privateKey} friends={friends} onFriendsChanged={onFriendsChanged} />);
  await screen.findByText('hi all');
  return { onFriendsChanged };
};
const card = () => screen.getByRole('dialog', { hidden: true });

it('opens a person’s info card from their avatar, with their name, email and a large avatar', async () => {
  await renderGroup();
  fireEvent.click(screen.getByRole('button', { name: "Show Ann's info" }));

  expect(card().getAttribute('aria-label')).toBe('Ann');
  expect(card().hasAttribute('open')).toBe(true);
  expect(card().querySelector('h2')?.textContent).toBe('Ann');
  expect(card().textContent).toContain('ann@sea.dog');
  expect(card().querySelector('[data-testid="avatar"]')?.classList).toContain(avatarStyles.xlarge);

  fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
  expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
});

it('offers a photo only I see for friends, not for others in a group', async () => {
  await renderGroup();
  fireEvent.click(screen.getByRole('button', { name: "Show Zed's info" }));
  expect(card().textContent).toContain('zed@sea.dog');
  expect(card().textContent).not.toContain('Only you see this photo.');
  expect(screen.queryByRole('button', { name: /photo/i, hidden: true })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));

  fireEvent.click(screen.getByRole('button', { name: "Show Ann's info" }));
  expect(card().textContent).toContain('Only you see this photo.');
  expect(screen.getByRole('button', { name: 'Add your own photo', hidden: true })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Reset photo', hidden: true })).toBeNull();
});

it('uploads a compressed photo of a friend, then reloads the chat and me so the avatars show it', async () => {
  const { onFriendsChanged } = await renderGroup();
  fireEvent.click(screen.getByRole('button', { name: "Show Ann's info" }));
  const file = new File(['x'], 'ann.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Photo of Ann'), { target: { files: [file] } });

  await waitFor(() => expect(onFriendsChanged).toHaveBeenCalledOnce());
  expect(compress).toHaveBeenCalledWith(file, 512);
  const [upload] = sent('POST', '/api/users/me/friends/ann/avatar');
  expect(((upload.body as FormData).get('file') as File).name).toBe('avatar.jpg');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Reset photo', hidden: true })).toBeTruthy());
  expect(screen.getByRole('button', { name: "Show Ann's info" }).querySelector('img')?.getAttribute('src')).toBe('/api/users/me/friends/ann/avatars/p2');
});

it('resets a friend’s photo with one DELETE, then reloads the chat and me', async () => {
  const { onFriendsChanged } = await renderGroup({}, true);
  fireEvent.click(screen.getByRole('button', { name: "Show Ann's info" }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset photo', hidden: true }));

  await waitFor(() => expect(onFriendsChanged).toHaveBeenCalledOnce());
  expect(calls.filter(c => c.path.includes('/friends/'))).toEqual([{ method: 'DELETE', path: '/api/users/me/friends/ann/avatar', body: {} }]);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Reset photo', hidden: true })).toBeNull());
  expect(screen.getByRole('button', { name: "Show Ann's info" }).querySelector('img')).toBeNull();
});

it('shows why a friend’s photo was refused', async () => {
  const { onFriendsChanged } = await renderGroup({ 'POST /api/users/me/friends/ann/avatar': new Response('{"detail":"Not your friend."}', { status: 404 }) });
  fireEvent.click(screen.getByRole('button', { name: "Show Ann's info" }));
  fireEvent.change(screen.getByLabelText('Photo of Ann'), { target: { files: [new File(['x'], 'ann.png')] } });

  await waitFor(() => expect(card().textContent).toContain('Not your friend.'));
  expect(onFriendsChanged).not.toHaveBeenCalled();
});

it('tells the others it is typing at most every few seconds, and again after sending, but not while editing', async () => {
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': chat, 'POST /api/chats/c1/read': undefined, 'POST /api/chats/c1/messages': { index: 5 }, 'POST /api/chats/c1/typing': undefined });
  await renderChat();
  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  fireEvent.change(box, { target: { value: 'h' } });
  fireEvent.change(box, { target: { value: 'hi' } });
  expect(sent('POST', '/api/chats/c1/typing')).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(box.value).toBe(''));
  fireEvent.change(box, { target: { value: 'h' } });
  expect(sent('POST', '/api/chats/c1/typing')).toHaveLength(2);

  fireEvent.change(box, { target: { value: '' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit message' })[0]);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10_000);
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit message' }), { target: { value: 'hello' } });
  expect(sent('POST', '/api/chats/c1/typing')).toHaveLength(2);
});

it('shows who is typing in this chat until they stop or their message arrives', async () => {
  let current = chat;
  calls = fakeServer({ 'GET /api/chats/c1': chat, 'GET /api/chats/c1?from=3': () => current, 'POST /api/chats/c1/read': undefined });
  await renderChat();
  const dots = () => screen.queryByRole('img', { name: 'Ann is typing' });

  act(() => hub.typing('c2', 'ann'));
  act(() => hub.typing('c1', 'me'));
  expect(screen.queryByRole('img', { name: /typing/ })).toBeNull();

  vi.useFakeTimers();
  act(() => hub.typing('c1', 'ann'));
  expect(dots()).toBeTruthy();
  act(() => vi.advanceTimersByTime(4000));
  act(() => hub.typing('c1', 'ann'));
  act(() => vi.advanceTimersByTime(4000));
  expect(dots()).toBeTruthy();
  act(() => vi.advanceTimersByTime(1000));
  expect(dots()).toBeNull();
  vi.useRealTimers();

  act(() => hub.typing('c1', 'ann'));
  current = { ...chat, messages: [...chat.messages, { senderId: 'me', text: 'k0:still here', sentAt: now(), epoch: 0, likedBy: [] }] };
  act(() => hub.changed('c1'));
  await screen.findByText('still here');
  expect(dots()).toBeTruthy();

  current = { ...current, messages: [...current.messages, { senderId: 'ann', text: 'k0:on my way', sentAt: now(), epoch: 0, likedBy: [] }] };
  act(() => hub.changed('c1'));
  await screen.findByText('on my way');
  expect(dots()).toBeNull();
});
