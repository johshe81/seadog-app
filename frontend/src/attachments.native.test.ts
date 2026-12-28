import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { downloadFiles } from './attachments';

const { share, writeFile, removed } = vi.hoisted(() => ({ share: vi.fn(), writeFile: vi.fn(), removed: [] as unknown[] }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Filesystem: { writeFile, rmdir: async (options: unknown) => { removed.push(options); } } }));
vi.mock('@capacitor/share', () => ({ Share: { share } }));

beforeEach(() => {
  share.mockReset().mockResolvedValue({});
  writeFile.mockReset().mockImplementation(async ({ path }: { path: string }) => ({ uri: `file:///${path}` }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url, { status: url === '/bad' ? 500 : 200 })));
});
afterEach(() => vi.unstubAllGlobals());

const photos = (...urls: string[]) => urls.map(url => ({ url, name: 'photo.jpg' }));

it('clears earlier downloads, which are decrypted, when the app starts', () => {
  expect(removed).toEqual([{ path: 'downloads', directory: 'CACHE', recursive: true }]);
});

it('shares all files in one sheet, keeping files of the same name apart, also between downloads', async () => {
  await downloadFiles(photos('/a', '/b'));
  await downloadFiles(photos('/c'));

  expect(writeFile.mock.calls.map(([f]) => atob(f.data))).toEqual(['/a', '/b', '/c']);
  const paths: string[] = writeFile.mock.calls.map(([f]) => f.path);
  expect(new Set(paths).size).toBe(3);
  paths.forEach(p => expect(p).toMatch(/^downloads\/[^/]+\/photo\.jpg$/));
  const [a, b, c] = paths.map(p => `file:///${p}`);
  expect(share.mock.calls).toEqual([[{ files: [a, b] }], [{ files: [c] }]]);
});

it('shares the files that loaded, then reports the one that failed', async () => {
  await expect(downloadFiles(photos('/bad', '/b'))).rejects.toThrow('500');
  expect(writeFile.mock.calls.map(([f]) => atob(f.data))).toEqual(['/b']);
  expect(share.mock.calls).toEqual([[{ files: [`file:///${writeFile.mock.calls[0][0].path}`] }]]);
});

it('opens no sheet when every file failed', async () => {
  await expect(downloadFiles(photos('/bad'))).rejects.toThrow('500');
  expect(share).not.toHaveBeenCalled();
});

it('ignores a cancelled share but reports other share errors', async () => {
  share.mockRejectedValueOnce(new Error('Share canceled'));
  await downloadFiles(photos('/a'));
  share.mockRejectedValueOnce(new Error('Error sharing item'));
  await expect(downloadFiles(photos('/a'))).rejects.toThrow('Error sharing item');
});
