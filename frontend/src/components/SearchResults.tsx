import type { UserView } from '../api';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Heading } from './Heading';
import { List, ListActions } from './List';
import { Note } from './Note';

/** locked and 	woFactorOff are only reported to admins. */
export type Person = UserView & { blocked?: boolean; friend?: boolean; twoFactorOff?: boolean };

type SearchResultsProps = {
  people?: Person[];
  error?: string;
  adding?: boolean;
  onAdd: (id: string) => void;
  /** Admin only: toggles blocking; hidden without it. */
  onBlock?: (person: Person) => void;
  /** Admin only; hidden without it. */
  onDelete?: (person: Person) => void;
  /** Admin only: issues a one-time link to choose a new password; hidden without it. */
  onResetPassword?: (person: Person) => void;
  /** Admin only: makes the person set up two-factor authentication again at their next login; hidden without it. */
  onResetTwoFactor?: (person: Person) => void;
  /** Admin only: turns two-factor authentication off (password-only login) or back on; hidden without it. */
  onToggleTwoFactor?: (person: Person) => void;
};

export function SearchResults({ people, error, adding, onAdd, onBlock, onDelete, onResetPassword, onResetTwoFactor, onToggleTwoFactor }: SearchResultsProps) {
  return (
    <section>
      <Heading level={3}>{onBlock ? 'People' : 'New people'}</Heading>
      {error && <Note tone="error">{error}</Note>}
      {!people && !error && <Note>Searching…</Note>}
      {people?.length === 0 && <Note>No people found.</Note>}
      <List>
        {people?.map(u => (
          <li key={u.id}>
            <Avatar user={u} size="small">{u.name ? `${u.name} (${u.email})` : u.email}{u.blocked && ' · blocked'}{u.twoFactorOff && ' · 2FA off'}</Avatar>
            <ListActions>
              {!u.friend && <Button variant="small" onClick={() => onAdd(u.id)} disabled={adding}>Add</Button>}
              {onBlock && <Button variant="small" onClick={() => onBlock(u)} disabled={adding}>{u.blocked ? 'Unblock' : 'Block'}</Button>}
              {onResetPassword && <Button variant="small" onClick={() => onResetPassword(u)} disabled={adding} aria-label={`Reset password for ${u.email}`}>Reset password</Button>}
              {onToggleTwoFactor && <Button variant="small" onClick={() => onToggleTwoFactor(u)} disabled={adding} aria-label={`Turn ${u.twoFactorOff ? 'on' : 'off'} 2FA for ${u.email}`}>Turn {u.twoFactorOff ? 'on' : 'off'} 2FA</Button>}
              {onResetTwoFactor && !u.twoFactorOff && <Button variant="small" onClick={() => onResetTwoFactor(u)} disabled={adding} aria-label={`Reset 2FA for ${u.email}`}>Reset 2FA</Button>}
              {onDelete && <Button variant="icon" icon="trash" aria-label={`Delete ${u.email}`} title="Delete user" onClick={() => onDelete(u)} disabled={adding} />}
            </ListActions>
          </li>
        ))}
      </List>
    </section>
  );
}
