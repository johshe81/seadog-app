import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, avatarUrl, LOST_RACE, displayName, fetchLinkMetadata, isKlipyMedia, matchesQuery, message } from './api';
import { fakeServer } from './fakeServer';

const ann = { id: '1', email: 'ann@sea.dog', name: 'Ann Bonny' };

describe('displayName', () => {
  it('prefers the name and falls back to the email', () => {
    expect(displayName(ann)).toBe('Ann Bonny');
    expect(displayName({ ...ann, name: null })).toBe('ann@sea.dog');
    expect(displayName({ ...ann, name: '' })).toBe('ann@sea.dog');
  });
});

describe('avatarUrl', () => {
  it("prefers the photo I gave a friend over their own", () => {
    expect(avatarUrl(ann)).toBeUndefined();
    expect(avatarUrl({ ...ann, avatarId: 'a1' })).toBe('/api/users/1/avatars/a1');
    expect(avatarUrl({ ...ann, avatarId: 'a1', customAvatarId: 'c1' })).toBe('/api/users/me/friends/1/avatars/c1');
  });
});

describe('matchesQuery', () => {
  it('matches name or email, trimmed and case-insensitive', () => {
    expect(matchesQuery(ann, '  BONNY ')).toBe(true);
    expect(matchesQuery(ann, 'sea.dog')).toBe(true);
    expect(matchesQuery(ann, 'mary')).toBe(false);
    expect(matchesQuery({ ...ann, name: null }, 'ann@')).toBe(true);
  });
});

describe('message', () => {
  it('reads errors and stringifies anything else', () => {
    expect(message(new Error('boom'))).toBe('boom');
    expect(message('plain')).toBe('plain');
  });
});

describe('api', () => {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
  afterEach(() => fetchMock.mockReset());

  it('GETs without a body and parses JSON', async () => {
    fetchMock.mockResolvedValue(new Response('{"a":1}'));
    await expect(api('/api/x')).resolves.toEqual({ a: 1 });
    expect(fetchMock).toHaveBeenCalledWith('/api/x', undefined);
  });

  it('sends JSON bodies with the given method', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api('/api/x', { text: 'hi' }, 'PUT')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"text":"hi"}' });
  });

  it('sends FormData as-is so the browser sets the multipart boundary', async () => {
    fetchMock.mockResolvedValue(new Response(''));
    const form = new FormData();
    await api('/api/x', form);
    expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'POST', body: form });
  });

  it('throws the problem detail, then title, then status', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"title":"Bad","detail":"Message is empty."}', { status: 400 }));
    await expect(api('/api/x')).rejects.toThrow('Message is empty.');
    fetchMock.mockResolvedValueOnce(new Response('{"title":"Bad"}', { status: 400 }));
    await expect(api('/api/x')).rejects.toThrow('Bad');
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 502 }));
    await expect(api('/api/x')).rejects.toThrow('Request failed (502)');
  });

  const lostRace = () => new Response(`{"type":"${LOST_RACE}","detail":"Someone else changed this at the same moment. Try again."}`, { status: 409 });

  it('sends again when the request lost a race with another one', async () => {
    fetchMock.mockResolvedValueOnce(lostRace()).mockResolvedValueOnce(new Response('{"index":3}'));
    await expect(api('/api/chats/c/messages', { text: 'hi' })).resolves.toEqual({ index: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]).toEqual(fetchMock.mock.calls[0]);
  });

  it('gives up after two more tries', async () => {
    fetchMock.mockImplementation(async () => lostRace());
    await expect(api('/api/x', {})).rejects.toMatchObject({ status: 409, type: LOST_RACE });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('leaves other conflicts to the caller', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"detail":"This chat\'s key just changed. Try again."}', { status: 409 }));
    await expect(api('/api/x', {})).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('isKlipyMedia', () => {
  it.each([
    ['https://static.klipy.com/a.gif', true],
    ['https://static1.klipy.com/a.gif', true],
    ['https://STATIC2.klipy.com/a.gif', true],
    ['/a.gif', false],
    ['http://static.klipy.com/a.gif', false],
    ['https://static.klipy.com:8443/a.gif', false],
    ['https://user@static.klipy.com/a.gif', false],
    ['https://static.klipy.com.evil.com/a.gif', false],
    ['https://api.klipy.com/a.gif', false],
    ['javascript:alert(1)', false],
  ])('%s → %s', (url, expected) => expect(isKlipyMedia(url)).toBe(expected));
});

describe('fetchLinkMetadata', () => {
  it('asks the server about the link and turns no-content and failures into null', async () => {
    fakeServer({
      'GET /api/link-preview?url=https%3A%2F%2Fa.b%2F%3Fq%3D1': { title: 'A' },
      'GET /api/link-preview?url=https%3A%2F%2Fempty.b': undefined,
    });

    expect(await fetchLinkMetadata('https://a.b/?q=1')).toEqual({ title: 'A' });
    expect(await fetchLinkMetadata('https://empty.b')).toBeNull();
    expect(await fetchLinkMetadata('https://missing.b')).toBeNull();
  });
});
