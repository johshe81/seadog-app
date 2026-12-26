/** `publicKey` is missing for accounts that haven't set up encryption yet. `customAvatarId` is a photo the signed-in user gave this friend, seen only by them. */
export type UserView = { id: string; email: string; name?: string | null; avatarId?: string | null; customAvatarId?: string | null; publicKey?: string | null };
/** `wrappedKey` is the private key, encrypted with a key derived from the password (see e2e.ts); null before encryption is set up. */
export type Me = UserView & { role: 'admin' | 'user'; pendingInvites: number; friends: UserView[]; wrappedKey?: string | null };
/** `width` and `height` are an image's pixel size; missing on older images. Files sent together share a `group`. */
export type Attachment = { id: string; contentType: string; name?: string | null; width?: number | null; height?: number | null; group?: string | null };
export type Gif = { url: string; width: number; height: number; title?: string | null };
export type GifResult = Gif & { previewUrl: string };
/** What the sender found at the text's first link; `imageId` is an encrypted JPEG served like an attachment. */
export type LinkPreview = { title?: string | null; imageId?: string | null };
export type Message = { senderId: string; text: string; sentAt: string; likedBy: string[]; editedAt?: string | null; attachment?: Attachment | null; gif?: Gif | null; preview?: LinkPreview | null };
/** `epoch` picks the chat key the message is encrypted with. */
export type ChatMessage = Message & { epoch: number };
type EncryptedText = { text: string; epoch: number };
/** A chat as `/api/chats` lists it: `keys` holds only the epochs `title` and `firstText` need; `lastMessageAt` is null until there's a visible message. */
export type EncryptedChatSummary = {
  id: string; participants: string[]; lastMessageAt?: string | null; unread: boolean; members: UserView[];
  title?: EncryptedText | null; firstText?: EncryptedText | null; keys: Record<string, string>;
};
export type ChatSummary = { id: string; members: UserView[]; title: string; lastMessageAt: string; unread: boolean };
/** As the server sends it: texts are ciphertext, and `keys` holds this user's sealed chat key per epoch. */
export type EncryptedChat = Omit<Chat, 'title' | 'customTitle' | 'keys' | 'keyVerified'> & { title?: EncryptedText | null; firstText?: EncryptedText | null; keys: Record<string, string> };
/** Decrypted; `title` falls back to the first message, `customTitle` is the one set by renaming ("" for none). `keyVerified`: the
 * current epoch's key provably came from a member, so it may be used to send (see decryptChat). */
export type Chat = {
  id: string; title: string; customTitle: string; participants: string[]; messages: ChatMessage[]; firstMessageIndex: number; hasOlder: boolean; members: UserView[];
  epoch: number; keys: Map<number, CryptoKey>; needsNewKey: boolean; keyVerified: boolean;
};

const KLIPY_MEDIA_HOSTS = ['static.klipy.com', 'static1.klipy.com', 'static2.klipy.com'];

/** GIF links come encrypted from other people, so only Klipy's CDN is ever loaded. */
export function isKlipyMedia(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.port === '' && u.username === '' && u.password === '' && KLIPY_MEDIA_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

export const displayName = (u: UserView) => u.name || u.email;

export const AVATAR_SIDE = 512;

export const avatarUrl = (u: UserView) => u.customAvatarId
  ? `${apiBase}/api/users/me/friends/${u.id}/avatars/${u.customAvatarId}`
  : u.avatarId ? `${apiBase}/api/users/${u.id}/avatars/${u.avatarId}` : undefined;

export const matchesQuery = (u: UserView, q: string) => {
  const term = q.trim().toLowerCase();
  return [u.name, u.email].some(s => s?.toLowerCase().includes(term));
};

// Empty on the web (same origin); the native apps are served from the device, so they need the server's absolute URL.
export const apiBase = import.meta.env.VITE_API_URL ?? '';

/** A link to a page of the web app, for sending to someone: the native apps run on a device origin, so it points at the server. */
export const appLink = (path: string) => `${apiBase || location.origin}${path}`;

export class ApiError extends Error {
  status: number;
  type?: string;
  constructor(message: string, status: number, type?: string) { super(message); this.status = status; this.type = type; }
}

/** The server's problem type for a request that lost a race with another one and committed nothing (see ConcurrencyConflict.cs). */
export const LOST_RACE = 'urn:seadog:concurrency-conflict';
const RACE_RETRIES = 2;

export async function api<T = void>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request<T>(path, body, method);
    } catch (e) {
      if (!(e instanceof ApiError && e.type === LOST_RACE && attempt < RACE_RETRIES)) throw e;
    }
  }
}

async function request<T>(path: string, body: unknown, method: string): Promise<T> {
  const res = await fetch(apiBase + path, body === undefined
    ? undefined
    : body instanceof FormData
      ? { method, body }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    const problem = await res.json().catch(() => null);
    throw new ApiError(problem?.detail ?? problem?.title ?? `Request failed (${res.status})`, res.status, problem?.type);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** `image` is a data: URI: the server fetches the page and image so the sender's browser never contacts the linked site. */
export type LinkMetadata = { title?: string | null; image?: string | null };

/** Null when the page has neither, or can't be fetched. */
export const fetchLinkMetadata = (url: string) =>
  api<LinkMetadata | undefined>(`/api/link-preview?url=${encodeURIComponent(url)}`).then(p => p ?? null, () => null);

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
