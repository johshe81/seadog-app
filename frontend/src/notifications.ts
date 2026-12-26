import { Capacitor } from '@capacitor/core';
import { PushNotifications, type PermissionStatus as NativePermissionStatus } from '@capacitor/push-notifications';
import { api } from './api';

export type PushPermission = NotificationPermission | 'unsupported';

const native = Capacitor.isNativePlatform();

const fromNative = ({ receive }: NativePermissionStatus): PushPermission =>
  receive === 'granted' || receive === 'denied' ? receive : 'default';

// Native permission can only be read asynchronously; onPermissionChange reports the real value right after mount.
export const pushPermission = (): PushPermission =>
  native ? 'default'
    : 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? Notification.permission : 'unsupported';

export const requestPushPermission = async (): Promise<PushPermission> =>
  native ? fromNative(await PushNotifications.requestPermissions()) : Notification.requestPermission();

export function onPermissionChange(callback: (permission: PushPermission) => void) {
  if (native) {
    // Android has no permission-change event; the user can only change it in system settings, so re-check on return.
    const check = () => PushNotifications.checkPermissions().then(s => callback(fromNative(s)), () => {});
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }
  let status: PermissionStatus | undefined;
  let stopped = false;
  const changed = () => callback(pushPermission());
  navigator.permissions?.query({ name: 'notifications' }).then(s => {
    if (stopped) return;
    status = s;
    s.addEventListener('change', changed);
  }, () => {});
  return () => {
    stopped = true;
    status?.removeEventListener('change', changed);
  };
}

async function fcmToken() {
  let resolve!: (token: string) => void;
  let reject!: (error: Error) => void;
  const token = new Promise<string>((res, rej) => { resolve = res; reject = rej; });
  const handles = await Promise.all([
    PushNotifications.addListener('registration', t => resolve(t.value)),
    PushNotifications.addListener('registrationError', e => reject(new Error(e.error))),
  ]);
  try {
    await PushNotifications.register();
    return await token;
  } finally {
    handles.forEach(h => h.remove());
  }
}

export async function syncPush() {
  if (native) {
    // Android fixes a channel's sound once created; to change the sound, use a new id here and in PushRequested.cs.
    await PushNotifications.createChannel({ id: 'messages', name: 'Messages', sound: 'notification.wav', importance: 4 });
    await api('/api/push/fcm-tokens', { token: await fcmToken() });
    return;
  }
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: (await api<{ publicKey: string }>('/api/push/key')).publicKey,
  });
  const { endpoint, keys } = sub.toJSON();
  await api('/api/push/subscriptions', { endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
}

export async function stopPush() {
  // Unregistering deletes the FCM token, so the server drops the device on its next send.
  if (native) return PushNotifications.unregister();
  const reg = await navigator.serviceWorker?.getRegistration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}

export function onPushNavigate(navigate: (url: string) => void) {
  if (native) {
    const handle = PushNotifications.addListener('pushNotificationActionPerformed', a => {
      const url: unknown = a.notification.data?.url;
      if (typeof url === 'string') navigate(url);
    });
    return () => { handle.then(h => h.remove()); };
  }
  const listener = (e: MessageEvent<{ navigate?: string }>) => { if (e.data?.navigate) navigate(e.data.navigate); };
  navigator.serviceWorker?.addEventListener('message', listener);
  return () => navigator.serviceWorker?.removeEventListener('message', listener);
}
