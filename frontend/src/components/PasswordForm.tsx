import { Button } from './Button';
import { Heading } from './Heading';
import { Input } from './Input';
import { Note } from './Note';
import styles from './PasswordForm.module.css';
import './tokens.css';

type PasswordFormProps = {
  pending?: boolean;
  error?: string;
  /** Shown after a successful change. */
  notice?: string;
  /** The fields clear on submit, so a failed change is typed again. */
  onSave: (currentPassword: string, newPassword: string) => void;
};

export function PasswordForm({ pending, error, notice, onSave }: PasswordFormProps) {
  return (
    <section>
      <Heading level={3}>Password</Heading>
      <form className={styles.form} action={form => onSave(String(form.get('current')), String(form.get('new')))}>
        <label>Current password<Input name="current" type="password" required autoComplete="current-password" /></label>
        <label>New password<Input name="new" type="password" required minLength={8} autoComplete="new-password" /></label>
        {error && <Note tone="error">{error}</Note>}
        {notice && <Note tone="success">{notice}</Note>}
        <Button variant="small" disabled={pending}>Change password</Button>
      </form>
    </section>
  );
}
