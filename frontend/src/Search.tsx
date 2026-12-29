import { useEffect, useState, useTransition } from 'react';
import { api, appLink, displayName, message, type Me, type UserView } from './api';
import { FriendList } from './components/FriendList';
import { Page } from './components/Page';
import { SearchResults, type Person } from './components/SearchResults';

type SearchPaneProps = {
  q: string;
  me: Me;
  pending: boolean;
  chatError: string;
  /** Member ids of chats, latest message first. */
  recentIds?: string[];
  onStartChat: (friend: UserView) => void;
  onFriendsChanged: () => void;
};

function useSearch<T>(path: string, delay: number, refreshKey?: unknown) {
  const [results, setResults] = useState<{ path: string; users?: T[]; error: string }>();

  useEffect(() => {
    if (!path) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<T[]>(path).then(
        users => { if (!stale) setResults({ path, users, error: '' }); },
        e => { if (!stale) setResults({ path, error: message(e) }); },
      );
    }, delay);
    return () => { stale = true; clearTimeout(timer); };
  }, [path, delay, refreshKey]);

  return results?.path === path ? results : undefined;
}

export function SearchPane({ q, me, pending, chatError, recentIds = [], onStartChat, onFriendsChanged }: SearchPaneProps) {
  const [findTerm, setFindTerm] = useState('');
  const [addError, setAddError] = useState('');
  const [adding, startAdd] = useTransition();
  const [peopleVersion, setPeopleVersion] = useState(0);
  const admin = me.role === 'admin';
  const term = q.trim();
  const friendSearch = useSearch<UserView>(term ? `/api/users/me/friends?q=${encodeURIComponent(term)}` : '', 250, me.friends);
  const finding = !!term && (findTerm === term || friendSearch?.users?.length === 0);
  const peopleSearch = useSearch<Person>(finding ? `/api/users?q=${encodeURIComponent(term)}` : '', 0, peopleVersion);

  const run = (request: () => Promise<unknown>) => startAdd(async () => {
    setAddError('');
    try {
      await request();
      setPeopleVersion(v => v + 1);
      onFriendsChanged();
    } catch (err) {
      setAddError(message(err));
    }
  });
  const add = (friendId: string) => run(() => api(`/api/users/${me.id}/friends`, { friendId }));
  const block = (p: Person) => run(() => api(`/api/users/${p.id}/${p.blocked ? 'unblock' : 'block'}`, {}));
  const remove = (p: Person) => confirm(`Delete ${displayName(p)}? This can't be undone.`) && run(() => api(`/api/users/${p.id}`, {}, 'DELETE'));
  const resetPassword = (p: Person) => confirm(`Reset the password for ${displayName(p)}? You'll get a one-time link to send them.`) && run(async () => {
    const { token } = await api<{ token: string }>(`/api/users/${p.id}/reset-password`, {});
    prompt(`Send ${displayName(p)} this link to choose a new password. It works once, within 24 hours.`, appLink(`/reset-password/${token}`));
  });
  const resetTwoFactor = (p: Person) => confirm(`Reset two-factor authentication for ${displayName(p)}? They'll set it up again at their next login.`)
    && run(() => api(`/api/users/${p.id}/reset-2fa`, {}));
  const toggleTwoFactor = (p: Person) => confirm(p.twoFactorOff
    ? `Turn on two-factor authentication for ${displayName(p)}? They'll set it up at their next login.`
    : `Turn off two-factor authentication for ${displayName(p)}? They'll log in with only a password.`)
    && run(() => api(`/api/users/${p.id}/two-factor`, { on: !!p.twoFactorOff }));

  const isFriend = (id: string) => me.friends.some(f => f.id === id);
  const rank = (id: string) => { const i = recentIds.indexOf(id); return i < 0 ? recentIds.length : i; };
  const friends = (term ? friendSearch?.users : me.friends)?.slice().sort((a, b) => rank(a.id) - rank(b.id));
  // Admins also see friends here, so they can block or delete them.
  const people = peopleSearch?.users?.filter(u => u.id !== me.id && (admin || !isFriend(u.id))).map(u => ({ ...u, friend: isFriend(u.id) }));

  return (
    <Page scroll>
      <FriendList friends={friends} q={term} pending={pending} error={chatError || friendSearch?.error}
        onStartChat={onStartChat} onFindPeople={term && !finding ? () => setFindTerm(term) : undefined} />
      {finding && <SearchResults people={people} error={addError || peopleSearch?.error} adding={adding} onAdd={add}
        onBlock={admin ? block : undefined} onDelete={admin ? remove : undefined}
        onResetPassword={admin ? resetPassword : undefined} onResetTwoFactor={admin ? resetTwoFactor : undefined}
        onToggleTwoFactor={admin ? toggleTwoFactor : undefined} />}
    </Page>
  );
}
