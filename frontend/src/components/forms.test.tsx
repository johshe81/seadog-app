import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthForm } from './AuthForm';
import { ChatList } from './ChatList';
import { FriendList } from './FriendList';
import { InvitesPage } from './InvitesPage';
import { NameForm } from './NameForm';
import { NotificationSettings } from './NotificationSettings';
import { PasswordForm } from './PasswordForm';
import { RecoveryCodeForm } from './RecoveryCodeForm';
import { SearchResults } from './SearchResults';
import { StatisticsPage } from './StatisticsPage';
import { ThemeSettings } from './ThemeSettings';
import { UpdateBanner } from './UpdateBanner';
import { UserMenu } from './UserMenu';

describe('AuthForm', () => {
  it('asks for a name and a long password only when registering', () => {
    const { rerender } = render(<AuthForm mode="login" action={vi.fn()} onToggleMode={vi.fn()} />);
    expect(screen.queryByLabelText('Name')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Password').minLength).toBe(-1);

    rerender(<AuthForm mode="register" action={vi.fn()} onToggleMode={vi.fn()} />);
    expect(screen.getByLabelText('Name')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Password').minLength).toBe(8);
  });

  it('asks only for an email when requesting an invite', () => {
    render(<AuthForm mode="invite" notice="Thanks!" action={vi.fn()} onToggleMode={vi.fn()} />);
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.getByRole('button', { name: 'Request invite' })).toBeTruthy();
    expect(screen.getByText('Thanks!')).toBeTruthy();
  });

  it('asks only for a 6-digit code after the password, with the key when setting up', () => {
    const { rerender } = render(<AuthForm mode="code" action={vi.fn()} onToggleMode={vi.fn()} />);
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.queryByLabelText('Key')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Code').pattern).toBe('[0-9]{6}');

    rerender(<AuthForm mode="setup" totp={{ secret: 'ABC', uri: 'otpauth://x' }} action={vi.fn()} onToggleMode={vi.fn()} />);
    expect(screen.getByLabelText<HTMLInputElement>('Key').value).toBe('ABC');
    expect(screen.getByRole<HTMLImageElement>('img', { name: 'QR code for your authenticator app' }).src).toMatch(/^data:image\/svg\+xml,%3Csvg/);
    expect(screen.getByLabelText('Code')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to log in' })).toBeTruthy();
  });

  it('asks for the email and a long new password on a reset link, and offers the recovery code instead', () => {
    const onRecover = vi.fn();
    render(<AuthForm mode="reset" action={vi.fn()} onToggleMode={vi.fn()} onRecover={onRecover} />);
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.queryByLabelText('Remember me')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('New password').minLength).toBe(8);
    expect(screen.getByText(/can’t open your old messages/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use my recovery code' }));
    expect(onRecover).toHaveBeenCalled();
  });

  it('asks for the email, recovery code and a long new password to recover', () => {
    render(<AuthForm mode="recover" action={vi.fn()} onToggleMode={vi.fn()} />);
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Recovery code')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('New password').minLength).toBe(8);
    expect(screen.queryByLabelText('Code')).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to log in' })).toBeTruthy();
  });

  it('asks only for the password to unlock, and offers to log out', () => {
    const onToggleMode = vi.fn();
    render(<AuthForm mode="unlock" action={vi.fn()} onToggleMode={onToggleMode} />);
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Password').autocomplete).toBe('current-password');
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(onToggleMode).toHaveBeenCalled();
  });

  it('shows a new recovery code with no way around it', () => {
    render(<AuthForm mode="recoveryCode" recoveryCode="ABCD-EFGH" action={vi.fn()} />);
    expect(screen.getByLabelText<HTMLInputElement>('Recovery code').value).toBe('ABCD-EFGH');
    expect(screen.getByLabelText<HTMLInputElement>('Recovery code').readOnly).toBe(true);
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['I’ve saved it']);
  });

  it('offers the recovery code when the password is forgotten', () => {
    render(<AuthForm mode="login" action={vi.fn()} onToggleMode={vi.fn()} onRecover={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Forgot your password?' })).toBeTruthy();
  });

  it('toggles the mode and shows errors', () => {
    const onToggleMode = vi.fn();
    render(<AuthForm mode="login" error="Invalid email or password." action={vi.fn()} onToggleMode={onToggleMode} />);
    fireEvent.click(screen.getByRole('button', { name: 'No account? Request an invite' }));
    expect(onToggleMode).toHaveBeenCalled();
    expect(screen.getByText('Invalid email or password.')).toBeTruthy();
  });
});

describe('RecoveryCodeForm', () => {
  it('sends the password, clears it, and shows the new code once given', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<RecoveryCodeForm onChange={onChange} />);
    expect(screen.queryByLabelText('New recovery code')).toBeNull();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get a new recovery code' }));

    expect(onChange).toHaveBeenCalledWith('correct horse');
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe(''));

    rerender(<RecoveryCodeForm code="ABCD-EFGH" onChange={onChange} />);
    expect(screen.getByLabelText<HTMLInputElement>('New recovery code').value).toBe('ABCD-EFGH');
    expect(screen.getByLabelText<HTMLInputElement>('New recovery code').readOnly).toBe(true);
  });

  it('shows errors and disables the button while working', () => {
    render(<RecoveryCodeForm pending error="Current password is wrong." onChange={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toBe('Current password is wrong.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Get a new recovery code' }).disabled).toBe(true);
  });
});

describe('PasswordForm', () => {
  it('sends the current and new password, then clears both', async () => {
    const onSave = vi.fn();
    render(<PasswordForm error="Current password is wrong." onSave={onSave} />);
    expect(screen.getByLabelText<HTMLInputElement>('New password').minLength).toBe(8);
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old password' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(onSave).toHaveBeenCalledWith('old password', 'new password');
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Current password').value).toBe(''));
    expect(screen.getByText('Current password is wrong.')).toBeTruthy();
  });
});

describe('success notes', () => {
  it('announce themselves as status messages', () => {
    render(<PasswordForm notice="Password changed." onSave={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toBe('Password changed.');
  });
});

describe('NameForm', () => {
  it('saves the typed name', () => {
    const onSave = vi.fn();
    render(<NameForm name="Ann" onSave={onSave} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Your name' }), { target: { value: 'Mary' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith('Mary');
  });
});

describe('ThemeSettings', () => {
  it('checks the current theme and reports changes', () => {
    const onChange = vi.fn();
    render(<ThemeSettings theme="dark" onChange={onChange} />);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Dark' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(onChange).toHaveBeenCalledWith('system');
  });
});

describe('NotificationSettings', () => {
  it('offers enabling only when not yet asked', () => {
    const onEnable = vi.fn();
    const { rerender } = render(<NotificationSettings permission="default" onEnable={onEnable} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enable notifications' }));
    expect(onEnable).toHaveBeenCalled();

    for (const [permission, text] of [['granted', /notified/], ['denied', /blocked/], ['unsupported', /Add to Home Screen/]] as const) {
      rerender(<NotificationSettings permission={permission} onEnable={onEnable} />);
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
});

describe('UpdateBanner', () => {
  it('refreshes on the web and only informs in the native app', () => {
    const onRefresh = vi.fn(), onClose = vi.fn();
    const { rerender } = render(<UpdateBanner onRefresh={onRefresh} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onRefresh).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();

    rerender(<UpdateBanner onClose={onClose} />);
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
    expect(screen.getByText(/Update the app/)).toBeTruthy();
  });
});

describe('ChatList', () => {
  it('marks unread and active chats', () => {
    render(<ChatList activeId="2" onLinkClick={vi.fn()} onNewChat={vi.fn()} chats={[
      { id: '1', href: '/chat/1', name: 'Ann', unread: true },
      { id: '2', href: '/chat/2', name: 'Mary', title: 'Trip' },
    ]} />);
    expect(screen.getByRole('link', { name: /Ann/ }).textContent).toBe('Ann (unread)');
    expect(screen.getByRole('link', { name: /Mary/ }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('Trip')).toBeTruthy();
  });

  it('shows one avatar per chat with a count of the other people in a group', () => {
    render(<ChatList onLinkClick={vi.fn()} onNewChat={vi.fn()} chats={[
      { id: '1', href: '/chat/1', name: 'Ann', avatar: { id: 'a', email: 'ann@sea.dog', name: 'Ann' } },
      { id: '2', href: '/chat/2', name: 'Bob, Cy, Di', avatar: { id: 'b', email: 'bob@sea.dog', name: 'Bob' }, more: 2 },
    ]} />);
    const [ann, group] = screen.getAllByTestId('avatar');
    expect([ann.dataset.initial, ann.dataset.more]).toEqual(['A', undefined]);
    expect([group.dataset.initial, group.dataset.more]).toEqual(['B', '+2']);
    expect(screen.getByRole('link', { name: /Bob/ }).textContent).toBe('Bob, Cy, Di');
  });

  it('says when there are no chats', () => {
    render(<ChatList chats={[]} onLinkClick={vi.fn()} onNewChat={vi.fn()} />);
    expect(screen.getByText('No chats yet.')).toBeTruthy();
  });
});

describe('FriendList', () => {
  const ann = { id: '1', email: 'ann@sea.dog', name: 'Ann' };

  it('starts chats and offers finding new people for a search', () => {
    const onStartChat = vi.fn(), onFindPeople = vi.fn();
    render(<FriendList friends={[ann]} q="an" onStartChat={onStartChat} onFindPeople={onFindPeople} />);
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    fireEvent.click(screen.getByRole('button', { name: /Find new people matching “an”/ }));
    expect(onStartChat).toHaveBeenCalledWith(ann);
    expect(onFindPeople).toHaveBeenCalled();
  });

  it('shows each friend with an avatar, a photo only I see included, but no photo controls', () => {
    render(<FriendList friends={[ann, { id: '2', email: 'bo@sea.dog', avatarId: 'p' }, { id: '3', email: 'cy@sea.dog', avatarId: 'p', customAvatarId: 'c' }]} onStartChat={vi.fn()} />);
    const [a, b, c] = screen.getAllByTestId('avatar');
    expect(a.dataset.initial).toBe('A');
    expect(b.querySelector('img')?.getAttribute('src')).toBe('/api/users/2/avatars/p');
    expect(c.querySelector('img')?.getAttribute('src')).toBe('/api/users/me/friends/3/avatars/c');
    expect(screen.getByText('cy@sea.dog').textContent).toBe('cy@sea.dog');
    expect(screen.queryByRole('button', { name: /photo/i })).toBeNull();
    expect(screen.queryByLabelText(/photo/i)).toBeNull();
  });

  it('distinguishes no friends from no matches', () => {
    const { rerender } = render(<FriendList friends={[]} onStartChat={vi.fn()} />);
    expect(screen.getByText(/No friends yet/)).toBeTruthy();
    rerender(<FriendList friends={[]} q="x" onStartChat={vi.fn()} />);
    expect(screen.getByText('No friends match.')).toBeTruthy();
  });
});

describe('SearchResults', () => {
  it('shows name and email and adds by id', () => {
    const onAdd = vi.fn();
    render(<SearchResults people={[{ id: '7', email: 'ann@sea.dog', name: 'Ann' }]} onAdd={onAdd} />);
    expect(screen.getByText('Ann (ann@sea.dog)')).toBeTruthy();
    expect(screen.getByTestId('avatar').dataset.initial).toBe('A');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith('7');
  });
});

describe('SearchResults for admins', () => {
  it('blocks, unblocks and deletes, and offers Add only to non-friends', () => {
    const onBlock = vi.fn(), onDelete = vi.fn();
    const ann = { id: '7', email: 'ann@sea.dog', blocked: true }, bob = { id: '8', email: 'bob@sea.dog', friend: true };
    render(<SearchResults people={[ann, bob]} onAdd={vi.fn()} onBlock={onBlock} onDelete={onDelete} />);
    expect(screen.getByText('ann@sea.dog · blocked')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete bob@sea.dog' }));
    expect(onBlock.mock.calls).toEqual([[ann], [bob]]);
    expect(onDelete).toHaveBeenCalledWith(bob);
  });

  it('shows no admin actions to other users', () => {
    render(<SearchResults people={[{ id: '7', email: 'ann@sea.dog' }]} onAdd={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Block' })).toBeNull();
  });
});

describe('UserMenu', () => {
  it('shows admin items only when given, with the pending invite count', () => {
    const onInvites = vi.fn();
    const { rerender } = render(<UserMenu username="Ann" userId="1" onSettings={vi.fn()} onLogout={vi.fn()} />);
    expect(screen.queryByText(/Invites/)).toBeNull();

    rerender(<UserMenu username="Ann" userId="1" pendingInvites={0} onInvites={vi.fn()} onSettings={vi.fn()} onLogout={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Invites', hidden: true }).querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ann' }).querySelectorAll('svg')).toHaveLength(1);
    expect(screen.queryByText('Statistics')).toBeNull();

    rerender(<UserMenu username="Ann" userId="1" pendingInvites={3} onInvites={onInvites} onStatistics={vi.fn()} onSettings={vi.fn()} onLogout={vi.fn()} />);
    const invites = screen.getByRole('button', { name: /^Invites ?\(3 pending\)$/, hidden: true });
    expect(invites.querySelector('svg')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ann' }).querySelectorAll('svg')).toHaveLength(2);
    fireEvent.click(invites);
    expect(onInvites).toHaveBeenCalled();
    expect(screen.getByText('Statistics')).toBeTruthy();
  });
});

describe('InvitesPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 20, 12, 0));
  });
  afterEach(() => vi.useRealTimers());

  const invites = [
    { id: 'p', email: 'pending@sea.dog', requestedAt: '2026-01-14T10:00:00Z', approved: false },
    { id: 'a', email: 'approved@sea.dog', requestedAt: '2026-11-13T10:00:00Z', approved: true },
  ];

  it('approves or denies pending invites and shows links for approved ones', () => {
    const onApprove = vi.fn(), onDeny = vi.fn();
    render(<InvitesPage invites={invites} linkFor={id => `https://x/register/${id}`} onApprove={onApprove} onDeny={onDeny} onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(onApprove).toHaveBeenCalledWith('p', false);
    expect(onDeny).toHaveBeenCalledWith('p');
    expect(screen.getByLabelText<HTMLInputElement>('approved@sea.dog').value).toBe('https://x/register/a');
    expect(screen.getByText('Wed 14 Jan')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Approve|Deny/ })).toHaveLength(3);
  });

  it('says when nothing is pending', () => {
    render(<InvitesPage invites={[]} linkFor={id => id} onApprove={vi.fn()} onDeny={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText('No pending invite requests.')).toBeTruthy();
    expect(screen.queryByText('Approved')).toBeNull();
  });
});

describe('StatisticsPage', () => {
  it('shows the counts', () => {
    render(<StatisticsPage stats={{ registeredUsers: 12, messagesLastWeek: 345 }} onBack={vi.fn()} />);
    expect(screen.getByText('Registered users').nextSibling?.textContent).toBe('12');
    expect(screen.getByText('Messages sent, last 7 days').nextSibling?.textContent).toBe('345');
  });
});
