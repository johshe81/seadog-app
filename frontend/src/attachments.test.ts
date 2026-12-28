import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { downloadFiles, registerFile, useFileSrc, useFileSrcs } from './attachments';
import { encrypt } from './e2e';

const key = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
let blobs: Blob[];

beforeEach(() => {
  blobs = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return `blob:${blobs.length}`; });
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const serve = (body: BodyInit) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body)));

it('decrypts registered files into typed blob URLs', async () => {
  const k = await key();
  serve(await encrypt(k, new TextEncoder().encode('png bytes'), 'ctx'));
  registerFile('/api/chats/c/attachments/a', k, 'image/png', 'ctx');

  const { result } = renderHook(() => useFileSrc('/api/chats/c/attachments/a'));

  await waitFor(() => expect(result.current).toBe('blob:1'));
  expect(blobs[0].type).toBe('image/png');
  expect(await blobs[0].text()).toBe('png bytes');
});

it('loads several files at once, each once, in their places, and frees them when done', async () => {
  const k = await key();
  const bodies: Record<string, string> = { '/api/chats/c/attachments/p1': 'one', '/api/chats/c/attachments/p2': 'two' };
  const encrypted = Object.fromEntries(await Promise.all(Object.entries(bodies).map(async ([url, text]) => [url, await encrypt(k, new TextEncoder().encode(text), 'ctx')])));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(encrypted[url])));
  Object.keys(bodies).forEach(url => registerFile(url, k, 'image/jpeg', 'ctx'));

  const { result, rerender, unmount } = renderHook(() => useFileSrcs(['/api/chats/c/attachments/p1', '/plain.jpg', '/api/chats/c/attachments/p2']));
  expect(result.current).toEqual(['', '/plain.jpg', '']);
  await waitFor(() => expect(result.current.every(Boolean)).toBe(true));
  rerender();
  expect(fetch).toHaveBeenCalledTimes(2);
  const texts = await Promise.all(result.current.filter(u => u.startsWith('blob:')).map(u => blobs[Number(u.slice(5)) - 1].text()));
  expect(texts).toEqual(['one', 'two']);

  unmount();
  expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(c => c[0]).sort()).toEqual(['blob:1', 'blob:2']);
});

it('uses other URLs as they are', () => {
  serve('');
  expect(renderHook(() => useFileSrc('/photo.jpg')).result.current).toBe('/photo.jpg');
  expect(fetch).not.toHaveBeenCalled();
});

it('downloads the decrypted file under the given name', async () => {
  const k = await key();
  serve(await encrypt(k, new TextEncoder().encode('%PDF'), 'ctx'));
  registerFile('/api/chats/c/attachments/b', k, 'application/pdf', 'ctx');
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect([this.download, this.href]).toEqual(['plan.pdf', 'blob:1']);
  });

  await downloadFiles([{ url: '/api/chats/c/attachments/b', name: 'plan.pdf' }]);

  expect(click).toHaveBeenCalledOnce();
  expect(await blobs[0].text()).toBe('%PDF');
});

it('downloads the other files when one fails, then reports the failure', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url, { status: url === '/2' ? 500 : 200 })));
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });

  await expect(downloadFiles(['1', '2', '3'].map(n => ({ url: `/${n}`, name: `${n}.jpg` })))).rejects.toThrow('500');

  expect(saved).toEqual(['1.jpg', '3.jpg']);
});

it('fails on a wrong key or a file from elsewhere rather than showing garbage', async () => {
  serve(await encrypt(await key(), new TextEncoder().encode('secret'), 'ctx'));
  registerFile('/api/chats/c/attachments/x', await key(), 'text/plain', 'ctx');
  await expect(downloadFiles([{ url: '/api/chats/c/attachments/x', name: 'x.txt' }])).rejects.toThrow('This file can’t be opened.');

  const k = await key();
  serve(await encrypt(k, new TextEncoder().encode('secret'), 'other chat'));
  registerFile('/api/chats/c/attachments/y', k, 'text/plain', 'ctx');
  await expect(downloadFiles([{ url: '/api/chats/c/attachments/y', name: 'y.txt' }])).rejects.toThrow('This file can’t be opened.');
});
