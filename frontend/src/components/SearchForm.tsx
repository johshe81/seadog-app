import { displayName, type UserView } from '../api';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Input } from './Input';
import { List } from './List';
import { Page } from './Page';
import { PaneHeader } from './PaneHeader';
import styles from './SearchForm.module.css';
import './tokens.css';

type SearchFormProps = {
  q: string;
  /** Shown above the search, whatever it is, so you can start chats with yourself. */
  me?: UserView;
  pending?: boolean;
  onStartChat?: (me: UserView) => void;
  onSearch: (q: string) => void;
  onBack: () => void;
};

export function SearchForm({ q, me, pending, onStartChat, onSearch, onBack }: SearchFormProps) {
  return (
    <Page>
      <PaneHeader title="Friends" onBack={onBack} />
      {me && onStartChat && (
        <List className={styles.yourself}>
          <li>
            <Avatar user={me} size="small">{displayName(me)} (you)</Avatar>
            <Button variant="small" onClick={() => onStartChat(me)} disabled={pending}>New chat</Button>
          </li>
        </List>
      )}
      <div className={styles.row} role="search">
        <Input type="search" aria-label="Search friends or find new people" placeholder="Search friends or find people by name or email…" value={q} onChange={e => onSearch(e.target.value)} />
      </div>
    </Page>
  );
}
