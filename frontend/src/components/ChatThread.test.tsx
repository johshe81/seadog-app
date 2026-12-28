import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import type { Message } from '../api';
import { ChatThread } from './ChatThread';
import styles from './ChatThread.module.css';

const now = () => new Date().toISOString();
const msg = (m: Partial<Message>): Message => ({ senderId: 'friend', text: 'hi', sentAt: now(), likedBy: [], ...m });

const setup = (props: Partial<ComponentProps<typeof ChatThread>> = {}) => {
  const handlers = {
    onTextChange: vi.fn(), onSend: vi.fn(), onAttach: vi.fn(), onSendGif: vi.fn(), onDownloadAttachments: vi.fn().mockResolvedValue(true), onDeleteAttachments: vi.fn(), onDeleteGif: vi.fn(),
    onLikeChange: vi.fn(), onEdit: vi.fn(), onCancelEdit: vi.fn(), onBack: vi.fn(), onPlayAudio: vi.fn(),
  };
  render(<ChatThread title="Friend" meId="me" nameOf={id => (id === 'me' ? 'You' : 'Friend')} text="" messages={[]}
    attachmentUrl={id => `/files/${id}`} {...handlers} {...props} />);
  return handlers;
};

const bubbles = () => screen.getAllByRole('listitem').filter(li => li.querySelector(':scope > time'));

it('likes a friend\'s message with the like button or a double tap, and unlikes when liked', () => {
  const { onLikeChange } = setup({ messages: [msg({}), msg({ likedBy: ['me'] })] });

  fireEvent.click(within(bubbles()[0]).getByRole('button', { name: 'Like message' }));
  expect(onLikeChange).toHaveBeenLastCalledWith(0, true);

  fireEvent.click(bubbles()[0]);
  fireEvent.click(bubbles()[0]);
  expect(onLikeChange).toHaveBeenLastCalledWith(0, true);

  fireEvent.click(within(bubbles()[1]).getByRole('button', { name: 'Like message' }));
  expect(onLikeChange).toHaveBeenLastCalledWith(1, false);
});

it('shows the actions of any message on a long press, without liking it', () => {
  vi.useFakeTimers();
  const { onLikeChange } = setup({ messages: [msg({}), msg({ senderId: 'me' }), msg({ text: '', attachment: { id: 'img', contentType: 'image/png' } })] });

  fireEvent.pointerDown(bubbles()[0], { pointerType: 'touch' });
  act(() => vi.advanceTimersByTime(299));
  fireEvent.pointerUp(bubbles()[0]);
  act(() => vi.advanceTimersByTime(1));
  expect(bubbles()[0].classList).not.toContain(styles.revealed);

  for (const i of [0, 1, 2]) {
    const target = bubbles()[i].querySelector('img') ?? bubbles()[i];
    fireEvent.pointerDown(target, { pointerType: 'touch' });
    act(() => vi.advanceTimersByTime(300));
    fireEvent.pointerUp(target);
    expect(bubbles().map(b => b.classList.contains(styles.revealed))).toEqual([0, 1, 2].map(j => j === i));
  }
  expect(onLikeChange).not.toHaveBeenCalled();
  vi.useRealTimers();
});

it('blinks a message when liking it', () => {
  setup({ messages: [msg({})] });

  fireEvent.click(within(bubbles()[0]).getByRole('button', { name: 'Like message' }));
  expect(bubbles()[0].classList).toContain(styles.blink);

  // jsdom has no AnimationEvent, so React listens for the prefixed name.
  fireEvent(bubbles()[0], new Event('webkitAnimationEnd', { bubbles: true }));
  expect(bubbles()[0].classList).not.toContain(styles.blink);
});

it('does not show the actions from a long press inside an opened image or from a pinch', () => {
  vi.useFakeTimers();
  setup({ messages: [msg({ text: '', attachment: { id: 'img', contentType: 'image/png' } })] });
  const full = bubbles()[0].querySelector('dialog img')!;

  fireEvent.pointerDown(full, { pointerType: 'touch' });
  act(() => vi.advanceTimersByTime(300));
  expect(bubbles()[0].classList).not.toContain(styles.revealed);

  fireEvent.pointerDown(bubbles()[0], { pointerType: 'touch', pointerId: 1 });
  fireEvent.pointerDown(bubbles()[0], { pointerType: 'touch', pointerId: 2 });
  fireEvent.pointerCancel(bubbles()[0]);
  act(() => vi.advanceTimersByTime(300));
  expect(bubbles()[0].classList).not.toContain(styles.revealed);
  vi.useRealTimers();
});

it('does not blink when unliking', () => {
  const { onLikeChange } = setup({ messages: [msg({ likedBy: ['me'] })] });

  fireEvent.click(within(bubbles()[0]).getByRole('button', { name: 'Like message' }));

  expect(onLikeChange).toHaveBeenLastCalledWith(0, false);
  expect(bubbles()[0].classList).not.toContain(styles.blink);
});

it('does not like own messages, but shows who liked them', () => {
  const { onLikeChange } = setup({ messages: [msg({ senderId: 'me', likedBy: ['friend'] })] });

  fireEvent.click(bubbles()[0]);
  fireEvent.click(bubbles()[0]);

  expect(onLikeChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Like message' })).toBeNull();
  expect(screen.getByRole('img', { name: 'Liked by Friend' })).toBeTruthy();
});

it('shows the like count only when more than one person liked a message', () => {
  setup({ messages: [msg({ likedBy: ['me'] }), msg({ likedBy: ['me', 'other'] })] });

  expect(within(bubbles()[0]).getByRole('button', { name: 'Like message' }).textContent).toBe('');
  expect(within(bubbles()[1]).getByRole('button', { name: 'Like message' }).textContent).toBe('2');
});

it('offers editing only for own text messages inside the edit window', () => {
  const old = new Date(Date.now() - 4 * 60 * 1000).toISOString();
  const { onEdit } = setup({ messages: [msg({ senderId: 'me' }), msg({ senderId: 'me', sentAt: old }), msg({})] });

  const edits = screen.getAllByRole('button', { name: 'Edit message' });
  expect(edits).toHaveLength(1);
  fireEvent.click(edits[0]);
  expect(onEdit).toHaveBeenCalledWith(0);
});

it('copies message text', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  setup({ messages: [msg({ text: 'copy me' })] });

  fireEvent.click(screen.getByRole('button', { name: 'Copy message' }));

  expect(writeText).toHaveBeenCalledWith('copy me');
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
});

it('downloads any file but deletes only own files after confirming', () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirm);
  const image = { id: 'img', contentType: 'image/png' };
  const { onDownloadAttachments, onDeleteAttachments } = setup({ messages: [msg({ senderId: 'me', text: '', attachment: image }), msg({ text: '', attachment: { id: 'a', contentType: 'audio/mpeg' } })] });

  expect(screen.getAllByRole('button', { name: 'Delete file' })).toHaveLength(1);
  fireEvent.click(screen.getAllByRole('button', { name: 'Download file' })[1]);
  expect(onDownloadAttachments).toHaveBeenCalledWith(['a']);

  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }));
  expect(onDeleteAttachments).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }));
  expect(onDeleteAttachments).toHaveBeenCalledWith(['img']);
  vi.unstubAllGlobals();
});

it('stacks photos sent together into one bubble, but not other files, other senders or photos sent apart', () => {
  const photo = (id: string, group?: string) => ({ id, contentType: 'image/jpeg', group });
  setup({ messages: [
    msg({ senderId: 'me', text: '', attachment: photo('a', 'g1') }),
    msg({ senderId: 'me', text: '', attachment: photo('b', 'g1') }),
    msg({ senderId: 'me', text: '', attachment: photo('c', 'g1') }),
    msg({ senderId: 'me', text: '', attachment: { id: 'pdf', contentType: 'application/pdf', group: 'g1' } }),
    msg({ text: '', attachment: photo('d', 'g1') }),
    msg({ text: '', attachment: photo('e') }),
    msg({ text: '', attachment: photo('f') }),
  ] });

  expect(bubbles()).toHaveLength(5);
  const stack = screen.getByRole('button', { name: 'Open 3 photos' });
  expect(stack.closest('li')).toBe(bubbles()[0]);
  expect(within(bubbles()[0]).getByText('+2')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Open photo' })).toHaveLength(3);
});

it('downloads and deletes every photo of a stack at once', () => {
  vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));
  const { onDownloadAttachments, onDeleteAttachments } = setup({ messages: [
    msg({ senderId: 'me', text: '', attachment: { id: 'a', contentType: 'image/jpeg', group: 'g1' } }),
    msg({ senderId: 'me', text: '', attachment: { id: 'b', contentType: 'image/jpeg', group: 'g1' } }),
  ] });

  expect(screen.getByTitle('Download all')).toBe(screen.getByRole('button', { name: 'Download 2 photos' }));
  fireEvent.click(screen.getByTitle('Download all'));
  expect(onDownloadAttachments.mock.calls).toEqual([[['a', 'b']]]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete 2 photos' }));
  expect(confirm).toHaveBeenCalledWith('Delete these 2 photos for everyone?');
  expect(onDeleteAttachments).toHaveBeenCalledWith(['a', 'b']);
  vi.unstubAllGlobals();
});

it('downloads only the photo shown in the viewer', () => {
  const { onDownloadAttachments } = setup({ messages: [
    msg({ text: '', attachment: { id: 'a', contentType: 'image/jpeg', group: 'g1' } }),
    msg({ text: '', attachment: { id: 'b', contentType: 'image/jpeg', group: 'g1' } }),
  ] });

  fireEvent.click(screen.getByRole('button', { name: 'Next photo', hidden: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Download photo', hidden: true }));
  expect(onDownloadAttachments.mock.calls).toEqual([[['b']]]);
});

it('shows documents by name, or by kind when unnamed, and downloads them when opened', () => {
  const sheet = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const { onDownloadAttachments } = setup({ messages: [
    msg({ text: '', attachment: { id: 'named', contentType: sheet, name: 'Budget.xlsx' } }),
    msg({ text: '', attachment: { id: 'old', contentType: sheet } }),
  ] });
  expect(screen.getAllByText('Excel spreadsheet')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Download Budget.xlsx' }));
  expect(onDownloadAttachments).toHaveBeenCalledWith(['named']);
  fireEvent.click(screen.getByRole('button', { name: 'Download excel spreadsheet' }));
  expect(onDownloadAttachments).toHaveBeenCalledWith(['old']);
});

it('marks deleted files and edited messages', () => {
  setup({ messages: [msg({ text: '' }), msg({ editedAt: now() })] });
  expect(screen.getByText('Message deleted')).toBeTruthy();
  expect(screen.getByText('Edited')).toBeTruthy();
});

it('explains empty chats and hidden history', () => {
  setup();
  expect(screen.getByText('No messages yet. Say hi.')).toBeTruthy();
  setup({ alone: true });
  expect(screen.getByText(/^This is your space\./)).toBeTruthy();
  setup({ firstMessageIndex: 2 });
  expect(screen.getByText('Messages sent before you joined aren\'t visible.')).toBeTruthy();
});

it('centers the thread only in a chat with yourself', () => {
  setup({ messages: [msg({ senderId: 'me' })] });
  expect(screen.getByRole('list').classList).not.toContain(styles.alone);
  cleanup();
  setup({ alone: true, messages: [msg({ senderId: 'me' })] });
  expect(screen.getByRole('list').classList).toContain(styles.alone);
});

it('hides the joined note while older messages remain to load', () => {
  setup({ firstMessageIndex: 2, hasOlder: true, messages: [msg({})] });
  expect(screen.queryByText('Messages sent before you joined aren\'t visible.')).toBeNull();
});

it('loads older messages when scrolled near the top, only while there are more', () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
  const onLoadOlder = vi.fn();
  setup({ messages: [msg({})], hasOlder: true, onLoadOlder });
  const list = screen.getByRole('list');
  expect(onLoadOlder).not.toHaveBeenCalled();

  list.scrollTop = 1000;
  fireEvent.scroll(list);
  expect(onLoadOlder).not.toHaveBeenCalled();
  list.scrollTop = 50;
  fireEvent.scroll(list);
  expect(onLoadOlder).toHaveBeenCalledOnce();

  cleanup();
  const none = vi.fn();
  setup({ messages: [msg({})], hasOlder: false, onLoadOlder: none });
  fireEvent.scroll(screen.getByRole('list'));
  expect(none).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

it('keeps the bottom message in view when the pane shrinks', () => {
  let resized = () => {};
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb; } observe() {} disconnect() {} });
  let height = 500;
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height);
  setup({ messages: [msg({})] });
  const list = screen.getByRole('list');
  list.scrollTop = 1000;

  height = 400;
  resized();
  expect(list.scrollTop).toBe(1100);

  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('fills a pane too short to scroll by loading older messages', () => {
  const onLoadOlder = vi.fn();
  setup({ messages: [msg({})], hasOlder: true, onLoadOlder });
  expect(onLoadOlder).toHaveBeenCalled();
});

it('sends on Enter but not Shift+Enter, and only with text', () => {
  const { onSend } = setup({ text: 'hello' });
  const box = screen.getByRole('textbox', { name: 'Message' });

  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(onSend).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(onSend).toHaveBeenCalledTimes(2);

  setup({ text: '   ' });
  expect(screen.getAllByRole<HTMLButtonElement>('button', { name: 'Send' })[1].disabled).toBe(true);
});

it('edits with Save and cancels with Escape or the close button', () => {
  const { onCancelEdit } = setup({ text: 'fix', editing: true });

  expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Edit message' }), { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
  expect(onCancelEdit).toHaveBeenCalledTimes(2);
});

it('shows files being sent as a bubble of mine after the last message, and scrolls to it', () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  setup({ messages: [msg({})] });
  expect(screen.queryByRole('status')).toBeNull();
  cleanup();
  scroll.mockClear();

  setup({ messages: [msg({})], uploading: { done: 1, total: 3, photos: true } });
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('Sending 2 of 3 photos…');
  const bubble = status.closest('li')!;
  expect(bubble.classList.contains(styles.mine)).toBe(true);
  expect(bubble.previousElementSibling).toBe(bubbles()[0]);
  expect(scroll).toHaveBeenCalled();
});

it('attaches all picked files together, in order', () => {
  const { onAttach } = setup();
  const picker = document.querySelector<HTMLInputElement>('input[type=file]')!;
  expect(picker.multiple).toBe(true);
  const a = new File(['x'], 'a.png', { type: 'image/png' });
  const b = new File(['y'], 'b.jpg', { type: 'image/jpeg' });
  fireEvent.change(picker, { target: { files: [a, b] } });
  expect(onAttach).toHaveBeenCalledTimes(1);
  expect(onAttach).toHaveBeenCalledWith([a, b]);
});

it('attaches all files dropped on the chat together, but not text drops, drops while editing, or while sending', () => {
  const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });
  const photo = new File(['y'], 'b.png', { type: 'image/png' });
  const files = { types: ['Files'], files: [file, photo] };
  const { onAttach } = setup();
  const list = screen.getByRole('list');

  fireEvent.dragOver(list, { dataTransfer: files });
  expect(document.querySelector(`.${styles.dropping}`)).toBeTruthy();
  fireEvent.drop(list, { dataTransfer: { types: ['text/plain'], files: [] } });
  expect(onAttach).not.toHaveBeenCalled();
  fireEvent.drop(list, { dataTransfer: files });
  expect(onAttach).toHaveBeenCalledWith([file, photo]);
  expect(document.querySelector(`.${styles.dropping}`)).toBeNull();
  cleanup();

  const busy = setup({ sending: true });
  fireEvent.drop(screen.getByRole('list'), { dataTransfer: files });
  cleanup();
  const edit = setup({ editing: true });
  fireEvent.drop(screen.getByRole('list'), { dataTransfer: files });
  expect(busy.onAttach).not.toHaveBeenCalled();
  expect(edit.onAttach).not.toHaveBeenCalled();
});

it('plays audio clips in the bottom player, titled by file name or sender, and marks the playing one', () => {
  const { onPlayAudio } = setup({ playingAudio: '/files/named', messages: [
    msg({ text: '', attachment: { id: 'named', contentType: 'audio/mpeg', name: 'song.mp3' } }),
    msg({ text: '', attachment: { id: 'old', contentType: 'audio/mpeg' } }),
    msg({ senderId: 'me', text: '', attachment: { id: 'mine', contentType: 'audio/mpeg' } }),
  ] });

  fireEvent.click(screen.getByRole('button', { name: 'Pause audio' }));
  expect(onPlayAudio).toHaveBeenLastCalledWith('/files/named', 'song.mp3');

  const [theirs, mine] = screen.getAllByRole('button', { name: 'Play audio' });
  fireEvent.click(theirs);
  expect(onPlayAudio).toHaveBeenLastCalledWith('/files/old', 'Audio from Friend');
  fireEvent.click(mine);
  expect(onPlayAudio).toHaveBeenLastCalledWith('/files/mine', 'Audio from you');
  expect(screen.queryByRole('slider', { name: 'Position' })).toBeNull();
});

it('shows a GIF message as its image, lets only the sender delete it after confirming, and never edit it', () => {
  const gif = { url: 'https://static.klipy.com/a.gif', width: 200, height: 150, title: 'Party' };
  const { onDeleteGif } = setup({ messages: [msg({ senderId: 'me', text: '', gif }), msg({ text: '', gif })] });
  const [mine, theirs] = bubbles();
  const img = within(mine).getByRole('img', { name: 'Party' });
  expect(img.getAttribute('src')).toBe('https://static.klipy.com/a.gif');
  expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(screen.queryByText('Message deleted')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull();
  expect(within(theirs).queryByRole('button', { name: 'Delete GIF' })).toBeNull();

  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(within(mine).getByRole('button', { name: 'Delete GIF' }));
  expect(onDeleteGif).not.toHaveBeenCalled();
  fireEvent.click(within(mine).getByRole('button', { name: 'Delete GIF' }));
  expect(onDeleteGif).toHaveBeenCalledWith(0);
  confirm.mockRestore();
});

it('hides the GIF picker while editing', () => {
  setup({ editing: true });
  expect(screen.queryByRole('button', { name: 'Send a GIF' })).toBeNull();
});

it('hides the GIF and attach buttons while there is text', () => {
  setup({ text: 'hi' });
  expect(screen.queryByRole('button', { name: 'Send a GIF' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Attach a file' })).toBeNull();
  cleanup();

  setup({ text: '' });
  expect(screen.getByRole('button', { name: 'Send a GIF' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Attach a file' })).toBeTruthy();
});

it('pauses and plays a GIF from its actions, and starts paused for reduced motion', () => {
  const gif = { url: 'https://static.klipy.com/a.gif', width: 200, height: 150, title: 'Party' };
  setup({ messages: [msg({ text: '', gif })] });
  const actions = within(bubbles()[0]);
  fireEvent.click(actions.getByRole('button', { name: 'Pause GIF' }));
  expect(actions.getByRole('img', { name: 'Party' }).tagName).toBe('CANVAS');
  fireEvent.click(actions.getByRole('button', { name: 'Play GIF' }));
  expect(actions.getByRole('img', { name: 'Party' }).tagName).toBe('IMG');
  cleanup();

  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  setup({ messages: [msg({ text: '', gif })] });
  expect(within(bubbles()[0]).getByRole('button', { name: 'Play GIF' })).toBeTruthy();
  vi.unstubAllGlobals();
});

it('separates messages more than 30 minutes apart with a centered timestamp, and starts the history with one', () => {
  const start = Date.now();
  const at = (minAgo: number) => new Date(start - minAgo * 60 * 1000).toISOString();
  setup({ messages: [msg({ sentAt: at(100) }), msg({ sentAt: at(80) }), msg({ sentAt: at(40) })] });
  const dividers = () => screen.getAllByRole('listitem').filter(li => !li.querySelector(':scope > time') && li.querySelector('time'));
  expect(dividers().map(li => li.querySelector('time')!.dateTime)).toEqual([at(100), at(40)]);
  cleanup();

  setup({ hasOlder: true, onLoadOlder: vi.fn(), messages: [msg({ sentAt: at(100) }), msg({ sentAt: at(90) })] });
  expect(dividers()).toHaveLength(0);
});

it('keeps the sender and time on each message for hover and press', () => {
  setup({ messages: [msg({}), msg({ senderId: 'me' })] });
  const [theirs, mine] = bubbles();
  expect(theirs.querySelector(':scope > time')!.textContent).toMatch(/^Friend · Today /);
  expect(mine.querySelector(':scope > time')!.textContent).toMatch(/^Today /);
});

it('starts each run of someone else\'s messages with their avatar', () => {
  setup({
    members: [{ id: 'me', email: 'me@sea.dog' }, { id: 'friend', email: 'friend@sea.dog', name: 'Zoe' }],
    messages: [msg({}), msg({}), msg({ senderId: 'me' }), msg({})],
  });

  const avatars = bubbles().map(b => b.querySelector<HTMLElement>('[data-testid="avatar"]')?.dataset.initial);
  expect(avatars).toEqual(['Z', undefined, undefined, 'Z']);
});

it('shows no avatars without members', () => {
  setup({ messages: [msg({})] });
  expect(screen.queryByTestId('avatar')).toBeNull();
});

it('keeps Enter as a new line on touch devices, where the Send button sends', () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' }));
  const { onSend } = setup({ text: 'hello' });
  const enter = fireEvent.keyDown(screen.getByRole('textbox', { name: 'Message' }), { key: 'Enter' });
  expect(enter).toBe(true);
  expect(onSend).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('focuses the message box on open, except on touch devices where it would pop the keyboard', () => {
  setup();
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Message' }));
  cleanup();

  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' }));
  setup();
  expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Message' }));
  vi.unstubAllGlobals();
});

it('shows images and GIFs without a bubble around them', () => {
  const gif = { url: 'https://static.klipy.com/a.gif', width: 200, height: 150, title: 'Party' };
  setup({ messages: [msg({ text: '', gif }), msg({ senderId: 'me', text: '', attachment: { id: 'i', contentType: 'image/png' } }), msg({ text: '', attachment: { id: 'a', contentType: 'audio/mpeg' } }), msg({})] });

  expect(bubbles().map(b => b.classList.contains(styles.media))).toEqual([true, true, false, false]);
});

it('previews the first link of a message under its text, and only while the text has a link', () => {
  setup({ messages: [msg({ text: 'see https://a.b/1 and https://a.b/2', preview: { title: 'Launch', imageId: 'img1' } }), msg({ text: 'no link', preview: { title: 'Stale' } })] });

  const link = within(bubbles()[0]).getByRole('link', { name: 'Launch' });
  expect(link.getAttribute('href')).toBe('https://a.b/1');
  expect(link.querySelector('img')?.getAttribute('src')).toBe('/files/img1');
  expect(screen.queryByRole('link', { name: 'Stale' })).toBeNull();
});

it('shows animated dots after the last message for each person typing', () => {
  setup({ messages: [msg({})], typing: ['friend'] });
  expect(screen.getByRole('img', { name: 'Friend is typing' })).toBeTruthy();

  cleanup();
  setup({ messages: [msg({})] });
  expect(screen.queryByRole('img', { name: /typing/ })).toBeNull();
});

it('fades out the dots of someone who stopped typing before removing them, unless they start again', () => {
  const props = { title: 'Friend', meId: 'me', nameOf: () => 'Friend', text: '', messages: [msg({})], attachmentUrl: (id: string) => id,
    onTextChange: vi.fn(), onSend: vi.fn(), onAttach: vi.fn(), onSendGif: vi.fn(), onDownloadAttachments: vi.fn().mockResolvedValue(true), onDeleteAttachments: vi.fn(), onDeleteGif: vi.fn(),
    onLikeChange: vi.fn(), onEdit: vi.fn(), onCancelEdit: vi.fn(), onBack: vi.fn(), onPlayAudio: vi.fn() };
  const { container, rerender } = render(<ChatThread {...props} typing={['friend']} />);
  const leaving = () => container.querySelector(`.${styles.leaving}`);

  rerender(<ChatThread {...props} typing={[]} />);
  expect(screen.queryByRole('img', { name: 'Friend is typing' })).toBeNull();
  expect(leaving()).toBeTruthy();

  rerender(<ChatThread {...props} typing={['friend']} />);
  expect(leaving()).toBeNull();
  expect(screen.getByRole('img', { name: 'Friend is typing' })).toBeTruthy();

  rerender(<ChatThread {...props} typing={[]} />);
  fireEvent(leaving()!, new Event('webkitAnimationEnd', { bubbles: true }));
  expect(container.querySelector('[aria-label="Friend is typing"]')).toBeNull();
});
