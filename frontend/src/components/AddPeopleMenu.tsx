import { useId, useRef, useState } from 'react';
import { displayName, matchesQuery, type UserView } from '../api';
import styles from './AddPeopleMenu.module.css';
import { Button } from './Button';
import { Input } from './Input';
import { List } from './List';
import { Note } from './Note';
import './tokens.css';

type AddPeopleMenuProps = {
  people: UserView[];
  pending?: boolean;
  onAdd: (person: UserView) => void;
};

export function AddPeopleMenu({ people, pending, onAdd }: AddPeopleMenuProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const matches = people.filter(p => matchesQuery(p, q));

  return (
    <div className={styles.menu}>
      <Button variant="icon" className={styles.trigger} icon="plus" aria-label="Add people" title="Add people" popoverTarget={id} />
      <div id={id} popover="auto" className={styles.popover} onToggle={e => e.newState === 'open' ? input.current?.focus() : setQ('')}>
        {people.length > 0 && <Note id={`${id}-hint`}>People you add won't see earlier messages.</Note>}
        {people.length === 0
          ? <Note>All your friends are in this chat.</Note>
          : <div className={styles.row} role="search">
              <Input ref={input} type="search" aria-label="Filter friends" placeholder="Filter friends…" value={q} onChange={e => setQ(e.target.value)} />
            </div>}
        {people.length > 0 && matches.length === 0 && <Note>No friends match.</Note>}
        <List className={styles.list}>
          {matches.map(p => (
            <li key={p.id}>
              <span>{displayName(p)}</span>
              <Button variant="small" aria-label={`Add ${displayName(p)}`} aria-describedby={`${id}-hint`} onClick={() => onAdd(p)} disabled={pending}>Add</Button>
            </li>
          ))}
        </List>
      </div>
    </div>
  );
}
