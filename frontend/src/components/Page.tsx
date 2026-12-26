import type { ReactNode } from 'react';
import styles from './Page.module.css';
import './tokens.css';

/** Stacks page sections; `scroll` makes it fill the rest of its flex column and scroll. */
export function Page({ scroll, children }: { scroll?: boolean; children: ReactNode }) {
  return <div className={scroll ? `${styles.page} ${styles.scroll}` : styles.page}>{children}</div>;
}
