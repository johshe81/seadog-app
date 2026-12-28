import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EncryptedChat, EncryptedChatSummary, UserView } from './api';
import { context, currentKey, decryptChat, decryptChatSummary, MAX_TITLE_LENGTH, newEpoch, trustKey, UNREADABLE, untrustedKeys, type Field } from './chatKeys';
import { decryptText, encryptText, newAccountKeys, newChatKey, openChatKey, toBase64 } from './e2e';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const someKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const person = async (id: string) => {
  const { keys, privateKey } = await newAccountKeys(await someKey());
  return { user: { id, email: `${id}@sea.dog`, publicKey: keys.publicKey } as UserView, privateKey };
};

/** A chat sealed to `me` with one key per epoch, built as the server would send it. */
async function chatFor(me: Awaited<ReturnType<typeof person>>, epochs = 1) {
  const shares: Record<string, string> = {};
  const keys: CryptoKey[] = [];
  for (let epoch = 0; epoch < epochs; epoch++) {
    const { keys: sealed } = await newEpoch(me.user.id, me.privateKey, [me.user]);
    shares[epoch] = sealed[me.user.id].sealed;
    keys.push(await openChatKey(sealed[me.user.id].sealed, me.privateKey));
  }
  const chat: EncryptedChat = {
    id: 'c', participants: [me.user.id], members: [me.user], messages: [], firstMessageIndex: 0, hasOlder: false,
    epoch: epochs - 1, keys: shares, needsNewKey: false,
  };
  return { chat, keys };
}

const seal = (key: CryptoKey, text: string, epoch: number, field: Field) => encryptText(key, text, context('c', epoch, field));
const message = (text: string, epoch: number) => ({ senderId: 'me', text, epoch, sentAt: '2026-01-01T00:00:00Z', likedBy: [] });

describe('decryptChatSummary', () => {
  const summaryOf = (chat: EncryptedChat, lastMessageAt: string | null = '2026-01-01T00:00:00Z'): EncryptedChatSummary =>
    ({ id: chat.id, participants: chat.participants, members: chat.members, keys: chat.keys, unread: true, lastMessageAt, title: chat.title, firstText: chat.firstText });

  it('decrypts the custom title', async () => {
    const me = await person('me');
    const { chat, keys: [, k1] } = await chatFor(me, 2);
    chat.title = { text: await seal(k1, 'Trip', 1, 'title'), epoch: 1 };

    const s = await decryptChatSummary(summaryOf(chat), me.privateKey);

    expect(s).toEqual({ id: 'c', members: [me.user], title: 'Trip', lastMessageAt: '2026-01-01T00:00:00Z', unread: true });
  });

  it('falls back to the first text, as decryptChat does', async () => {
    const me = await person('me');
    const { chat, keys: [key] } = await chatFor(me);
    chat.firstText = { text: await seal(key, ' hi\nthere ', 0, 'text'), epoch: 0 };

    expect((await decryptChatSummary(summaryOf(chat), me.privateKey))?.title).toBe('hi there');
  });

  it('shows a title it has no key for as unreadable', async () => {
    const me = await person('me');
    const { chat, keys: [key] } = await chatFor(me);
    chat.title = { text: await seal(key, 'Trip', 0, 'title'), epoch: 0 };

    expect((await decryptChatSummary({ ...summaryOf(chat), keys: {} }, me.privateKey))?.title).toBe(UNREADABLE);
  });

  it('skips a chat with no visible messages', async () => {
    const me = await person('me');
    const { chat } = await chatFor(me);

    expect(await decryptChatSummary(summaryOf(chat, null), me.privateKey)).toBeNull();
  });
});

describe('decryptChat', () => {
  it('decrypts texts, file names, GIFs and the title with each epoch’s key', async () => {
    const me = await person('me');
    const { chat, keys: [k0, k1] } = await chatFor(me, 2);
    chat.title = { text: await seal(k1, 'Trip', 1, 'title'), epoch: 1 };
    chat.messages = [
      message(await seal(k0, 'old', 0, 'text'), 0),
      message(await seal(k1, 'new', 1, 'text'), 1),
      { ...message('', 1), attachment: { id: 'f', contentType: 'application/pdf', name: await seal(k1, 'plan.pdf', 1, 'file-name') } },
      { ...message('', 1), gif: { url: await seal(k1, 'https://static.klipy.com/a.gif', 1, 'gif-url'), width: 2, height: 1, title: await seal(k1, 'Hi', 1, 'gif-title') } },
    ];

    const c = await decryptChat(chat, me.privateKey);

    expect(c.messages.map(m => m.text)).toEqual(['old', 'new', '', '']);
    expect(c.messages[2].attachment?.name).toBe('plan.pdf');
    expect(c.messages[3].gif).toEqual({ url: 'https://static.klipy.com/a.gif', width: 2, height: 1, title: 'Hi' });
    expect([c.title, c.customTitle]).toEqual(['Trip', 'Trip']);
    expect([...c.keys.keys()]).toEqual([0, 1]);
  });

  it('decrypts link preview titles, dropping ones that won’t open', async () => {
    const me = await person('me');
    const { chat, keys: [k0] } = await chatFor(me);
    chat.messages = [
      { ...message(await seal(k0, 'https://a.b', 0, 'text'), 0), preview: { title: await seal(k0, 'A page', 0, 'link-title'), imageId: 'i' } },
      { ...message(await seal(k0, 'https://c.d', 0, 'text'), 0), preview: { title: await seal(k0, 'Moved', 0, 'text'), imageId: 'j' } },
    ];

    const c = await decryptChat(chat, me.privateKey);

    expect(c.messages.map(m => m.preview)).toEqual([{ title: 'A page', imageId: 'i' }, { title: null, imageId: 'j' }]);
  });

  it('refuses ciphertext moved to another field, epoch or chat', async () => {
    const me = await person('me');
    const { chat, keys: [k0] } = await chatFor(me);
    chat.title = { text: await seal(k0, 'a message', 0, 'text'), epoch: 0 };
    chat.messages = [
      message(await seal(k0, 'a title', 0, 'title'), 0),
      message(await seal(k0, 'from epoch 1', 1, 'text'), 0),
      message(await encryptText(k0, 'from another chat', context('other', 0, 'text')), 0),
    ];

    const c = await decryptChat(chat, me.privateKey);

    expect(c.messages.map(m => m.text)).toEqual([UNREADABLE, UNREADABLE, UNREADABLE]);
    expect(c.customTitle).toBe('');
  });

  it('falls back to the first text message on one line, capped', async () => {
    const me = await person('me');
    const { chat, keys: [key] } = await chatFor(me);
    chat.firstText = { text: await seal(key, ` line one\nline two ${'x'.repeat(200)}`, 0, 'text'), epoch: 0 };

    const c = await decryptChat(chat, me.privateKey);

    expect(c.title).toMatch(/^line one line two x+$/);
    expect(c.title).toHaveLength(MAX_TITLE_LENGTH);
    expect(c.customTitle).toBe('');
  });

  it('drops GIFs that aren’t Klipy’s', async () => {
    const me = await person('me');
    const { chat, keys: [key] } = await chatFor(me);
    chat.messages = [{ ...message('', 0), gif: { url: await seal(key, 'https://evil.example/a.gif', 0, 'gif-url'), width: 1, height: 1 } }];

    expect((await decryptChat(chat, me.privateKey)).messages[0].gif).toBeNull();
  });

  it('marks what it can’t read instead of failing', async () => {
    const me = await person('me');
    const stranger = await person('stranger');
    const { chat } = await chatFor(stranger);
    chat.messages = [message('not for me', 0)];

    const c = await decryptChat(chat, me.privateKey);

    expect(c.messages[0].text).toBe(UNREADABLE);
    expect(c.keys.size).toBe(0);
    expect(() => currentKey(c)).toThrow(/isn’t shared with this device/);
  });
});

describe('the key to send with', () => {
  it('is one a member of the chat made', async () => {
    const me = await person('me');
    const { chat, keys: [key] } = await chatFor(me);

    const c = await decryptChat(chat, me.privateKey);

    expect(c.keyVerified).toBe(true);
    expect(currentKey(c)).toBe(c.keys.get(0));
    expect(await decryptText(currentKey(c), await encryptText(key, 'x'))).toBe('x');
  });

  it('is never an anonymous key or one made by someone outside the chat, which could be the server’s', async () => {
    const me = await person('me');
    const outsider = await person('outsider');
    const { chat } = await chatFor(me);
    const anonymous = await newChatKey([{ id: 'me', publicKey: me.user.publicKey! }]);
    const theirs = await newChatKey([{ id: 'me', publicKey: me.user.publicKey! }], { privateKey: outsider.privateKey, publicKey: outsider.user.publicKey! });

    for (const { keys } of [anonymous, theirs]) {
      const c = await decryptChat({ ...chat, keys: { 0: keys.me.sealed } }, me.privateKey);
      expect(c.keys.has(0)).toBe(true);
      expect(c.keyVerified).toBe(false);
      expect(() => currentKey(c)).toThrow(/being replaced/);
    }
  });
});

describe('newEpoch', () => {
  it('seals a key to everyone and re-encrypts the custom title for the new epoch', async () => {
    const ann = await person('ann');
    const bob = await person('bob');

    const { keys, title } = await newEpoch('ann', ann.privateKey, [ann.user, bob.user], { text: 'Trip', chatId: 'c', epoch: 3 });

    const key = await openChatKey(keys.bob.sealed, bob.privateKey);
    expect(await decryptText(key, title, context('c', 3, 'title'))).toBe('Trip');
    expect(await openChatKey(keys.ann.sealed, ann.privateKey)).toBeTruthy();
    expect((await newEpoch('ann', ann.privateKey, [ann.user])).title).toBe('');
  });

  it('needs everyone to have set up encryption', async () => {
    const ann = await person('ann');
    await expect(newEpoch('ann', ann.privateKey, [ann.user, { id: 'old', email: 'old@sea.dog', name: 'Old Timer' }])).rejects.toThrow('Old Timer needs to log in once before they can chat.');
  });

  it('won’t seal to a changed key the user doesn’t accept', async () => {
    const ann = await person('ann');
    const bob = await person('bob');
    await newEpoch('ann', ann.privateKey, [ann.user, bob.user]);
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    await expect(newEpoch('ann', ann.privateKey, [ann.user, { ...bob.user, name: 'Bob', publicKey: (await person('mallory')).user.publicKey }])).rejects.toThrow('Bob has a new security key.');
  });

  it('seals to a changed key once the user accepts it, and doesn’t ask again', async () => {
    const ann = await person('ann');
    const bob = await person('bob');
    trustKey('ann', { ...bob.user, publicKey: 'before' });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    const { keys } = await newEpoch('ann', ann.privateKey, [ann.user, bob.user]);
    await newEpoch('ann', ann.privateKey, [ann.user, bob.user]);

    expect(await openChatKey(keys.bob.sealed, bob.privateKey)).toBeTruthy();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('pins someone new it seals to when the user accepts another person’s changed key', async () => {
    const ann = await person('ann');
    const bob = await person('bob');
    trustKey('ann', { ...ann.user, publicKey: 'before' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    await newEpoch('ann', ann.privateKey, [ann.user, bob.user]);

    const swapped = { ...bob.user, publicKey: (await person('mallory')).user.publicKey };
    expect(untrustedKeys('ann', [ann.user, swapped])).toEqual([swapped]);
  });
});

describe('untrustedKeys', () => {
  const bob = (publicKey: string): UserView => ({ id: 'bob', email: 'bob@sea.dog', name: 'Bob', publicKey });

  it('pins keys the first time and accepts them silently after that', () => {
    expect(untrustedKeys('ann', [bob('k1')])).toEqual([]);
    expect(untrustedKeys('ann', [bob('k1')])).toEqual([]);
  });

  it('reports a changed key until it is trusted', () => {
    untrustedKeys('ann', [bob('k1')]);

    expect(untrustedKeys('ann', [bob('k2')])).toEqual([bob('k2')]);
    expect(untrustedKeys('ann', [bob('k2')])).toEqual([bob('k2')]);
    trustKey('ann', bob('k2'));
    expect(untrustedKeys('ann', [bob('k2')])).toEqual([]);
  });

  it('pins someone new while another person’s changed key waits for the user', () => {
    const cid = (publicKey: string): UserView => ({ id: 'cid', email: 'cid@sea.dog', publicKey });
    untrustedKeys('ann', [bob('k1')]);

    expect(untrustedKeys('ann', [bob('k2'), cid('c1')])).toEqual([bob('k2')]);
    expect(untrustedKeys('ann', [cid('c2')])).toEqual([cid('c2')]);
  });

  it('remembers a trusted key while storage is full', () => {
    // Its own account, since what storage refused is kept for the whole run.
    untrustedKeys('full', [bob('k1')]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });

    trustKey('full', bob('k2'));
    expect(untrustedKeys('full', [bob('k2')])).toEqual([]);
    expect(untrustedKeys('full', [bob('k3')])).toEqual([bob('k3')]);
  });

  it('keeps pins per account on the device', () => {
    untrustedKeys('ann', [bob('k1')]);
    expect(untrustedKeys('cid', [bob('k2')])).toEqual([]);
  });

  it('takes ML-KEM added to a pinned P-256 key without asking, but not with another P-256 key', () => {
    const p256 = (fill: number) => new Uint8Array(65).fill(fill);
    const hybrid = (fill: number) => toBase64(new Uint8Array([...p256(fill), ...new Uint8Array(1184).fill(9)]));
    untrustedKeys('ann', [bob(toBase64(p256(1)))]);

    expect(untrustedKeys('ann', [bob(hybrid(1))])).toEqual([]);
    expect(untrustedKeys('ann', [bob(hybrid(2))])).toEqual([bob(hybrid(2))]);
  });

  it('takes a key the user is known to own without asking', () => {
    untrustedKeys('bob', [bob('old')]);
    trustKey('bob', bob('new'));
    expect(untrustedKeys('bob', [bob('new')])).toEqual([]);
  });
});
