import { Button } from './Button';
import styles from './UpdateBanner.module.css';
import './tokens.css';

type UpdateBannerProps = {
  /** Leave out in the native apps, where reloading the page doesn't install a new build. */
  onRefresh?: () => void;
  /** Downloads and installs the new build; only the Android app can. */
  onUpdate?: () => void;
  updating?: boolean;
  error?: string;
  onClose: () => void;
};

export function UpdateBanner({ onRefresh, onUpdate, updating, error, onClose }: UpdateBannerProps) {
  return (
    <div className={styles.banner} role="status">
      <p className={styles.text}>
        {error || (onRefresh || onUpdate ? 'A new version of SeaDog is available.' : 'A new version of SeaDog is available. Update the app to get it.')}
      </p>
      {onRefresh && <Button variant="small" onClick={onRefresh}>Refresh</Button>}
      {onUpdate && <Button variant="small" loading={updating} onClick={onUpdate}>Update</Button>}
      <Button variant="icon" icon="close" aria-label="Dismiss" onClick={onClose} />
    </div>
  );
}
