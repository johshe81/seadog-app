import { useId } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import styles from './UserMenu.module.css';
import './tokens.css';

type UserMenuProps = {
  username: string;
  userId: string;
  pending?: boolean;
  /** Admin only: marks Invites and the user name when above 0. */
  pendingInvites?: number;
  onSettings: () => void;
  /** Admin only; the item is hidden without it. */
  onInvites?: () => void;
  /** Admin only; the item is hidden without it. */
  onStatistics?: () => void;
  onLogout: () => void;
};

export function UserMenu({ username, userId, pending, pendingInvites = 0, onSettings, onInvites, onStatistics, onLogout }: UserMenuProps) {
  const id = useId();
  const closes = { popoverTarget: id, popoverTargetAction: 'hide' } as const;

  return (
    <nav className={styles.menu} aria-label="User menu">
      <Button variant="link" className={`${styles.item} ${styles.trigger}`} popoverTarget={id} title={userId} icon="hamburger" iconPosition="right">
        <span className={styles.name}>
          {pendingInvites > 0 && <span className={styles.marker}><Icon name="dot" /></span>}
          {username}
        </span>
      </Button>
      <div id={id} popover="auto" className={styles.popover}>
        {onInvites && (
          <Button variant="link" className={pendingInvites > 0 ? `${styles.item} ${styles.unread}` : styles.item} {...closes} onClick={onInvites}
            title={pendingInvites > 0 ? 'Pending invites' : undefined}>
            <span className={styles.name}>
              {pendingInvites > 0 && <span className={styles.marker}><Icon name="dot" /></span>}
              Invites
              {pendingInvites > 0 && <span className={styles.visuallyHidden}> ({pendingInvites} pending)</span>}
            </span>
          </Button>
        )}
        {onStatistics && <Button variant="link" className={styles.item} {...closes} onClick={onStatistics}>Statistics</Button>}
        <Button variant="link" className={styles.item} {...closes} onClick={onSettings}>Settings</Button>
        <Button variant="link" className={styles.item} {...closes} onClick={onLogout} disabled={pending}>Log out</Button>
      </div>
    </nav>
  );
}
