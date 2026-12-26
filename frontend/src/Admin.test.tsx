import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InvitesPane, StatisticsPane } from './Admin';
import { fakeServer } from './fakeServer';

afterEach(() => vi.unstubAllGlobals());

it('approves an invite, then shows its one-time link', async () => {
  let approved = false;
  const onChanged = vi.fn();
  const calls = fakeServer({
    'GET /api/invites': () => [{ id: 'tok', email: 'ann@sea.dog', requestedAt: '2026-11-14T10:00:00Z', approved }],
    'POST /api/invites/tok/approve': () => { approved = true; },
  });
  render(<InvitesPane onChanged={onChanged} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));

  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('ann@sea.dog').value).toBe(`${location.origin}/register/tok`));
  expect(onChanged).toHaveBeenCalled();
  expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(['GET /api/invites', 'POST /api/invites/tok/approve', 'GET /api/invites']);
  expect(calls[1].body).toEqual({ twoFactorOff: false });
});

it('approves an invite without 2FA and marks its link', async () => {
  let twoFactorOff: boolean | undefined;
  const calls = fakeServer({
    'GET /api/invites': () => [{ id: 'tok', email: 'ann@sea.dog', requestedAt: '2026-11-14T10:00:00Z', approved: twoFactorOff !== undefined, twoFactorOff }],
    'POST /api/invites/tok/approve': (body: { twoFactorOff: boolean }) => { twoFactorOff = body.twoFactorOff; },
  });
  render(<InvitesPane onChanged={vi.fn()} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Approve without 2FA' }));

  expect(await screen.findByLabelText('ann@sea.dog · without 2FA')).toBeTruthy();
  expect(calls[1].body).toEqual({ twoFactorOff: true });
});

it('denies an invite and shows errors', async () => {
  fakeServer({
    'GET /api/invites': [{ id: 'tok', email: 'ann@sea.dog', requestedAt: '2026-11-14T10:00:00Z', approved: false }],
    'POST /api/invites/tok/deny': new Response('{"detail":"Invite is not pending."}', { status: 409 }),
  });
  render(<InvitesPane onChanged={vi.fn()} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Deny' }));
  expect(await screen.findByText('Invite is not pending.')).toBeTruthy();
});

it('loads statistics', async () => {
  fakeServer({ 'GET /api/statistics': { registeredUsers: 3, messagesLastWeek: 987 } });
  render(<StatisticsPane onBack={vi.fn()} />);
  expect(await screen.findByText('987')).toBeTruthy();
});
