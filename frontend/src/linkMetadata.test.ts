import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeServer } from './fakeServer';
import { pagePreview } from './linkMetadata';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));

const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const image = (type: string, size = 3) => new Response(new Uint8Array(size), { headers: { 'content-type': type } });

afterEach(() => {
  native.value = false;
  vi.unstubAllGlobals();
});

describe('in a browser', () => {
  it('asks the server and turns its inlined image into a blob', async () => {
    fakeServer({
      'GET /api/link-preview?url=https%3A%2F%2Fa.b%2Fx': { title: 'A page', image: 'data:image/png;base64,eA==' },
      'GET /api/link-preview?url=https%3A%2F%2Fempty.b': undefined,
    });

    const page = await pagePreview('https://a.b/x');
    expect(page?.title).toBe('A page');
    expect([page?.image?.type, await page?.image?.text()]).toEqual(['image/png', 'x']);
    expect(await pagePreview('https://empty.b')).toBeNull();
  });
});

describe('in the app', () => {
  it('reads the page itself, preferring open graph tags and resolving the image against the page', async () => {
    native.value = true;
    const calls = fakeServer({
      'GET https://a.b/post/1': html(`<title>Ignored</title><meta property="og:image" content="/img/a.png"><meta property="og:title" content=" Fish &amp;\n chips ">`),
      'GET https://a.b/img/a.png': image('image/png'),
    });

    const page = await pagePreview('https://a.b/post/1');

    expect(page?.title).toBe('Fish & chips');
    expect(page?.image?.type).toBe('image/png');
    expect(calls.some(c => c.path.startsWith('/api/'))).toBe(false);
  });

  it('falls back to twitter tags, then the title tag, and shortens long titles', async () => {
    native.value = true;
    fakeServer({
      'GET https://a.b/t': html('<title>Page</title><meta name="twitter:title" content="Tweet">'),
      'GET https://a.b/long': html(`<title>${'x'.repeat(300)}</title>`),
    });

    expect(await pagePreview('https://a.b/t')).toEqual({ title: 'Tweet', image: null });
    expect((await pagePreview('https://a.b/long'))?.title).toHaveLength(201);
  });

  it.each([
    ['an SVG', '<meta property="og:image" content="https://a.b/i">', image('image/svg+xml')],
    ['a page posing as an image', '<meta property="og:image" content="https://a.b/i">', html('<p>')],
    ['an image too big to send', '<meta property="og:image" content="https://a.b/i">', image('image/png', 5 * 1024 * 1024 + 1)],
    ['an image on another scheme', '<meta property="og:image" content="file:///etc/passwd">', image('image/png')],
  ])('drops %s', async (_, meta, response) => {
    native.value = true;
    fakeServer({ 'GET https://a.b/': html(`<title>T</title>${meta}`), 'GET https://a.b/i': response });

    expect(await pagePreview('https://a.b/')).toEqual({ title: 'T', image: null });
  });

  it('gives null for pages that fail, aren’t HTML, or have nothing to show', async () => {
    native.value = true;
    fakeServer({ 'GET https://a.b/img': image('image/png'), 'GET https://a.b/bare': html('<p>no meta</p>') });

    expect(await pagePreview('https://a.b/missing')).toBeNull();
    expect(await pagePreview('https://a.b/img')).toBeNull();
    expect(await pagePreview('https://a.b/bare')).toBeNull();
  });
});
