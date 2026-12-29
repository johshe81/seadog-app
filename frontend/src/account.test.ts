import { afterEach, describe, expect, it, vi } from 'vitest';
import { changePassword, changeRecoveryCode, logIn, recover, register, resetPassword, unlock } from './account';
import type { Me } from './api';
import { encrypt, newAccountKeys, ownsPublicKey, passwordKeys, recoveryKeys, toBase64, unwrapPrivateKey, type AccountKeys, type PrivateKey } from './e2e';
import { fakeServer } from './fakeServer';

// Each password takes 600,000 PBKDF2 rounds on purpose, which is slow while other test files run alongside.
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => vi.unstubAllGlobals());

const email = 'ann@sea.dog';
const unauthorized = (detail: string) => new Response(JSON.stringify({ detail }), { status: 401 });

/** Whether the private key wrapped as `wrapped` opens what's sealed to both halves of `publicKey`. */
const opens = async (wrapped: string, wrapKey: CryptoKey, publicKey: string) => ownsPublicKey(await unwrapPrivateKey(wrapped, wrapKey) as PrivateKey, publicKey);

async function account(password = 'correct horse'): Promise<{ me: Me; keys: AccountKeys; recoveryCode: string }> {
  const { keys, recoveryCode } = await newAccountKeys((await passwordKeys(password, email)).wrapKey);
  return { me: { id: 'ann', email, role: 'user', pendingInvites: 0, friends: [], publicKey: keys.publicKey, wrappedKey: keys.wrappedKey }, keys, recoveryCode };
}

describe('register', () => {
  it('sends the auth key instead of the password, with keys the password unwraps', async () => {
    const calls = fakeServer({ 'POST /api/users': { id: 'ann', email } });

    const { recoveryCode } = await register('tok', email, 'correct horse', 'Ann');

    const body = calls[0].body as { password: string; keys: AccountKeys; token: string; name: string };
    const { authKey, wrapKey } = await passwordKeys('correct horse', email);
    expect([body.token, body.name, body.password]).toEqual(['tok', 'Ann', authKey]);
    expect(JSON.stringify(body)).not.toContain('correct horse');
    expect(await opens(body.keys.wrappedKey, wrapKey, body.keys.publicKey)).toBe(true);
    expect(recoveryCode).toMatch(/^[A-Z0-9-]{44}$/);
  });
});

describe('logIn', () => {
  it('sends the auth key and hands it back for the code step', async () => {
    const calls = fakeServer({ 'POST /api/users/login': { step: 'code' } });

    const result = await logIn(email, 'correct horse', true);

    const { authKey } = await passwordKeys('correct horse', email);
    expect(result).toEqual({ next: { step: 'code' }, credential: authKey });
    expect(calls.map(c => c.body)).toEqual([{ email, password: authKey, rememberMe: true }]);
  });

  it('never sends the typed password after a wrong password or any other failure', async () => {
    for (const response of [unauthorized('Invalid email or password.'), new Response('{"detail":"Your account is blocked."}', { status: 403 })]) {
      const calls = fakeServer({ 'POST /api/users/login': response });
      await expect(logIn(email, 'nope', false)).rejects.toThrow();
      expect(calls).toHaveLength(1);
      expect(JSON.stringify(calls[0].body)).not.toContain('nope');
    }
  });
});

describe('unlock', () => {
  it('unwraps the private key with the password', async () => {
    const { me } = await account();
    const calls = fakeServer({});

    const { key, publicKey } = await unlock(me, 'correct horse');

    expect(key.ecdh.type).toBe('private');
    expect(publicKey).toBe(me.publicKey);
    expect(calls).toHaveLength(0);
  });

  it('says when the password is wrong', async () => {
    const { me } = await account();
    await expect(unlock(me, 'nope')).rejects.toThrow('Wrong password.');
  });

  it('refuses a public key from the server that isn’t this account’s', async () => {
    const { me } = await account();
    const { keys: other } = await account('another password');
    await expect(unlock({ ...me, publicKey: other.publicKey }, 'correct horse')).rejects.toThrow('doesn’t match');
  });

  it('says the key is missing for an account without one, sending nothing', async () => {
    const { me } = await account();
    const calls = fakeServer({});

    await expect(unlock({ ...me, wrappedKey: null }, 'correct horse')).rejects.toThrow('Your security key is missing.');
    await expect(unlock({ ...me, publicKey: null }, 'correct horse')).rejects.toThrow('Your security key is missing.');
    expect(calls).toHaveLength(0);
  });

  it('no longer reads a private key wrapped before ML-KEM', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const { wrapKey } = await passwordKeys('correct horse', email);
    const wrappedKey = toBase64(await encrypt(wrapKey, new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))));
    const { me } = await account();

    await expect(unlock({ ...me, wrappedKey }, 'correct horse')).rejects.toThrow('old format');
  });
});

describe('changePassword', () => {
  it('rewraps the same private key with the new password', async () => {
    const { me, keys } = await account();
    const calls = fakeServer({ 'POST /api/users/me/password': undefined });

    await changePassword(me, 'correct horse', 'battery staple');

    const body = calls[0].body as { currentPassword: string; newPassword: string; wrappedKey: string };
    const next = await passwordKeys('battery staple', email);
    expect(body.currentPassword).toBe((await passwordKeys('correct horse', email)).authKey);
    expect(body.newPassword).toBe(next.authKey);
    expect(await opens(body.wrappedKey, next.wrapKey, keys.publicKey)).toBe(true);
  });

  it('rejects a wrong current password without asking the server', async () => {
    const { me } = await account();
    const calls = fakeServer({});

    await expect(changePassword(me, 'nope', 'battery staple')).rejects.toThrow('Current password is wrong.');
    expect(calls).toHaveLength(0);
  });
});

describe('changeRecoveryCode', () => {
  it('wraps the same private key with a new code that replaces the old one', async () => {
    const { me, keys, recoveryCode } = await account();
    const calls = fakeServer({ 'POST /api/users/me/recovery-code': undefined });

    const code = await changeRecoveryCode(me, 'correct horse');

    const body = calls[0].body as { currentPassword: string; recoveryWrappedKey: string; recoveryAuth: string };
    const fresh = await recoveryKeys(code);
    expect(code).not.toBe(recoveryCode);
    expect(body.currentPassword).toBe((await passwordKeys('correct horse', email)).authKey);
    expect(body.recoveryAuth).toBe(fresh.recoveryAuth);
    expect(await opens(body.recoveryWrappedKey, fresh.recoveryKey, keys.publicKey)).toBe(true);
  });

  it('rejects a wrong password without asking the server', async () => {
    const { me } = await account();
    const calls = fakeServer({});

    await expect(changeRecoveryCode(me, 'nope')).rejects.toThrow('Current password is wrong.');
    expect(calls).toHaveLength(0);
  });
});

describe('resetPassword', () => {
  it('makes new keys for the new password and returns the new recovery code', async () => {
    const calls = fakeServer({ 'POST /api/password-resets': undefined });

    const code = await resetPassword('rtok', email, 'battery staple');

    const body = calls[0].body as { token: string; email: string; password: string; keys: AccountKeys };
    const { authKey, wrapKey } = await passwordKeys('battery staple', email);
    expect([body.token, body.email, body.password]).toEqual(['rtok', email, authKey]);
    expect(await opens(body.keys.wrappedKey, wrapKey, body.keys.publicKey)).toBe(true);
    expect(code).toBeTruthy();
  });
});

describe('recover', () => {
  it('keeps the private key, rewrapped with the new password and a new recovery code', async () => {
    const { keys, recoveryCode } = await account('forgotten');
    const calls = fakeServer({
      'POST /api/users/recovery-key': (body: { recoveryAuth: string }) =>
        body.recoveryAuth === keys.recoveryAuth ? { recoveryWrappedKey: keys.recoveryWrappedKey } : new Response('{"detail":"Wrong email or recovery code."}', { status: 403 }),
      'POST /api/users/recover': undefined,
    });

    const { newCode } = await recover(email, recoveryCode, 'battery staple') as { newCode: string };

    const body = calls[1].body as { email: string; recoveryAuth: string; password: string; wrappedKey: string; recoveryWrappedKey: string; newRecoveryAuth: string };
    const next = await passwordKeys('battery staple', email);
    expect([body.email, body.recoveryAuth, body.password]).toEqual([email, keys.recoveryAuth, next.authKey]);
    expect(await opens(body.wrappedKey, next.wrapKey, keys.publicKey)).toBe(true);
    expect(newCode).not.toBe(recoveryCode);
    const fresh = await recoveryKeys(newCode);
    expect(body.newRecoveryAuth).toBe(fresh.recoveryAuth);
    expect(await opens(body.recoveryWrappedKey, fresh.recoveryKey, keys.publicKey)).toBe(true);

    expect('code' in body).toBe(false);

    await expect(recover(email, 'AAAA-BBBB', 'battery staple')).rejects.toThrow('Wrong email or recovery code.');
  });

  it('asks for the authenticator code before sending anything when the account needs one, then sends it', async () => {
    const { keys, recoveryCode } = await account('forgotten');
    const calls = fakeServer({ 'POST /api/users/recovery-key': { recoveryWrappedKey: keys.recoveryWrappedKey, needsCode: true }, 'POST /api/users/recover': undefined });

    expect(await recover(email, recoveryCode, 'battery staple')).toEqual({ needsCode: true });
    expect(calls.map(c => c.path)).toEqual(['/api/users/recovery-key']);

    expect(await recover(email, recoveryCode, 'battery staple', '123456')).toHaveProperty('newCode');
    expect((calls[2].body as { code: string }).code).toBe('123456');
  });
});

describe('without keys', () => {
  it('says the key is missing instead of blaming the password', async () => {
    const { me } = await account();
    const old = { ...me, wrappedKey: null, publicKey: null };
    const calls = fakeServer({});

    await expect(changePassword(old, 'correct horse', 'battery staple')).rejects.toThrow('Your security key is missing.');
    await expect(changeRecoveryCode(old, 'correct horse')).rejects.toThrow('Your security key is missing.');
    expect(calls).toHaveLength(0);
  });
});
