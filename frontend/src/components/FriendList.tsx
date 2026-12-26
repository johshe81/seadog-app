import type { UserView } from '../api';
import { Avatar } from './Avatar';
import { Button } from './Button';
import styles from './FriendList.module.css';
import { Heading } from './Heading';
import { List, ListActions } from './List';
import { Note } from './Note';
import './tokens.css';

type FriendListProps = {
  /** Already filtered by `q`; `undefined` while searching. */
  friends?: UserView[];
  q?: string;
  pending?: boolean;
  error?: string;
  onStartChat: (friend: UserView) => void;
  onFindPeople?: () => void;
};

export function FriendList({ friends, q = '', pending, error, onStartChat, onFindPeople }: FriendListProps) {
  return (
    <section>
      <Heading level={3}>Friends</Heading>
      {error && <Note tone="error">{error}</Note>}
      {!friends && !error && <Note>Searching…</Note>}
      {friends?.length === 0 && <Note>{q ? 'No friends match.' : 'No friends yet. Search above to find people.'}</Note>}
      <List>
        {friends?.map(f => (
          <li key={f.id}>
            <Avatar user={f} size="small">{f.name || f.email}</Avatar>
            <ListActions>
              <Button variant="small" onClick={() => onStartChat(f)} disabled={pending}>New chat</Button>
            </ListActions>
          </li>
        ))}
      </List>
      {onFindPeople && <Button variant="link" icon="plus" className={styles.findPeople} onClick={onFindPeople}>Find new people matching “{q}”</Button>}
    </section>
  );
}
