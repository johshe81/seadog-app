import { Heading } from './Heading';
import styles from './ThemeSettings.module.css';
import './tokens.css';

type PrivacySettingsProps = {
  screenCaptureAllowed: boolean;
  onChangeScreenCapture: (allowed: boolean) => void;
};

export function PrivacySettings({ screenCaptureAllowed, onChangeScreenCapture }: PrivacySettingsProps) {
  return (
    <section>
      <Heading level={3}>Privacy</Heading>
      <label className={styles.option}>
        <input type="checkbox" checked={screenCaptureAllowed} onChange={e => onChangeScreenCapture(e.target.checked)} />
        Allow screenshots
      </label>
    </section>
  );
}
