import { useState } from 'react';
import { renderSVG } from 'uqr';
import logo from '../assets/logo.svg';
import styles from './AuthForm.module.css';
import { Button } from './Button';
import { Input } from './Input';
import { Note } from './Note';
import './tokens.css';

/**
 * `register` is reached only through an invite link, `reset` only through a password reset link; `invite` requests one.
 * `code` and `setup` follow a correct password: `setup` turns on two-factor authentication, `code` asks for its code.
 * `unlock` asks a logged-in user for their password to read messages on this device; `recover` sets a new password with
 * the recovery code, and `recoveryCode` shows a new recovery code once.
 */
export type AuthMode = 'login' | 'register' | 'invite' | 'code' | 'setup' | 'reset' | 'unlock' | 'recover' | 'recoveryCode';

const titles = {
  login: 'Log in', register: 'Create account', invite: 'Request an invite',
  code: 'Enter your code', setup: 'Set up two-factor authentication', reset: 'Choose a new password',
  unlock: 'Unlock your messages', recover: 'Use your recovery code', recoveryCode: 'Save your recovery code',
};
const submits = {
  login: 'Log in', register: 'Register', invite: 'Request invite', code: 'Verify', setup: 'Verify', reset: 'Save password',
  unlock: 'Unlock', recover: 'Save password', recoveryCode: 'I’ve saved it',
};

type AuthFormProps = {
  mode: AuthMode;
  email?: string;
  name?: string;
  /** Required in `setup` mode: the secret to add to an authenticator app, and its `otpauth://` link. */
  totp?: { secret: string; uri: string };
  /** Required in `recoveryCode` mode. */
  recoveryCode?: string;
  error?: string;
  /** Shown after a successful step, e.g. an invite request. */
  notice?: string;
  pending?: boolean;
  action: (form: FormData) => void;
  /** The link under the form; left out, there is none. */
  onToggleMode?: () => void;
  /** Offered when logging in or resetting: setting a new password with the recovery code keeps old messages readable. */
  onRecover?: () => void;
};

export function AuthForm({ mode, email, name, totp, recoveryCode, error, notice, pending, action, onToggleMode, onRecover }: AuthFormProps) {
  // React resets the form after each attempt, back to defaultChecked.
  const [rememberMe, setRememberMe] = useState(false);
  const asksEmail = mode === 'login' || mode === 'register' || mode === 'invite' || mode === 'reset' || mode === 'recover';
  const asksPassword = mode === 'login' || mode === 'register' || mode === 'reset' || mode === 'unlock' || mode === 'recover';
  const choosesPassword = mode === 'register' || mode === 'reset' || mode === 'recover';
  const asksCode = mode === 'code' || mode === 'setup';
  return (
    <main className={styles.center}>
      <form className={styles.card} action={action}>
        <h1><img src={logo} alt="" width={40} height={40} />SeaDog</h1>
        <h2>{titles[mode]}</h2>
        {mode === 'register' && <label>Name<Input name="name" required maxLength={100} autoComplete="name" defaultValue={name} /></label>}
        {asksEmail && <label>Email<Input name="email" type="email" required autoComplete="email" defaultValue={email} /></label>}
        {mode === 'recover' && <label>Recovery code
          <Input name="recoveryCode" required autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        </label>}
        {mode === 'unlock' && <Note>Your messages are end-to-end encrypted. Enter your password to read them on this device.</Note>}
        {asksPassword && <label>{mode === 'reset' || mode === 'recover' ? 'New password' : 'Password'}
          <Input name="password" type="password" required minLength={choosesPassword ? 8 : undefined}
            autoComplete={choosesPassword ? 'new-password' : 'current-password'} />
        </label>}
        {(mode === 'login' || mode === 'register' || mode === 'unlock') && <label className={styles.remember}><input name="rememberMe" type="checkbox" defaultChecked={rememberMe} onChange={e => setRememberMe(e.target.checked)} />Remember me</label>}
        {mode === 'reset' && <Note>A new password set here can’t open your old messages. Have your recovery code? Use it instead to keep them.</Note>}
        {mode === 'setup' && totp && <>
          <Note>Scan this with an authenticator app, or add the key by hand, then enter the 6-digit code it shows.</Note>
          <img className={styles.qr} src={`data:image/svg+xml,${encodeURIComponent(renderSVG(totp.uri))}`} alt="QR code for your authenticator app" />
          <label>Key<Input readOnly value={totp.secret} onFocus={e => e.currentTarget.select()} /></label>
          <Button type="button" variant="link" onClick={() => { location.href = totp.uri; }}>Open in authenticator app</Button>
        </>}
        {mode === 'recoveryCode' && <>
          <Note>Your messages are end-to-end encrypted, so not even an admin can open them. If you forget your password, this code is the only way back to them. Write it down or keep it in a password manager; it won’t be shown again.</Note>
          <label>Recovery code<Input readOnly value={recoveryCode} onFocus={e => e.currentTarget.select()} /></label>
        </>}
        {mode === 'code' && <Note>Enter the 6-digit code from your authenticator app.</Note>}
        {asksCode && <label>Code
          <Input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} />
        </label>}
        {error && <Note tone="error">{error}</Note>}
        {notice && <Note tone="success">{notice}</Note>}
        <Button loading={pending}>{submits[mode]}</Button>
        {onRecover && (mode === 'login' || mode === 'reset') && <Button type="button" variant="link" onClick={onRecover}>
          {mode === 'login' ? 'Forgot your password?' : 'Use my recovery code'}
        </Button>}
        {onToggleMode && <Button type="button" variant="link" onClick={onToggleMode}>
          {mode === 'login' ? 'No account? Request an invite' : mode === 'register' || mode === 'invite' ? 'Have an account? Log in' : mode === 'unlock' ? 'Log out' : 'Back to log in'}
        </Button>}
      </form>
    </main>
  );
}
