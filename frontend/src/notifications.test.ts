import { afterEach, expect, it, vi } from 'vitest';
import { fakeServer } from './fakeServer';
import { syncPush } from './notifications';

const push = vi.hoisted(() => {
  const listeners: Record<string, (e: unknown) => void> = {};
  return {
    listeners,
    createChannel: vi.fn(async () => {}),
    addListener: vi.fn(async (event: string, fn: (e: unknown) => void) => { listeners[event] = fn; return { remove: () => {} }; }),
    register: vi.fn(async () => listeners.registration({ value: 'fcm-token' })),
  };
});
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }));

afterEach(() => vi.unstubAllGlobals());

it('creates the sound channel before registering the device token', async () => {
  const calls = fakeServer({ 'POST /api/push/fcm-tokens': undefined });

  await syncPush();

  expect(push.createChannel).toHaveBeenCalledWith({ id: 'messages', name: 'Messages', sound: 'notification.wav', importance: 4 });
  expect(push.createChannel.mock.invocationCallOrder[0]).toBeLessThan(push.register.mock.invocationCallOrder[0]);
  expect(calls).toEqual([{ method: 'POST', path: '/api/push/fcm-tokens', body: { token: 'fcm-token' } }]);
});
