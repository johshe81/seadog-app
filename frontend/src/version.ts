import { useEffect, useState } from 'react';
import { api } from './api';
import breakingVersion from './breakingVersion.json';

/** `version` is the build number; apps installed before `breaking` existed compare it as a plain number, so it must stay one. */
export type ServerVersion = { version: string; breaking?: number };

const buildNumber = Number(import.meta.env.VITE_BUILD_NUMBER || NaN);

export const isNewerThanThisBuild = (server?: ServerVersion) => Number(server?.version) > buildNumber;

/**
 * Installed apps stop working once the server requires more than they support. To release a breaking change (see breakingVersion.json):
 * add the new API next to the old one, raise `appSupports` and release the apps, and only when the stores have them remove the old API
 * and raise `serverRequires`. Login, `/api/users/me`, `/api/version` and `/api/app/android-apk` must keep working for old apps, which
 * need them to update.
 */
export const requiresNewApp = (server?: ServerVersion) => (server?.breaking ?? 0) > breakingVersion.appSupports;

export const fullVersion = (server?: ServerVersion) => server && (server.breaking === undefined ? server.version : `${server.breaking}.${server.version}`);

export function useServerVersion() {
  const [version, setVersion] = useState<ServerVersion>();
  useEffect(() => {
    const check = () => api<ServerVersion>('/api/version').then(setVersion, () => {});
    // Installed apps and PWAs resume from the background rather than reloading, so returning to them counts as opening.
    const onVisible = () => document.visibilityState === 'visible' && check();
    check();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  return version;
}
