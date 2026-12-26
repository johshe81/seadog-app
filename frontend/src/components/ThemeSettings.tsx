import type { Theme } from '../theme';
import { Heading } from './Heading';
import styles from './ThemeSettings.module.css';
import './tokens.css';

const options: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

type ThemeSettingsProps = {
  theme: Theme;
  onChange: (theme: Theme) => void;
};

export function ThemeSettings({ theme, onChange }: ThemeSettingsProps) {
  return (
    <section>
      <Heading level={3}>Appearance</Heading>
      <div role="radiogroup" aria-label="Theme" className={styles.options}>
        {options.map(o => (
          <label key={o.value} className={styles.option}>
            <input type="radio" name="theme" value={o.value} checked={theme === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </section>
  );
}
