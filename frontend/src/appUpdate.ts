import { Capacitor, registerPlugin } from '@capacitor/core';
import { api } from './api';

/** Native plugin in android/app/src/main/java/com/seadog/app/ApkInstallerPlugin.java. */
const ApkInstaller = registerPlugin<{ install(options: { url: string }): Promise<void> }>('ApkInstaller');

export const canInstallUpdate = () => Capacitor.getPlatform() === 'android';

/** Downloads the latest APK and opens Android's install screen; resolves once that screen is shown. */
export async function installUpdate() {
  const { url } = await api<{ url: string }>('/api/app/android-apk');
  await ApkInstaller.install({ url });
}
