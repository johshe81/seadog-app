import type { CSSProperties, ReactNode } from 'react';
import { avatarUrl, displayName, type UserView } from '../api';
import { avatarColor } from '../avatarColor';
import styles from './Avatar.module.css';
import './tokens.css';

type AvatarProps = {
  user: UserView;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
  /** Shown as a "+N" badge, e.g. the other people in a group chat. */
  more?: number;
  /** A label beside the avatar, usually the person's name. */
  children?: ReactNode;
  /** Makes it a button, e.g. one that shows the person's info card. */
  onOpen?: () => void;
};

/** The user's photo, or the first letter of their name on a color of their own. Decorative: the name is always shown or read nearby. */
export function Avatar({ user, size = 'medium', more = 0, children, onOpen }: AvatarProps) {
  const src = avatarUrl(user);
  const avatar = (
    // The letter and badge are CSS content, so they don't leak into the surrounding name's text.
    <span className={`${styles.avatar} ${styles[size]}`} aria-hidden="true" data-testid="avatar"
      data-initial={Array.from(displayName(user))[0]?.toUpperCase()} data-more={more > 0 ? `+${more}` : undefined}
      style={{ '--avatar-bg': avatarColor(user.id) } as CSSProperties}>
      {src && <img src={src} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true; }} />}
    </span>
  );
  if (onOpen) return <button type="button" className={styles.button} aria-label={`Show ${displayName(user)}'s info`} onClick={onOpen}>{avatar}</button>;
  return children === undefined ? avatar : <span className={styles.labelled}>{avatar}<span className={styles.label}>{children}</span></span>;
}
