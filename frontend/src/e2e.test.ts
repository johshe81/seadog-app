import { describe, expect, it, vi } from 'vitest';
import {
  decrypt, decryptText, encrypt, encryptText, fromBase64, identityKey, KeyFormatError, loadDeviceKey, newAccountKeys, newChatKey, newRecoveryCode, openChatKey,
  ownsPublicKey, passwordKeys, recoveryKeys, rewrap, saveDeviceKey, shareSender, toBase64, unwrapPrivateKey, type PrivateKey,
} from './e2e';

// Each password takes 600,000 PBKDF2 rounds on purpose, which is slow while other test files run alongside.
vi.setConfig({ testTimeout: 30_000 });

const aesKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const unwrap = unwrapPrivateKey;

/** An account as made before ML-KEM: a P-256 key alone, its pkcs8 wrapped as is. */
async function p256Account(wrapKey: CryptoKey) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const ecdh = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  return {
    publicKey: toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    wrappedKey: toBase64(await encrypt(wrapKey, pkcs8)),
    privateKey: { ecdh, mlKem: new Uint8Array() } as PrivateKey,
  };
}

describe('encrypt', () => {
  it('round-trips text and bytes, with a fresh nonce each time', async () => {
    const key = await aesKey();
    const a = await encryptText(key, 'ahoy ⚓');
    expect(await decryptText(key, a)).toBe('ahoy ⚓');
    expect(await encryptText(key, 'ahoy ⚓')).not.toBe(a);
    expect([...await decrypt(key, await encrypt(key, new Uint8Array([1, 2, 3])))]).toEqual([1, 2, 3]);
  });

  it('fails with another key or tampered data', async () => {
    const key = await aesKey();
    const sealed = await encrypt(key, new Uint8Array([1, 2, 3]));
    await expect(decrypt(await aesKey(), sealed)).rejects.toThrow();
    sealed[sealed.length - 1] ^= 1;
    await expect(decrypt(key, sealed)).rejects.toThrow();
  });

  it('base64 round-trips every byte', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect([...fromBase64(toBase64(bytes))]).toEqual([...bytes]);
  });
});

describe('passwordKeys', () => {
  it('derives the same auth key on any device, salted with the email', async () => {
    const a = await passwordKeys('correct horse', 'Ann@Sea.Dog ');
    const b = await passwordKeys('correct horse', 'ann@sea.dog');
    expect(b.authKey).toBe(a.authKey);
    expect(fromBase64(a.authKey)).toHaveLength(32);
    expect((await passwordKeys('correct horse', 'bob@sea.dog')).authKey).not.toBe(a.authKey);
    expect((await passwordKeys('battery staple', 'ann@sea.dog')).authKey).not.toBe(a.authKey);
  });
});

describe('recovery codes', () => {
  it('are nine groups of four unambiguous symbols', () => {
    expect(newRecoveryCode()).toMatch(/^([A-HJ-NP-Z2-9]{4}-){8}[A-HJ-NP-Z2-9]{4}$/);
    expect(newRecoveryCode()).not.toBe(newRecoveryCode());
  });

  it('ignore case, spaces and dashes', async () => {
    expect((await recoveryKeys(' abcd efgh-2345 ')).recoveryAuth).toBe((await recoveryKeys('ABCD-EFGH-2345')).recoveryAuth);
  });
});

describe('account keys', () => {
  it('wrap one private key with the password and with the recovery code', async () => {
    const { wrapKey } = await passwordKeys('correct horse', 'ann@sea.dog');
    const { keys, recoveryCode, privateKey } = await newAccountKeys(wrapKey);
    const { recoveryAuth, recoveryKey } = await recoveryKeys(recoveryCode.toLowerCase());
    expect(keys.recoveryAuth).toBe(recoveryAuth);

    const { keys: shares } = await newChatKey([{ id: 'ann', publicKey: keys.publicKey }]);
    for (const key of [privateKey, await unwrap(keys.wrappedKey, wrapKey), await unwrap(keys.recoveryWrappedKey, recoveryKey)]) {
      await expect(openChatKey(shares.ann.sealed, key)).resolves.toBeTruthy();
      expect(await ownsPublicKey(key, keys.publicKey)).toBe(true);
    }

    await expect(unwrapPrivateKey(keys.wrappedKey, (await passwordKeys('wrong', 'ann@sea.dog')).wrapKey)).rejects.toThrow();
    expect(privateKey.ecdh.extractable).toBe(false);
  });

  it('own only a public key whose P-256 and ML-KEM halves are both theirs', async () => {
    const wrapKey = await aesKey();
    const [ann, eve] = await Promise.all([newAccountKeys(wrapKey), newAccountKeys(wrapKey)]);
    const halves = (publicKey: string) => [fromBase64(publicKey).subarray(0, 65), fromBase64(publicKey).subarray(65)];
    const [annP256, annMlKem] = halves(ann.keys.publicKey);
    const [eveP256, eveMlKem] = halves(eve.keys.publicKey);

    expect(await ownsPublicKey(ann.privateKey, toBase64(new Uint8Array([...annP256, ...eveMlKem])))).toBe(false);
    expect(await ownsPublicKey(ann.privateKey, toBase64(new Uint8Array([...eveP256, ...annMlKem])))).toBe(false);
  });

  it('from before ML-KEM are no longer read', async () => {
    const wrapKey = await aesKey();
    const old = await p256Account(wrapKey);

    await expect(unwrapPrivateKey(old.wrappedKey, wrapKey)).rejects.toBeInstanceOf(KeyFormatError);
    await expect(unwrapPrivateKey(old.wrappedKey, await aesKey())).rejects.not.toBeInstanceOf(KeyFormatError);
  });

  it('still open chat keys sealed to their P-256 key alone, as history from before ML-KEM is', async () => {
    const { keys, privateKey } = await newAccountKeys(await aesKey());
    const p256Only = identityKey(keys.publicKey);
    const sender = await newAccountKeys(await aesKey());

    const anonymous = await newChatKey([{ id: 'ann', publicKey: p256Only }]);
    const authenticated = await newChatKey([{ id: 'ann', publicKey: p256Only }], { privateKey: sender.privateKey, publicKey: sender.keys.publicKey });

    await expect(openChatKey(anonymous.keys.ann.sealed, privateKey)).resolves.toBeTruthy();
    await expect(openChatKey(authenticated.keys.ann.sealed, privateKey)).resolves.toBeTruthy();
  });

  it('rewrap moves the private key to a new password', async () => {
    const old = await passwordKeys('old password', 'ann@sea.dog');
    const next = await passwordKeys('new password', 'ann@sea.dog');
    const { keys } = await newAccountKeys(old.wrapKey);

    const moved = await rewrap(keys.wrappedKey, old.wrapKey, next.wrapKey);

    const { keys: shares } = await newChatKey([{ id: 'ann', publicKey: keys.publicKey }]);
    await expect(openChatKey(shares.ann.sealed, await unwrap(moved, next.wrapKey))).resolves.toBeTruthy();
    await expect(unwrapPrivateKey(moved, old.wrapKey)).rejects.toThrow();
  });
});

describe('chat keys', () => {
  it('seal one key to each recipient that only they can open', async () => {
    const { wrapKey } = await passwordKeys('correct horse', 'ann@sea.dog');
    const ann = await newAccountKeys(wrapKey);
    const bob = await newAccountKeys(wrapKey);
    const eve = await newAccountKeys(wrapKey);

    const { key, keys } = await newChatKey([{ id: 'ann', publicKey: ann.keys.publicKey }, { id: 'bob', publicKey: bob.keys.publicKey }]);
    const sealed = await encryptText(key, 'hi both');

    expect(keys.ann.publicKey).toBe(ann.keys.publicKey);
    expect(await decryptText(await openChatKey(keys.ann.sealed, ann.privateKey), sealed)).toBe('hi both');
    expect(await decryptText(await openChatKey(keys.bob.sealed, bob.privateKey), sealed)).toBe('hi both');
    await expect(openChatKey(keys.ann.sealed, eve.privateKey)).rejects.toThrow();
  });

  it('name the member who made them, which nobody else can fake', async () => {
    const { wrapKey } = await passwordKeys('correct horse', 'ann@sea.dog');
    const [ann, bob, eve] = await Promise.all([newAccountKeys(wrapKey), newAccountKeys(wrapKey), newAccountKeys(wrapKey)]);
    const to = [{ id: 'bob', publicKey: bob.keys.publicKey }];

    const { key, keys } = await newChatKey(to, { privateKey: ann.privateKey, publicKey: ann.keys.publicKey });
    const sealed = await encryptText(key, 'from ann');
    expect(shareSender(keys.bob.sealed)).toBe(identityKey(ann.keys.publicKey));
    expect(await decryptText(await openChatKey(keys.bob.sealed, bob.privateKey), sealed)).toBe('from ann');

    const forged = await newChatKey(to, { privateKey: eve.privateKey, publicKey: ann.keys.publicKey });
    expect(shareSender(forged.keys.bob.sealed)).toBe(identityKey(ann.keys.publicKey));
    await expect(openChatKey(forged.keys.bob.sealed, bob.privateKey)).rejects.toThrow();

    expect(shareSender((await newChatKey(to)).keys.bob.sealed)).toBeUndefined();
  });
});

describe('chat key formats', () => {
  it('use ML-KEM for a recipient that has it and P-256 alone for one from before, both opening', async () => {
    const wrapKey = await aesKey();
    const [ann, bob, old] = await Promise.all([newAccountKeys(wrapKey), newAccountKeys(wrapKey), p256Account(wrapKey)]);

    const { key, keys } = await newChatKey([{ id: 'bob', publicKey: bob.keys.publicKey }, { id: 'old', publicKey: old.publicKey }],
      { privateKey: ann.privateKey, publicKey: ann.keys.publicKey });
    const sealed = await encryptText(key, 'hi');

    expect([fromBase64(keys.bob.sealed)[0], fromBase64(keys.old.sealed)[0]]).toEqual([3, 2]);
    expect(await decryptText(await openChatKey(keys.bob.sealed, bob.privateKey), sealed)).toBe('hi');
    expect(await decryptText(await openChatKey(keys.old.sealed, old.privateKey), sealed)).toBe('hi');
    expect([shareSender(keys.bob.sealed), shareSender(keys.old.sealed)]).toEqual([identityKey(ann.keys.publicKey), identityKey(ann.keys.publicKey)]);
  });

  it('need the recipient’s ML-KEM key as well as its P-256 one', async () => {
    const wrapKey = await aesKey();
    const [ann, bob, eve] = await Promise.all([newAccountKeys(wrapKey), newAccountKeys(wrapKey), newAccountKeys(wrapKey)]);
    const { keys } = await newChatKey([{ id: 'bob', publicKey: bob.keys.publicKey }], { privateKey: ann.privateKey, publicKey: ann.keys.publicKey });

    await expect(openChatKey(keys.bob.sealed, { ecdh: bob.privateKey.ecdh, mlKem: eve.privateKey.mlKem })).rejects.toThrow();
  });

  it('can’t be moved to another ML-KEM ciphertext', async () => {
    const wrapKey = await aesKey();
    const [ann, bob] = await Promise.all([newAccountKeys(wrapKey), newAccountKeys(wrapKey)]);
    const seal = () => newChatKey([{ id: 'bob', publicKey: bob.keys.publicKey }], { privateKey: ann.privateKey, publicKey: ann.keys.publicKey });
    const [a, b] = [fromBase64((await seal()).keys.bob.sealed), fromBase64((await seal()).keys.bob.sealed)];
    const ciphertext = { from: 1 + 65 + 65, to: 1 + 65 + 65 + 1088 };
    a.set(b.subarray(ciphertext.from, ciphertext.to), ciphertext.from);

    await expect(openChatKey(toBase64(a), bob.privateKey)).rejects.toThrow();
  });
});

describe('device keys', () => {
  it('are simply not kept without IndexedDB', async () => {
    const { keys, privateKey } = await newAccountKeys(await aesKey());
    await saveDeviceKey('ann', privateKey, keys.publicKey);
    expect(await loadDeviceKey('ann', keys.publicKey)).toBeUndefined();
  });

  it('bind records to their public key and validate and upgrade legacy raw keys', async () => {
    const stored = new Map<string, unknown>();
    const request = (result: () => unknown) => {
      const r: { result?: unknown; onsuccess?: () => void } = {};
      queueMicrotask(() => { r.result = result(); r.onsuccess?.(); });
      return r;
    };
    const store = { get: (k: string) => request(() => stored.get(k)), put: (v: unknown, k: string) => request(() => stored.set(k, v)) };
    vi.stubGlobal('indexedDB', { open: () => request(() => ({ transaction: () => ({ objectStore: () => store }) })) });
    const { keys, privateKey } = await newAccountKeys(await aesKey());
    const other = await newAccountKeys(await aesKey());

    await saveDeviceKey('ann', privateKey, keys.publicKey);
    stored.set('old', privateKey.ecdh);
    stored.set('legacy', privateKey);

    expect(await loadDeviceKey('ann', keys.publicKey)).toBe(privateKey);
    expect(await loadDeviceKey('ann', other.keys.publicKey)).toBeUndefined();
    expect(await loadDeviceKey('old', keys.publicKey)).toBeUndefined();
    expect(await loadDeviceKey('legacy', other.keys.publicKey)).toBeUndefined();
    expect(await loadDeviceKey('legacy', keys.publicKey)).toBe(privateKey);
    expect(stored.get('legacy')).toMatchObject({ key: privateKey, publicKey: keys.publicKey });
    vi.unstubAllGlobals();
  });
});
