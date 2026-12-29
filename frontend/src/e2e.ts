// End-to-end encryption, all on the device; the server only stores what this module has encrypted.
// - The password gives an auth key (sent instead of the password) and a wrapping key that never leaves the device.
// - Each account has a P-256 ECDH key pair and an ML-KEM-768 one; the server keeps both private keys wrapped with the password
//   and with a recovery code.
// - Each chat epoch has a random AES key, sealed to every participant's public keys. Hybrid, so it stays safe while either
//   P-256 or ML-KEM holds.
// Ciphertext is AES-256-GCM: nonce[12] | ciphertext+tag, base64 when it's text.

import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';

const { subtle } = crypto;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const PBKDF2_ITERATIONS = 600_000;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;
const PUBLIC_KEY_BYTES = 65;
const ML_KEM_SEED_BYTES = 64;
const ML_KEM_CIPHERTEXT_BYTES = 1088;

type Bytes = Uint8Array<ArrayBuffer>;

/**
 * ponytail: browsers can't do ML-KEM yet, so its secret key is plain bytes, which page code (and so an XSS) could read out,
 * unlike the non-extractable P-256 key; move it into WebCrypto once ML-KEM lands there.
 */
export type PrivateKey = { ecdh: CryptoKey; mlKem: Uint8Array };

export type KeyShare = { sealed: string; publicKey: string };
export type AccountKeys = { publicKey: string; wrappedKey: string; recoveryWrappedKey: string; recoveryAuth: string };

export function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export const fromBase64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));

const aesKey = (raw: Bytes) => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** `context` is authenticated but not stored: decrypting needs the same one, so ciphertext can't be moved to another place. */
export async function encrypt(key: CryptoKey, data: BufferSource, context = '') {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, key, data));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return out;
}

/** Throws if the key or context is wrong, or the data was tampered with. */
export async function decrypt(key: CryptoKey, data: Bytes, context = '') {
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: encoder.encode(context) }, key, data.subarray(12)));
}

export const encryptText = async (key: CryptoKey, text: string, context = '') => toBase64(await encrypt(key, encoder.encode(text), context));
export const decryptText = async (key: CryptoKey, text: string, context = '') => decoder.decode(await decrypt(key, fromBase64(text), context));

let lastDerived: { id: string; keys: Promise<{ authKey: string; wrapKey: CryptoKey }> } | undefined;

/**
 * Salted with the email, so any device can derive both before logging in. The last result is kept, since logging in
 * derives twice; it's found by a hash, so the password itself isn't kept.
 */
export async function passwordKeys(password: string, email: string) {
  const salt = `seadog:${email.trim().toLowerCase()}`;
  const id = toBase64(new Uint8Array(await subtle.digest('SHA-256', encoder.encode(`${salt}\n${password}`))));
  if (lastDerived?.id !== id) lastDerived = { id, keys: derivePasswordKeys(password, salt) };
  return lastDerived.keys;
}

async function derivePasswordKeys(password: string, salt: string) {
  const base = await subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: PBKDF2_ITERATIONS }, base, 512));
  return { authKey: toBase64(bits.subarray(0, 32)), wrapKey: await aesKey(bits.slice(32)) };
}

// 32 symbols that can't be mistaken for each other, so each random byte maps evenly to one (5 bits each, 180 bits in all).
const CODE_SYMBOLS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newRecoveryCode = () =>
  [...crypto.getRandomValues(new Uint8Array(36))].map(b => CODE_SYMBOLS[b & 31]).join('').match(/.{4}/g)!.join('-');

export async function recoveryKeys(code: string) {
  const base = await subtle.importKey('raw', encoder.encode(code.toUpperCase().replace(/[^A-Z0-9]/g, '')), 'HKDF', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode('seadog-recovery') }, base, 512));
  return { recoveryAuth: toBase64(bits.subarray(0, 32)), recoveryKey: await aesKey(bits.slice(32)) };
}

/** Non-extractable, so code on the page can use it but never read it out. */
const importPrivateKey = (pkcs8: Bytes) => subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveBits']);

// Public key: P-256 raw[65] | ML-KEM-768 encapsulation key[1184], base64.
// Wrapped private key: HYBRID_KEY | ML-KEM seed[64] | P-256 pkcs8.
const HYBRID_KEY = 1;

export async function newAccountKeys(wrapKey: CryptoKey) {
  const pair = await subtle.generateKey(ECDH, true, ['deriveBits']);
  const ecdhPublicKey = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  const seed = crypto.getRandomValues(new Uint8Array(ML_KEM_SEED_BYTES));
  const mlKem = ml_kem768.keygen(seed);
  const plain = concat(new Uint8Array([HYBRID_KEY]), seed, pkcs8);
  const recoveryCode = newRecoveryCode();
  const { recoveryAuth, recoveryKey } = await recoveryKeys(recoveryCode);
  const keys: AccountKeys = {
    publicKey: toBase64(concat(ecdhPublicKey, mlKem.publicKey)),
    wrappedKey: toBase64(await encrypt(wrapKey, plain)),
    recoveryWrappedKey: toBase64(await encrypt(recoveryKey, plain)),
    recoveryAuth,
  };
  return { keys, recoveryCode, privateKey: { ecdh: await importPrivateKey(pkcs8), mlKem: mlKem.secretKey } as PrivateKey };
}

/** Moves a wrapped private key from one wrapping key to another, e.g. to a new password. */
export const rewrap = async (wrapped: string, from: CryptoKey, to: CryptoKey) => toBase64(await encrypt(to, await decrypt(from, fromBase64(wrapped))));

export class KeyFormatError extends Error {}

/** Throws KeyFormatError for a key in a format this no longer reads, and anything else when `wrapKey` is wrong. */
export async function unwrapPrivateKey(wrapped: string, wrapKey: CryptoKey): Promise<PrivateKey> {
  const plain = await decrypt(wrapKey, fromBase64(wrapped));
  if (plain[0] !== HYBRID_KEY) throw new KeyFormatError('Your security key is in an old format. Ask an admin to reset your password.');
  const seed = plain.subarray(1, 1 + ML_KEM_SEED_BYTES);
  return { ecdh: await importPrivateKey(plain.subarray(1 + ML_KEM_SEED_BYTES)), mlKem: ml_kem768.keygen(seed).secretKey };
}

/** The P-256 half of a public key, which is the whole key before ML-KEM; shares name their sender by it. */
export const identityKey = (publicKey: string) => toBase64(fromBase64(publicKey).subarray(0, PUBLIC_KEY_BYTES));

const importPublicKey = (raw: Bytes) => subtle.importKey('raw', raw, ECDH, false, []);
const ecdh = async (privateKey: CryptoKey, publicKey: CryptoKey) => new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256));

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};

async function shareKey(secrets: Uint8Array[], info: Uint8Array) {
  const base = await subtle.importKey('raw', concat(...secrets), 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: info as Bytes }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Share formats. v1 (unauthenticated, still opened for history): ephemeral public key | AES-GCM. v2: 0x02 | sender's P-256
// key | ephemeral public key | AES-GCM, keyed by ECDH(ephemeral, recipient) and ECDH(sender, recipient), so only someone
// holding the sender's private key (or the recipient's) can make a share that opens. v3, for a recipient with ML-KEM: v2 plus
// an ML-KEM ciphertext after the ephemeral key, whose shared secret is also in the key. A raw P-256 key starts with 0x04.
// the sender is still proven by P-256 only, so breaking P-256 would allow forged (not opened) shares; sign with
// ML-DSA if that matters.
const AUTHENTICATED = 2;
const HYBRID = 3;
const V1_INFO = encoder.encode('seadog-chat-key');
const v2Info = (sender: Uint8Array, ephemeral: Uint8Array) => concat(encoder.encode('seadog-chat-key-v2'), sender, ephemeral);
// The ciphertext goes in hashed: HKDF's info is capped at 1 KB in some runtimes.
const v3Info = async (sender: Uint8Array, ephemeral: Uint8Array, kemCiphertext: Bytes) =>
  concat(encoder.encode('seadog-chat-key-v3'), sender, ephemeral, new Uint8Array(await subtle.digest('SHA-256', kemCiphertext)));

/**
 * A new chat key, sealed to each recipient. With `sender` (the caller's own keys) each share proves who made it (see
 * shareSender) and uses ML-KEM where the recipient has it; without, the shares are anonymous and P-256 only, as tests still
 * make for history.
 */
export async function newChatKey(recipients: { id: string; publicKey: string }[], sender?: { privateKey: PrivateKey; publicKey: string }) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const keys: Record<string, KeyShare> = {};
  for (const { id, publicKey } of recipients) {
    const ephemeral = await subtle.generateKey(ECDH, true, ['deriveBits']);
    const recipient = fromBase64(publicKey);
    const theirs = await importPublicKey(recipient.subarray(0, PUBLIC_KEY_BYTES));
    const mine = new Uint8Array(await subtle.exportKey('raw', ephemeral.publicKey));
    let share: Uint8Array;
    if (!sender) {
      share = concat(mine, await encrypt(await shareKey([await ecdh(ephemeral.privateKey, theirs)], V1_INFO), raw));
    } else {
      const from = fromBase64(identityKey(sender.publicKey));
      const secrets = [await ecdh(ephemeral.privateKey, theirs), await ecdh(sender.privateKey.ecdh, theirs)];
      if (recipient.length > PUBLIC_KEY_BYTES) {
        const kem = ml_kem768.encapsulate(recipient.subarray(PUBLIC_KEY_BYTES));
        const ciphertext = new Uint8Array(kem.cipherText);
        share = concat(new Uint8Array([HYBRID]), from, mine, ciphertext,
          await encrypt(await shareKey([...secrets, kem.sharedSecret], await v3Info(from, mine, ciphertext)), raw));
      } else {
        share = concat(new Uint8Array([AUTHENTICATED]), from, mine, await encrypt(await shareKey(secrets, v2Info(from, mine)), raw));
      }
    }
    keys[id] = { sealed: toBase64(share), publicKey };
  }
  return { key: await aesKey(raw), keys };
}

/** Whether something sealed to both halves of `publicKey` opens with `privateKey`. */
export async function ownsPublicKey(privateKey: PrivateKey, publicKey: string) {
  const { keys } = await newChatKey([{ id: 'self', publicKey }], { privateKey, publicKey });
  return openChatKey(keys.self.sealed, privateKey).then(() => true, () => false);
}

export async function openChatKey(sealed: string, privateKey: PrivateKey) {
  const bytes = fromBase64(sealed);
  const mine = privateKey.ecdh;
  if (bytes[0] !== AUTHENTICATED && bytes[0] !== HYBRID) {
    const theirs = await importPublicKey(bytes.subarray(0, PUBLIC_KEY_BYTES));
    return aesKey(await decrypt(await shareKey([await ecdh(mine, theirs)], V1_INFO), bytes.subarray(PUBLIC_KEY_BYTES)));
  }
  let at = 1;
  const take = (n: number) => bytes.subarray(at, at += n);
  const sender = take(PUBLIC_KEY_BYTES);
  const ephemeral = take(PUBLIC_KEY_BYTES);
  const secrets = [await ecdh(mine, await importPublicKey(ephemeral)), await ecdh(mine, await importPublicKey(sender))];
  if (bytes[0] === AUTHENTICATED) return aesKey(await decrypt(await shareKey(secrets, v2Info(sender, ephemeral)), bytes.subarray(at)));
  const kemCiphertext = take(ML_KEM_CIPHERTEXT_BYTES);
  const key = await shareKey([...secrets, ml_kem768.decapsulate(kemCiphertext, privateKey.mlKem)], await v3Info(sender, ephemeral, kemCiphertext));
  return aesKey(await decrypt(key, bytes.subarray(at)));
}

/**
 * The P-256 public key (see identityKey) of whoever made an authenticated share, or undefined for an anonymous one. Only
 * trust it once the share has opened.
 */
export function shareSender(sealed: string) {
  const bytes = fromBase64(sealed);
  return bytes[0] === AUTHENTICATED || bytes[0] === HYBRID ? toBase64(bytes.subarray(1, 1 + PUBLIC_KEY_BYTES)) : undefined;
}

function keyStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('seadog-keys', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = run(open.result.transaction('keys', mode).objectStore('keys'));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    };
  });
}

type DeviceKeyRecord = { key: PrivateKey; publicKey: string };

// Binding the key to its validated public key keeps a reset account from unlocking with the old key. Legacy raw keys are
// validated and upgraded on read; a bare CryptoKey from before ML-KEM is ignored. Without IndexedDB, keys just aren't kept.
export const saveDeviceKey = (userId: string, key: PrivateKey, publicKey: string) =>
  keyStore('readwrite', s => s.put({ key, publicKey } satisfies DeviceKeyRecord, userId)).catch(() => {});
export async function loadDeviceKey(userId: string, publicKey: string): Promise<PrivateKey | undefined> {
  const stored = await keyStore<PrivateKey | CryptoKey | DeviceKeyRecord | undefined>('readonly', s => s.get(userId)).catch(() => undefined);
  if (stored && 'key' in stored) return stored.publicKey === publicKey ? stored.key : undefined;
  if (!stored || !('mlKem' in stored) || !await ownsPublicKey(stored, publicKey).catch(() => false)) return undefined;
  await saveDeviceKey(userId, stored, publicKey);
  return stored;
}
export const forgetDeviceKey = (userId: string) => keyStore('readwrite', s => s.delete(userId)).catch(() => {});
