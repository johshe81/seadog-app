import type { ReactNode } from 'react';
import styles from './Note.module.css';
import './tokens.css';

type NoteProps = {
  id?: string;
  /** `success` confirms that something the user did worked. */
  tone?: 'muted' | 'error' | 'success';
  /** Fills and centers in its container, for empty states. */
  center?: boolean;
  children: ReactNode;
};

export function Note({ id, tone = 'muted', center, children }: NoteProps) {
  return (
    <p id={id} className={[styles.note, styles[tone], center && styles.center].filter(Boolean).join(' ')} role={tone === 'error' ? 'alert' : tone === 'success' ? 'status' : undefined}>
      {children}
    </p>
  );
}
