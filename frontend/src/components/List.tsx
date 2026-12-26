import type { ComponentProps } from 'react';
import styles from './List.module.css';
import './tokens.css';

/** A `<ul>` whose `<li>` children are rows: content left, actions right. */
export function List({ className, ...props }: ComponentProps<'ul'>) {
  return <ul {...props} className={className ? `${styles.list} ${className}` : styles.list} />;
}

/** Groups several action buttons at the end of a row. */
export function ListActions(props: ComponentProps<'span'>) {
  return <span {...props} className={styles.actions} />;
}
