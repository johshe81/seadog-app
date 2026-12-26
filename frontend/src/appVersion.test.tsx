import { Capacitor } from '@capacitor/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Me } from './api';
import App from './App';
import breakingVersion from './breakingVersion.json';
import { fakeServer } from './fakeServer';

const install = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./appUpdate', async () => {
  const { Capacitor } = await import('@capacitor/core');
  return { canInstallUpdate: () => Capacitor.getPlatform() === 'android', installUpdate: install };
});
vi.mock('./e2e', async importOriginal => ({ ...await importOriginal<typeof import('./e2e')>(), loadDeviceKey: async () => undefined }));
vi.mock('./version', async importOriginal => ({
  ...await importOriginal<typeof import('./version')>(),
  isNewerThanThisBuild: (server?: { version: string }) => Number(server?.version) > 41,
}));

const me: Me = { id: 'me', email: 'me@sea.dog', role: 'user', pendingInvites: 0, friends: [], publicKey: 'pk', wrappedKey: 'wk' };
const nextBreaking = breakingVersion.appSupports + 1;

const open = async (platform: 'web' | 'android' | 'ios', breaking: number, user: Me | null = me) => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platform);
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(platform !== 'web');
  const calls = fakeServer({
    'GET /api/version': { version: '42', breaking },
    'GET /api/users/me': user ?? new Response(null, { status: 401 }),
  });
  render(<App />);
  await waitFor(() => expect(calls.length).toBe(2));
};

const blocked = () => screen.findByRole('heading', { name: 'Update required' });
const unlockScreen = () => screen.findByRole('heading', { name: 'Unlock your messages' });

beforeEach(() => {
  history.replaceState(null, '', '/');
  window.matchMedia = () => ({ matches: true }) as MediaQueryList;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  install.mockReset();
});

it('blocks an outdated Android app and installs the update', async () => {
  await open('android', nextBreaking);
  await blocked();
  expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  expect(screen.queryByLabelText('Password')).toBeNull();

  fireEvent.click(await screen.findByRole('button', { name: 'Update' }));

  await waitFor(() => expect(install).toHaveBeenCalled());
});

it('shows why a required update failed', async () => {
  install.mockRejectedValue(new Error('No Android build has been published yet.'));
  await open('android', nextBreaking);
  fireEvent.click(await screen.findByRole('button', { name: 'Update' }));

  expect(await screen.findByText('No Android build has been published yet.')).toBeTruthy();
});

it('lets a logged-out Android user log in, since only then can they download the update', async () => {
  await open('android', nextBreaking, null);

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Update required' })).toBeNull();
});

it.each([me, null])('blocks an outdated iPhone app, logged in or not', async user => {
  await open('ios', nextBreaking, user);
  await blocked();
  expect(screen.getByText(/App Store/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
});

it('leaves the iPhone app alone after a non-breaking update', async () => {
  await open('ios', breakingVersion.appSupports);
  await unlockScreen();
  expect(screen.queryByText(/new version/)).toBeNull();
});

it('offers Android a non-breaking update that can be dismissed', async () => {
  await open('android', breakingVersion.appSupports);
  await unlockScreen();
  expect(await screen.findByRole('button', { name: 'Update' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

  expect(screen.queryByText(/new version/)).toBeNull();
});

it('offers the web a refresh and never blocks it', async () => {
  await open('web', nextBreaking);
  await unlockScreen();
  expect(await screen.findByRole('button', { name: 'Refresh' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Update required' })).toBeNull();
});
