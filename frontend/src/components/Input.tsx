import type { ComponentProps } from 'react';
import styles from './Input.module.css';
import './tokens.css';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input {...props} className={className ? `${styles.input} ${className}` : styles.input} />;
}
