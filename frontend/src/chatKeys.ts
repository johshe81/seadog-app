import { displayName, isKlipyMedia, type Chat, type ChatSummary, type EncryptedChat, type EncryptedChatSummary, type Gif, type UserView } from './api';
import { decryptText, encryptText, identityKey, newChatKey, openChatKey, shareSender, type PrivateKey } from './e2e';

export const MAX_TITLE_LENGTH = 120;
export const UNREADABLE = '🔒 This message can’t be read on this device.';

/**
 * What each ciphertext is bound to (see `encrypt`), so the server can't move it to another chat, epoch or field.
 * ponytail: not to a message's position or sender, and nothing is signed, so a participant or the server can still
 * reorder or forge within an epoch; sign messages with an identity key if that matters.
 */
export type Field = 'text' | 'title' | 'file' | 'file-name' | 'gif-url' | 'gif-title' | 'link-title' | 'link-image';
export const context = (chatId: string, epoch: number, field: Field) => `seadog:${chatId}:${epoch}:${field}`;

/** Each epoch's key, and the public key of whoever made it where its share proves that (see shareSender). */
async function openKeys(sealed: Record<string, string>, privateKey: PrivateKey) {
  const keys = new Map<number, CryptoKey>();
  const senders = new Map<number, string>();
  const opened = await Promise.all(Object.entries(sealed).map(([epoch, share]) =>
    // A share fails to open when it was sealed to a key this account had before a password reset, or made wrongly.
    openChatKey(share, privateKey).then(key => ({ epoch: Number(epoch), share, key }), () => null)));
  for (const o of opened) {
    if (!o) continue;
    keys.set(o.epoch, o.key);
    const sender = shareSender(o.share);
    if (sender) senders.set(o.epoch, sender);
  }
  return { keys, senders };
}

type Reader = (text: string, epoch: number, field: Field) => Promise<string>;

const reader = (chatId: string, keys: Map<number, CryptoKey>): Reader => async (text, epoch, field) => {
  const key = keys.get(epoch);
  return key ? decryptText(key, text, context(chatId, epoch, field)).catch(() => UNREADABLE) : UNREADABLE;
};

async function readTitle(chat: Pick<EncryptedChat, 'title' | 'firstText'>, read: Reader) {
  const customTitle = chat.title ? await read(chat.title.text, chat.title.epoch, 'title') : '';
  const fallback = chat.firstText ? await read(chat.firstText.text, chat.firstText.epoch, 'text') : '';
  return { title: (customTitle || fallback).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH), customTitle: customTitle === UNREADABLE ? '' : customTitle };
}

/** Null for a chat with nothing visible yet, which isn't listed. */
export async function decryptChatSummary(chat: EncryptedChatSummary, privateKey: PrivateKey): Promise<ChatSummary | null> {
  if (!chat.lastMessageAt) return null;
  const { keys } = await openKeys(chat.keys, privateKey);
  const { title } = await readTitle(chat, reader(chat.id, keys));
  return { id: chat.id, members: chat.members, title, lastMessageAt: chat.lastMessageAt, unread: chat.unread };
}

export async function decryptChat(chat: EncryptedChat, privateKey: PrivateKey): Promise<Chat> {
  const { keys, senders } = await openKeys(chat.keys, privateKey);
  // The server could slip in a key it knows, sealed to everyone; only a key a member made is used to send.
  const keyVerified = chat.members.some(m => m.publicKey && identityKey(m.publicKey) === senders.get(chat.epoch));
  const read = reader(chat.id, keys);
  const readGif = async (gif: Gif, epoch: number) => {
    const url = await read(gif.url, epoch, 'gif-url');
    return isKlipyMedia(url) ? { ...gif, url, title: gif.title && await read(gif.title, epoch, 'gif-title') } : null;
  };
  const messages = await Promise.all(chat.messages.map(async m => ({
    ...m,
    text: m.text && await read(m.text, m.epoch, 'text'),
    attachment: m.attachment && { ...m.attachment, name: m.attachment.name && await read(m.attachment.name, m.epoch, 'file-name') },
    gif: m.gif && await readGif(m.gif, m.epoch),
    preview: m.preview && { ...m.preview, title: m.preview.title && await read(m.preview.title, m.epoch, 'link-title').then(t => t === UNREADABLE ? null : t) },
  })));
  return { ...chat, messages, ...await readTitle(chat, read), keys, keyVerified };
}

/** The key new messages are encrypted with. */
export function currentKey(chat: Chat) {
  const key = chat.keys.get(chat.epoch);
  if (!key) throw new Error('This chat’s key isn’t shared with this device yet. Try again in a moment.');
  if (chat.needsNewKey || !chat.keyVerified) throw new Error('This chat’s key is being replaced. Try again in a moment.');
  return key;
}

const PINS = 'seadog-pinned-keys';
// Pins storage refused (full or blocked), so a key accepted now isn't asked about again until the app restarts.
const unsaved = new Map<string, Record<string, string>>();

function readPins(meId: string): Record<string, string> {
  const kept = unsaved.get(meId);
  if (kept) return { ...kept };
  try {
    return JSON.parse(localStorage.getItem(`${PINS}:${meId}`) ?? '{}');
  } catch {
    return {};
  }
}

function writePins(meId: string, pins: Record<string, string>) {
  try {
    localStorage.setItem(`${PINS}:${meId}`, JSON.stringify(pins));
    unsaved.delete(meId);
  } catch {
    unsaved.set(meId, pins);
  }
}

/** Pins a key known to be right: this user's own after unlocking with it, or a changed one the user accepted. */
export function trustKey(meId: string, user: UserView) {
  if (user.publicKey) writePins(meId, { ...readPins(meId), [user.id]: user.publicKey });
}

export const keyChangedMessage = (people: UserView[]) =>
  `${people.map(displayName).join(', ')} ${people.length > 1 ? 'have' : 'has'} a new security key. That happens when someone resets their password, but it could also mean someone else is trying to read this chat. Check with them before you go on.`;

/**
 * Trust on first use: the server hands out public keys, so this device pins each person's key the first time it sees it,
 * and a later change needs the user's OK (then trustKey) before anything is sealed to it or sent. Returns the people whose
 * key changed (none means all are trusted).
 */
export function untrustedKeys(meId: string, members: UserView[]) {
  const pins = readPins(meId);
  // Adding ML-KEM to a pinned P-256 key keeps it, so it isn't a change; the new key gets pinned below.
  const changed = members.filter(m => m.publicKey && pins[m.id] && pins[m.id] !== m.publicKey && pins[m.id] !== identityKey(m.publicKey));
  for (const m of members) if (m.publicKey && !changed.includes(m)) pins[m.id] = m.publicKey;
  writePins(meId, pins);
  return changed;
}

/** A key for a new epoch made by `meId` (one of `members`), sealed to everyone given, with the custom title (if any) re-encrypted for it. */
export async function newEpoch(meId: string, privateKey: PrivateKey, members: UserView[], title?: { text: string; chatId: string; epoch: number }) {
  const missing = members.find(m => !m.publicKey);
  if (missing) throw new Error(`${displayName(missing)} needs to log in once before they can chat.`);
  const untrusted = untrustedKeys(meId, members);
  if (untrusted.length && !confirm(`${keyChangedMessage(untrusted)}\n\nTrust the new key?`)) throw new Error(keyChangedMessage(untrusted));
  untrusted.forEach(u => trustKey(meId, u));
  const mine = members.find(m => m.id === meId)?.publicKey;
  if (!mine) throw new Error('Your security key is missing. Log in again.');
  const { key, keys } = await newChatKey(members.map(m => ({ id: m.id, publicKey: m.publicKey! })), { privateKey, publicKey: mine });
  return { keys, title: title?.text ? await encryptText(key, title.text, context(title.chatId, title.epoch, 'title')) : '' };
}
