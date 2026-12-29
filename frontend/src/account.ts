import { api, type Me, type UserView } from './api';
import { KeyFormatError, newAccountKeys, newRecoveryCode, ownsPublicKey, passwordKeys, recoveryKeys, rewrap, unwrapPrivateKey, type PrivateKey } from './e2e';

/** What login asks for after a correct password; `setup` comes with a new authenticator secret to confirm. */
export type LoginStep = { step: 'code' | 'setup'; secret?: string; uri?: string };

export async function register(token: string, email: string, password: string, name: string) {
  const { authKey, wrapKey } = await passwordKeys(password, email);
  const { keys, recoveryCode } = await newAccountKeys(wrapKey);
  const user = await api<UserView>('/api/users', { token, email, password: authKey, name, keys });
  return { email: user.email, recoveryCode };
}

/** The server is sent the auth key, never the password. `credential` is what worked, to send again with the 2FA code. */
export async function logIn(email: string, password: string, rememberMe: boolean) {
  const { authKey } = await passwordKeys(password, email);
  const next = await api<LoginStep | undefined>('/api/users/login', { email, password: authKey, rememberMe });
  return { next, credential: authKey };
}

const MISSING_KEY = 'Your security key is missing. Ask an admin to reset your password.';

/** Unlocks this device's private key. */
export async function unlock(me: Me, password: string): Promise<{ key: PrivateKey; publicKey: string }> {
  const { wrappedKey, publicKey } = me;
  if (!wrappedKey || !publicKey) throw new Error(MISSING_KEY);
  const { wrapKey } = await passwordKeys(password, me.email);
  let key: PrivateKey;
  try {
    key = await unwrapPrivateKey(wrappedKey, wrapKey);
  } catch (e) {
    throw e instanceof KeyFormatError ? e : new Error('Wrong password.');
  }
  // The server hands out this public key to everyone; it must be the one that belongs to this private key.
  if (!await ownsPublicKey(key, publicKey)) throw new Error('Your account’s public key doesn’t match your private key.');
  return { key, publicKey };
}

/** Unwraps this user's private key with their password and wraps it with `to`; also returns the auth key to prove the password. */
async function rewrapOwnKey(me: Me, currentPassword: string, to: CryptoKey) {
  if (!me.wrappedKey) throw new Error(MISSING_KEY);
  const current = await passwordKeys(currentPassword, me.email);
  try {
    return { authKey: current.authKey, wrapped: await rewrap(me.wrappedKey, current.wrapKey, to) };
  } catch {
    throw new Error('Current password is wrong.');
  }
}

/** Stops pushes to every device, so call syncPush again for this one. */
export async function changePassword(me: Me, currentPassword: string, newPassword: string) {
  const next = await passwordKeys(newPassword, me.email);
  const { authKey, wrapped } = await rewrapOwnKey(me, currentPassword, next.wrapKey);
  await api('/api/users/me/password', { currentPassword: authKey, newPassword: next.authKey, wrappedKey: wrapped, stopPushes: true });
}

/** Wraps the private key with a new recovery code, which replaces the old one; returns the new code. */
export async function changeRecoveryCode(me: Me, currentPassword: string) {
  const code = newRecoveryCode();
  const { recoveryAuth, recoveryKey } = await recoveryKeys(code);
  const { authKey, wrapped } = await rewrapOwnKey(me, currentPassword, recoveryKey);
  await api('/api/users/me/recovery-code', { currentPassword: authKey, recoveryWrappedKey: wrapped, recoveryAuth });
  return code;
}

/** An admin reset can't recover the old key, so it makes new ones; returns the new recovery code. */
export async function resetPassword(token: string, email: string, password: string) {
  const { authKey, wrapKey } = await passwordKeys(password, email);
  const { keys, recoveryCode } = await newAccountKeys(wrapKey);
  await api('/api/password-resets', { token, email, password: authKey, keys });
  return recoveryCode;
}

/**
 * Keeps the private key, so every message stays readable. The used code is replaced; returns the new one, or `needsCode`
 * when the account logs in with an authenticator code and none was given, so it can be asked for and this called again.
 */
export async function recover(email: string, code: string, newPassword: string, authenticatorCode = ''): Promise<{ newCode: string } | { needsCode: true }> {
  const { recoveryAuth, recoveryKey } = await recoveryKeys(code);
  const { recoveryWrappedKey, needsCode } = await api<{ recoveryWrappedKey: string; needsCode: boolean }>('/api/users/recovery-key', { email, recoveryAuth });
  if (needsCode && !authenticatorCode) return { needsCode: true };
  const { authKey, wrapKey } = await passwordKeys(newPassword, email);
  const newCode = newRecoveryCode();
  const next = await recoveryKeys(newCode);
  await api('/api/users/recover', {
    email, recoveryAuth, password: authKey,
    wrappedKey: await rewrap(recoveryWrappedKey, recoveryKey, wrapKey),
    recoveryWrappedKey: await rewrap(recoveryWrappedKey, recoveryKey, next.recoveryKey),
    newRecoveryAuth: next.recoveryAuth,
    code: authenticatorCode || undefined,
  });
  return { newCode };
}
