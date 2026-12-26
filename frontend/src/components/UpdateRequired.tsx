import logo from '../assets/logo.svg';
import styles from './AuthForm.module.css';
import { Button } from './Button';
import { Note } from './Note';
import './tokens.css';

type UpdateRequiredProps = {
  /** Downloads and installs the new build; left out where only the App Store can. */
  onUpdate?: () => void;
  updating?: boolean;
  error?: string;
};

/** Replaces the whole app when the server no longer works with the installed version. */
export function UpdateRequired({ onUpdate, updating, error }: UpdateRequiredProps) {
  return (
    <main className={styles.center}>
      <div className={styles.card}>
        <h1><img src={logo} alt="" width={40} height={40} />SeaDog</h1>
        <h2>Update required</h2>
        <Note>
          {onUpdate
            ? 'This version of SeaDog no longer works. Update to keep chatting.'
            : 'This version of SeaDog no longer works. Update it in the App Store to keep chatting.'}
        </Note>
        {error && <Note tone="error">{error}</Note>}
        {onUpdate && <Button loading={updating} onClick={onUpdate}>Update</Button>}
      </div>
    </main>
  );
}
