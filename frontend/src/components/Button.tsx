import type { ComponentProps } from 'react';
import styles from './Button.module.css';
import { Icon, type IconName } from './Icon';
import './tokens.css';

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'small' | 'link' | 'icon';
  text?: string;
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  /** Highlights the button, e.g. a play button while its audio plays. */
  active?: boolean;
};

export function Button({ variant = 'primary', text, icon, iconPosition = 'left', loading, active, children, className, ...props }: ButtonProps) {
  const name = loading ? 'loader' : icon;
  const svg = name && <Icon name={name} />;
  const classes = [styles.button, variant !== 'primary' && styles[variant], active && styles.active, className].filter(Boolean).join(' ');

  return (
    <button {...props} disabled={loading || props.disabled} aria-busy={loading} className={classes}>
      {iconPosition === 'left' && svg}
      {text ?? children}
      {iconPosition === 'right' && svg}
    </button>
  );
}
