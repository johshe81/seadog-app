import type { ReactNode } from 'react';
import styles from './Heading.module.css';
import './tokens.css';

/** A section heading, styled as `# name`. */
export function Heading({ level, children }: { level: 2 | 3; children: ReactNode }) {
  const Tag = `h${level}` as const;
  return <Tag className={styles.heading}>{children}</Tag>;
}
