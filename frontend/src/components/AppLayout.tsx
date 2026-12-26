import type { ReactNode } from 'react';
import styles from './AppLayout.module.css';
import './tokens.css';

type AppLayoutProps = {
  sidebar: ReactNode;
  /** On narrow screens only one side shows: the sidebar list, or the pane. */
  showList?: boolean;
  busy?: boolean;
  /** Pinned below both columns, so it stays while moving between chats and pages. */
  player?: ReactNode;
  children?: ReactNode;
};

export function AppLayout({ sidebar, showList, busy, player, children }: AppLayoutProps) {
  return (
    <div className={`${styles.layout} ${showList ? styles.showList : styles.showPane}`} aria-busy={busy}>
      {busy && <p className={styles.visuallyHidden} role="status">Loading…</p>}
      <div className={styles.side}>{sidebar}</div>
      <main className={styles.pane}>{children}</main>
      {player && <div className={styles.player}>{player}</div>}
    </div>
  );
}
