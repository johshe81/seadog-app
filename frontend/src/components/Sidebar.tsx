import type { MouseEvent, ReactNode } from 'react';
import { Icon } from './Icon';
import { Note } from './Note';
import styles from './Sidebar.module.css';
import './tokens.css';

type SidebarProps = {
  menu: ReactNode;
  /** Shows the Calendar link above the menu; it follows `/calendar`. */
  onCalendarClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** Marks the Calendar link as the current page. */
  onCalendar?: boolean;
  /** Marks the Calendar link when above 0, as the user menu marks pending invites. */
  unansweredInvites?: number;
  error?: string;
  children: ReactNode;
};

export function Sidebar({ menu, onCalendarClick, onCalendar, unansweredInvites = 0, error, children }: SidebarProps) {
  const classes = [styles.link, onCalendar && styles.current, unansweredInvites > 0 && styles.unread].filter(Boolean).join(' ');
  return (
    <aside className={styles.sidebar}>
      <h1 className={styles.visuallyHidden}>SeaDog</h1>
      <div className={styles.body}>
        {children}
        {error && <Note tone="error">{error}</Note>}
      </div>
      {onCalendarClick && (
        <nav className={styles.nav} aria-label="Pages">
          <a className={classes} href="/calendar" onClick={onCalendarClick} aria-current={onCalendar ? 'page' : undefined}
            title={unansweredInvites > 0 ? 'Unanswered invites' : undefined}>
            <span className={styles.name}>
              {unansweredInvites > 0 && <span className={styles.marker}><Icon name="dot" /></span>}
              Calendar
              {unansweredInvites > 0 && <span className={styles.visuallyHidden}> ({unansweredInvites} unanswered)</span>}
            </span>
            <Icon name="calendar" />
          </a>
        </nav>
      )}
      <div className={styles.menu}>{menu}</div>
    </aside>
  );
}
