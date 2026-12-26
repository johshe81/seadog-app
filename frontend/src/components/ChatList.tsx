import type { MouseEvent } from 'react';
import type { UserView } from '../api';
import { dayLabel } from '../dayLabel';
import { Avatar } from './Avatar';
import { Button } from './Button';
import styles from './ChatList.module.css';
import { Heading } from './Heading';
import { Icon } from './Icon';
import { List } from './List';
import { Note } from './Note';
import { Skeleton } from './Skeleton';
import './tokens.css';

const skeletonRows = ['70%', '55%', '80%', '60%', '45%'];

/** `avatar` is one of the other people; group chats count the rest in `more`. */
export type ChatListItem = { id: string; href: string; name: string; title?: string; sentAt?: string; unread?: boolean; avatar?: UserView; more?: number };

type ChatListProps = {
  /** `undefined` while loading. */
  chats?: ChatListItem[];
  activeId?: string | null;
  onLinkClick: (e: MouseEvent<HTMLAnchorElement>) => void;
  onNewChat: () => void;
};

export function ChatList({ chats, activeId, onLinkClick, onNewChat }: ChatListProps) {
  return (
    <section>
      <div className={styles.header}>
        <Heading level={2}>Chats</Heading>
        <Button variant="icon" icon="plus" aria-label="New chat" onClick={onNewChat} />
      </div>
      {chats?.length === 0 && <Note>No chats yet.</Note>}
      <List aria-busy={!chats}>
        {!chats && skeletonRows.map((width, i) => <Skeleton key={i} as="li" width={width} />)}
        {chats?.map(c => (
          <li key={c.id}>
            <a href={c.href} onClick={onLinkClick} title={c.unread ? 'Unread messages' : undefined} aria-current={c.id === activeId ? 'page' : undefined}
              className={[styles.link, c.id === activeId && styles.active, c.unread && styles.unread].filter(Boolean).join(' ')}>
              {c.avatar && <Avatar user={c.avatar} more={c.more} />}
              <span className={styles.text}>
                <span className={styles.name}>{c.unread && <span className={styles.marker}><Icon name="dot" /></span>}{c.name}{c.unread && <span className={styles.visuallyHidden}> (unread)</span>}</span>
                {c.title && <span className={styles.title}>{c.title}</span>}
              </span>
              {c.sentAt && <time dateTime={c.sentAt}>{dayLabel(c.sentAt)}</time>}
            </a>
          </li>
        ))}
      </List>
    </section>
  );
}
