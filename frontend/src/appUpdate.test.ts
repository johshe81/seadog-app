import { afterEach, expect, it, vi } from 'vitest';
import { installUpdate } from './appUpdate';
import { fakeServer } from './fakeServer';

const install = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' }, registerPlugin: () => ({ install }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  install.mockClear();
});

it('installs the APK from the link the server signs', async () => {
  fakeServer({ 'GET /api/app/android-apk': { url: 'https://github.example/seadog.apk' } });

  await installUpdate();

  expect(install).toHaveBeenCalledWith({ url: 'https://github.example/seadog.apk' });
});

it('reports a missing build without installing', async () => {
  fakeServer({ 'GET /api/app/android-apk': new Response(JSON.stringify({ detail: 'No Android build has been published yet.' }), { status: 404 }) });

  await expect(installUpdate()).rejects.toThrow('No Android build has been published yet.');
  expect(install).not.toHaveBeenCalled();
});
