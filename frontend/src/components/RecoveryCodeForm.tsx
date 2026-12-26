import { Button } from './Button';
import { Heading } from './Heading';
import { Input } from './Input';
import { Note } from './Note';
import styles from './RecoveryCodeForm.module.css';
import './tokens.css';

type RecoveryCodeFormProps = {
  pending?: boolean;
  error?: string;
  /** The new code, shown once after a change. */
  code?: string;
  /** Called with the user's password, which the change needs. The field clears on submit. */
  onChange: (currentPassword: string) => void;
};

export function RecoveryCodeForm({ pending, error, code, onChange }: RecoveryCodeFormProps) {
  return (
    <section>
      <Heading level={3}>Recovery code</Heading>
      <form className={styles.form} action={form => onChange(String(form.get('current')))}>
        <Note>Lost your recovery code, or think someone else has seen it? Get a new one. The old code stops working.</Note>
        <label>Password<Input name="current" type="password" required autoComplete="current-password" /></label>
        {error && <Note tone="error">{error}</Note>}
        {code && <>
          <Note tone="success">Your new recovery code. Write it down or keep it in a password manager; it won’t be shown again.</Note>
          <label>New recovery code<Input readOnly value={code} onFocus={e => e.currentTarget.select()} /></label>
        </>}
        <Button variant="small" disabled={pending}>Get a new recovery code</Button>
      </form>
    </section>
  );
}
