import styles from './ChatSkeleton.module.css';
import './tokens.css';

const bubbles = [
  { side: 'theirs', width: '45%' },
  { side: 'mine', width: '30%' },
  { side: 'theirs', width: '60%' },
  { side: 'mine', width: '50%' },
  { side: 'theirs', width: '35%' },
] as const;

/** Placeholder message `<li>`s; render inside a list. */
export function ChatSkeleton() {
  return bubbles.map(({ side, width }, i) => (
    <li key={i} className={`${styles.bubble} ${styles[side]}`} style={{ width }} aria-hidden="true" />
  ));
}
