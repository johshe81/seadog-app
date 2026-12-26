import type { CSSProperties } from 'react';
import { Icon } from './Icon';
import styles from './UploadProgress.module.css';
import './tokens.css';

type UploadProgressProps = {
  /** Files already sent. */
  done: number;
  total: number;
  /** Every file is a photo, so it says "photos" rather than "files". */
  photos?: boolean;
};

/** A spinner and what is being sent, with a bar of how far a batch has got. */
export function UploadProgress({ done, total, photos }: UploadProgressProps) {
  const noun = photos ? 'photo' : 'file';
  const label = total > 1 ? `Sending ${Math.min(done + 1, total)} of ${total} ${noun}s…` : `Sending ${noun}…`;
  return (
    <span className={styles.progress} role="status">
      <span className={styles.line}><Icon name="loader" />{label}</span>
      {total > 1 && <span className={styles.bar} style={{ '--done': done / total } as CSSProperties} aria-hidden="true" />}
    </span>
  );
}
