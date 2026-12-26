import type { ReactNode } from 'react';
import { Button } from './Button';
import styles from './PaneHeader.module.css';
import './tokens.css';

export function PaneHeader({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  return (
    <div className={styles.header}>
      <Button variant="icon" className={styles.back} aria-label="Back to chats" onClick={onBack} icon="back" />
      <h2>{title}</h2>
      {children}
    </div>
  );
}
