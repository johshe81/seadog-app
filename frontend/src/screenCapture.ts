import { Capacitor, registerPlugin } from '@capacitor/core';

/** Native plugin in android/app/src/main/java/com/seadog/app/ScreenCapturePlugin.java. */
const ScreenCapture = registerPlugin<{ setAllowed(options: { allowed: boolean }): Promise<void> }>('ScreenCapture');

// ponytail: Android only; iOS has no API to block screenshots and browsers can't either.
export const canBlockScreenCapture = () => Capacitor.getPlatform() === 'android';

export function getScreenCaptureAllowed(): boolean {
  try {
    return localStorage.getItem('screenCapture') === 'allowed';
  } catch {
    return false;
  }
}

export function setScreenCaptureAllowed(allowed: boolean) {
  try {
    if (allowed) localStorage.setItem('screenCapture', 'allowed');
    else localStorage.removeItem('screenCapture');
  } catch { /* storage blocked: the choice lasts for this app launch */ }
  if (canBlockScreenCapture()) void ScreenCapture.setAllowed({ allowed });
}
