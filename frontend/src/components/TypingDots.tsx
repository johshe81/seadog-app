import styles from './TypingDots.module.css';
import './tokens.css';

/** Three bouncing dots saying someone is typing, in the text's colour. */
export function TypingDots({ label }: { label: string }) {
  return (
    <span className={styles.dots} role="img" aria-label={label}>
      <span /><span /><span />
    </span>
  );
}
