import { Capacitor } from '@capacitor/core';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeServer } from './fakeServer';
import { pagePreview } from './linkMetadata';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([false, true])('uses only the server on web and native (native: %s), including for private URLs', async native => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(native);
  const calls = fakeServer({
    'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': { title: 'A page', image: 'data:image/png;base64,eA==' },
    'GET /api/link-preview?url=http%3A%2F%2F127.0.0.1%2Fadmin': undefined,
  });

  const page = await pagePreview('https://a.b/x');
  expect(page?.title).toBe('A page');
  expect([page?.image?.type, await page?.image?.text()]).toEqual(['image/png', 'x']);
  expect(await pagePreview('http://127.0.0.1/admin')).toBeNull();
  expect(calls.map(c => c.path)).toEqual([
    '/api/link-preview?url=https%3A%2F%2Fa.b%2Fx',
    '/api/link-preview?url=http%3A%2F%2F127.0.0.1%2Fadmin',
  ]);
});
