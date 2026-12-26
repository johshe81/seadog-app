import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Me } from './api';
import { fakeServer } from './fakeServer';
import { SearchPane } from './Search';

const ann = { id: 'ann', email: 'ann@sea.dog', name: 'Ann' };
const bob = { id: 'bob', email: 'bob@sea.dog', name: 'Bob' };
const me: Me = { id: 'me', email: 'me@sea.dog', role: 'user', pendingInvites: 0, friends: [ann, bob] };

afterEach(() => vi.unstubAllGlobals());

const names = () => screen.getAllByRole('listitem').map(li => li.querySelector('span')?.textContent);

it('lists friends from the most recent chat first', () => {
  fakeServer({});
  render(<SearchPane q="" me={me} pending={false} chatError="" recentIds={['me', 'bob']} onStartChat={vi.fn()} onFriendsChanged={vi.fn()} />);
  expect(names()).toEqual(['Bob', 'Ann']);
});

it('searches friends, then finds new people excluding me and existing friends', async () => {
  const onFriendsChanged = vi.fn();
  const calls = fakeServer({
    'GET /api/users/me/friends?q=sea': [ann],
    'GET /api/users?q=sea': [me, ann, { id: 'cid', email: 'cid@sea.dog' }],
    'POST /api/users/me/friends': undefined,
  });
  render(<SearchPane q=" sea " me={me} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={onFriendsChanged} />);

  expect(await screen.findByText('Ann')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Find new people matching “sea”/ }));

  expect(await screen.findByText('cid@sea.dog')).toBeTruthy();
  expect(screen.getAllByText(/ann@sea.dog|Ann/)).toHaveLength(1);
  expect(screen.queryByText('me@sea.dog')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(onFriendsChanged).toHaveBeenCalled());
  expect(calls.filter(c => c.method === 'POST')).toEqual([{ method: 'POST', path: '/api/users/me/friends', body: { friendId: 'cid' } }]);
});

it('goes straight to finding people when no friend matches', async () => {
  fakeServer({ 'GET /api/users/me/friends?q=zed': [], 'GET /api/users?q=zed': [] });
  render(<SearchPane q="zed" me={me} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={vi.fn()} />);
  expect(await screen.findByText('No people found.')).toBeTruthy();
});

it('lets admins block, unblock and delete people, friends included', async () => {
  const admin: Me = { ...me, role: 'admin' };
  let annBlocked = false;
  const onFriendsChanged = vi.fn();
  vi.stubGlobal('confirm', vi.fn(() => true));
  const calls = fakeServer({
    'GET /api/users/me/friends?q=sea': [],
    'GET /api/users?q=sea': () => [{ ...ann, blocked: annBlocked }, { id: 'cid', email: 'cid@sea.dog', blocked: true }],
    'POST /api/users/ann/block': () => { annBlocked = true; },
    'POST /api/users/cid/unblock': undefined,
    'DELETE /api/users/cid': undefined,
  });
  render(<SearchPane q="sea" me={admin} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={onFriendsChanged} />);

  expect(await screen.findByText('Ann (ann@sea.dog)')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Add' })).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Block' }));
  expect(await screen.findByText('Ann (ann@sea.dog) · blocked')).toBeTruthy();

  fireEvent.click(screen.getAllByRole('button', { name: 'Unblock' })[1]);
  await waitFor(() => expect(calls.some(c => c.path === '/api/users/cid/unblock')).toBe(true));

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Delete cid@sea.dog' }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Delete cid@sea.dog' }));
  await waitFor(() => expect(calls.some(c => c.method === 'DELETE' && c.path === '/api/users/cid')).toBe(true));
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('cid@sea.dog'));
  expect(onFriendsChanged).toHaveBeenCalled();
});

it('lets admins reset a password, showing the one-time link, and reset 2FA', async () => {
  vi.stubGlobal('confirm', vi.fn(() => true));
  vi.stubGlobal('prompt', vi.fn());
  const calls = fakeServer({
    'GET /api/users/me/friends?q=cid': [],
    'GET /api/users?q=cid': [{ id: 'cid', email: 'cid@sea.dog' }],
    'POST /api/users/cid/reset-password': { token: 'rtok' },
    'POST /api/users/cid/reset-2fa': undefined,
  });
  render(<SearchPane q="cid" me={{ ...me, role: 'admin' }} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Reset password for cid@sea.dog' }));
  await waitFor(() => expect(prompt).toHaveBeenCalledWith(expect.stringContaining('cid@sea.dog'), `${location.origin}/reset-password/rtok`));

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Reset 2FA for cid@sea.dog' }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Reset 2FA for cid@sea.dog' }));
  await waitFor(() => expect(calls.some(c => c.path === '/api/users/cid/reset-2fa')).toBe(true));
});

it('lets admins turn 2FA off for a user and back on', async () => {
  vi.stubGlobal('confirm', vi.fn(() => true));
  let off = false;
  const calls = fakeServer({
    'GET /api/users/me/friends?q=cid': [],
    'GET /api/users?q=cid': () => [{ id: 'cid', email: 'cid@sea.dog', twoFactorOff: off }],
    'POST /api/users/cid/two-factor': (body: { on: boolean }) => { off = !body.on; },
  });
  render(<SearchPane q="cid" me={{ ...me, role: 'admin' }} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Turn off 2FA for cid@sea.dog' }));
  expect(await screen.findByText('cid@sea.dog · 2FA off')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Reset 2FA for cid@sea.dog' })).toBeNull();
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Turn on 2FA for cid@sea.dog' }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Turn on 2FA for cid@sea.dog' }));

  await waitFor(() => expect(calls.filter(c => c.method === 'POST').map(c => c.body)).toEqual([{ on: false }, { on: true }]));
});

it('resets nothing without confirmation', async () => {
  vi.stubGlobal('confirm', vi.fn(() => false));
  const calls = fakeServer({ 'GET /api/users/me/friends?q=cid': [], 'GET /api/users?q=cid': [{ id: 'cid', email: 'cid@sea.dog' }] });
  render(<SearchPane q="cid" me={{ ...me, role: 'admin' }} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Reset password for cid@sea.dog' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset 2FA for cid@sea.dog' }));
  expect(calls.some(c => c.method === 'POST')).toBe(false);
});

it('does not delete without confirmation', async () => {
  vi.stubGlobal('confirm', vi.fn(() => false));
  const calls = fakeServer({ 'GET /api/users/me/friends?q=cid': [], 'GET /api/users?q=cid': [{ id: 'cid', email: 'cid@sea.dog', blocked: false }] });
  render(<SearchPane q="cid" me={{ ...me, role: 'admin' }} pending={false} chatError="" onStartChat={vi.fn()} onFriendsChanged={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Delete cid@sea.dog' }));
  expect(calls.some(c => c.method === 'DELETE')).toBe(false);
});
