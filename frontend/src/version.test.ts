import { afterEach, expect, it, vi } from 'vitest';
import breakingVersion from './breakingVersion.json';
import { fullVersion, requiresNewApp } from './version';

const load = async (build: string) => {
  vi.resetModules();
  vi.stubEnv('VITE_BUILD_NUMBER', build);
  const { isNewerThanThisBuild } = await import('./version');
  return (version: string) => isNewerThanThisBuild({ version });
};

afterEach(() => vi.unstubAllEnvs());

it('flags only a higher server build', async () => {
  const isNewer = await load('41');
  expect(isNewer('42')).toBe(true);
  expect(isNewer('41')).toBe(false);
  expect(isNewer('40')).toBe(false);
  expect(isNewer('dev+abc')).toBe(false);
});

it('never flags a local dev build', async () => {
  expect((await load(''))('999')).toBe(false);
});

it('requires a new app only when the server’s breaking version is higher than the app supports', () => {
  const { appSupports } = breakingVersion;
  expect(requiresNewApp({ version: '999', breaking: appSupports + 1 })).toBe(true);
  expect(requiresNewApp({ version: '999', breaking: appSupports })).toBe(false);
  expect(requiresNewApp({ version: '999', breaking: appSupports - 1 })).toBe(false);
  expect(requiresNewApp({ version: '999' })).toBe(false);
  expect(requiresNewApp(undefined)).toBe(false);
});

it('never lets the server require more than the apps built with it support', () => {
  expect(breakingVersion.serverRequires).toBeLessThanOrEqual(breakingVersion.appSupports);
});

it('shows the breaking version before the build number', () => {
  expect(fullVersion({ version: '813', breaking: 54 })).toBe('54.813');
  expect(fullVersion({ version: '813' })).toBe('813');
  expect(fullVersion(undefined)).toBeUndefined();
});
