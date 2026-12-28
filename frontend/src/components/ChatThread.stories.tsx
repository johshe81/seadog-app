import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { AddPeopleMenu } from './AddPeopleMenu';
import { ChatThread } from './ChatThread';

const messages = [
  { senderId: 'u2', text: 'Did the deploy go out?', sentAt: '2026-11-01T09:30:00Z', likedBy: [] },
  { senderId: 'u1', text: 'Yes, about ten minutes ago.', sentAt: '2026-11-01T09:32:00Z', likedBy: [] },
];

const pane = { height: '100vh', padding: '1rem', boxSizing: 'border-box' } as const;

const meta = {
  component: ChatThread,
  // autoFocus and scrollIntoView would make the docs page jump between inline stories.
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  decorators: [Story => <main style={pane}><Story /></main>],
  args: {
    title: 'ada@example.com',
    chatTitle: 'Did the deploy go out?',
    onRename: fn(),
    messages,
    meId: 'u1',
    members: [{ id: 'u1', email: 'me@example.com' }, { id: 'u2', email: 'ada@example.com' }],
    onOpenMember: fn(),
    nameOf: () => 'ada@example.com',
    text: '',
    onTextChange: fn(),
    onSend: fn(),
    onAttach: fn(),
    onSendGif: fn(),
    attachmentUrl: id => id,
    onPlayAudio: fn(),
    onDownloadAttachments: fn(async () => true),
    onDeleteAttachments: fn(),
    onDeleteGif: fn(),
    onLikeChange: fn(),
    onEdit: fn(),
    onCancelEdit: fn(),
    onBack: fn(),
  },
} satisfies Meta<typeof ChatThread>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Conversation: Story = {
  args: {
    messages: [{
      "senderId": "u2",
      "text": "Did the deploy go out to the bla..?",
      "sentAt": "2026-11-01T09:30:00.000Z",
      "likedBy": []
    }, {
      "senderId": "u1",
      "text": "Yes, about ten minutes ago.",
      "sentAt": "2026-11-01T09:32:00.000Z",
      "likedBy": []
    }]
  }
};
const photo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#9e9e9e"/></svg>');
const ogImage = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#5a5a5a"/></svg>');

export const WithLinkPreviews: Story = {
  args: {
    messages: [
      { senderId: 'u2', text: 'Release notes: https://sea.dog/blog/launch', sentAt: '2026-11-01T09:30:00Z', likedBy: [], preview: { title: 'SeaDog is out: chat that stays between you', imageId: 'og' } },
      { senderId: 'u1', text: 'https://sea.dog/docs', sentAt: '2026-11-01T09:32:00Z', likedBy: [], preview: { title: 'SeaDog docs' } },
    ],
    attachmentUrl: id => (id === 'og' ? ogImage : id),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'SeaDog is out: chat that stays between you' })).toHaveAttribute('href', 'https://sea.dog/blog/launch');
    await expect(canvas.getByRole('link', { name: 'SeaDog docs' })).toBeVisible();
  },
};

const darker = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#5a5a5a"/></svg>');
export const WithPhotoStack: Story = {
  args: {
    attachmentUrl: id => (id === 'p1' ? photo : darker),
    messages: [
      ...messages,
      ...['p1', 'p2', 'p3'].map(id => ({ senderId: 'u1', text: '', sentAt: '2026-11-01T09:33:00Z', likedBy: [], attachment: { id, contentType: 'image/jpeg', group: 'beach' } })),
    ],
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open 3 photos' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Next photo' }));
    await expect(canvas.getByRole('dialog', { name: 'Photo 2 of 3' })).toBeVisible();
  },
};

export const UploadingPhotos: Story = {
  args: { sending: true, uploading: { done: 1, total: 3, photos: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Sending 2 of 3 photos…');
    await expect(canvas.getByRole('button', { name: 'Attach a file' })).toBeDisabled();
  },
};

export const WithAttachments: Story = {
  args: {
    attachmentUrl: id => (id === 'photo' ? photo : ''),
    messages: [
      ...messages,
      { senderId: 'u2', text: '', sentAt: '2026-11-01T09:33:00Z', likedBy: [], attachment: { id: 'photo', contentType: 'image/jpeg' } },
      { senderId: 'u1', text: '', sentAt: '2026-11-01T09:34:00Z', likedBy: [], attachment: { id: 'song', contentType: 'audio/mpeg' } },
      { senderId: 'u2', text: '', sentAt: '2026-11-01T09:35:00Z', likedBy: [], attachment: { id: 'doc', contentType: 'application/pdf', name: 'Q3 report.pdf' } },
      { senderId: 'u2', text: '', sentAt: '2026-11-01T09:36:00Z', likedBy: [], gif: { url: photo, width: 400, height: 300, title: 'Thumbs up' } },
    ],
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Open photo' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Play audio' }));
    await expect(args.onPlayAudio).toHaveBeenCalledWith('', 'Audio from you');
    await userEvent.click(canvas.getByRole('button', { name: 'Open photo' }));
    await expect(canvas.getByRole('dialog', { name: 'Photo' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    const like = canvas.getAllByRole('button', { name: 'Like message' })[1];
    await userEvent.hover(like.closest('li')!);
    await userEvent.click(like);
    await expect(args.onLikeChange).toHaveBeenCalledWith(2, true);
  },
};
export const DeletingFile: Story = {
  args: {
    messages: [
      { senderId: 'u2', text: '', sentAt: '2026-11-01T09:33:00Z', likedBy: [], attachment: { id: 'theirs', contentType: 'audio/mpeg' } },
      { senderId: 'u1', text: '', sentAt: '2026-11-01T09:34:00Z', likedBy: [], attachment: { id: 'mine', contentType: 'audio/mpeg' } },
      { senderId: 'u1', text: '', sentAt: '2026-11-01T09:35:00Z', likedBy: [] },
    ],
  },
  play: async ({ args, canvas }) => {
    const downloads = canvas.getAllByRole('button', { name: 'Download file' });
    await expect(downloads).toHaveLength(2);
    await userEvent.click(downloads[0].closest('li')!);
    await userEvent.click(downloads[0]);
    await expect(args.onDownloadAttachments).toHaveBeenCalledWith(['theirs']);
    const del = canvas.getAllByRole('button', { name: 'Delete file' });
    await expect(del).toHaveLength(1);
    await userEvent.click(del[0].closest('li')!);
    const confirm = window.confirm;
    window.confirm = () => true;
    try {
      await userEvent.click(del[0]);
    } finally {
      window.confirm = confirm;
    }
    await expect(args.onDeleteAttachments).toHaveBeenCalledWith(['mine']);
    await expect(canvas.getByText('Message deleted')).toBeVisible();
  },
};
export const Attaching: Story = {
  play: async ({ args, canvas, canvasElement }) => {
    const files = [new File(['x'], 'beach.png', { type: 'image/png' }), new File(['y'], 'sunset.jpg', { type: 'image/jpeg' })];
    await userEvent.upload(canvasElement.querySelector<HTMLInputElement>('input[type=file]')!, files);
    await expect(args.onAttach).toHaveBeenCalledWith(files);
    await expect(canvas.getByRole('button', { name: 'Attach a file' })).toBeEnabled();
  },
};
export const OpeningAvatar: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: "Show ada@example.com's info" }));
    await expect(args.onOpenMember).toHaveBeenCalledWith('u2');
    await expect(args.onLikeChange).not.toHaveBeenCalled();
  },
};
export const LikingMessage: Story = {
  play: async ({ args, canvas }) => {
    const heart = canvas.getByRole('button', { name: 'Like message' });
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await expect(heart).not.toBeVisible();
    canvas.getByText('Did the deploy go out?').click();
    await waitFor(() => expect(heart).toBeVisible());
    heart.click();
    await expect(args.onLikeChange).toHaveBeenCalledOnce();
    await expect(args.onLikeChange).toHaveBeenCalledWith(0, true);
  },
};
export const DoubleTapToLike: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.dblClick(canvas.getByText('Did the deploy go out?'));
    await expect(args.onLikeChange).toHaveBeenCalledOnce();
    await expect(args.onLikeChange).toHaveBeenCalledWith(0, true);
  },
};
export const CopyingMessage: Story = {
  play: async ({ canvas }) => {
    const writeText = fn(() => Promise.resolve());
    const original = navigator.clipboard.writeText;
    navigator.clipboard.writeText = writeText;
    try {
      await userEvent.click(canvas.getByText('Did the deploy go out?'));
      await userEvent.click(canvas.getAllByRole('button', { name: 'Copy message' })[0]);
      await expect(writeText).toHaveBeenCalledWith('Did the deploy go out?');
      await expect(canvas.getByRole('button', { name: 'Copied' })).toBeVisible();
    } finally {
      navigator.clipboard.writeText = original;
    }
  },
};
export const WithLinks: Story = {
  args: {
    messages: [{ senderId: 'u2', text: 'Read https://dn.se/kultur, or bbc.com. Mail ada@example.com about notes.txt', sentAt: '2026-11-01T09:30:00Z', likedBy: [] }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'https://dn.se/kultur' })).toHaveAttribute('href', 'https://dn.se/kultur');
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
  },
};
export const Liked: Story = {
  args: { messages: [{ ...messages[0], likedBy: ['u1'] }, { ...messages[1], likedBy: ['u2'] }] },
  play: async ({ args, canvas }) => {
    const heart = canvas.getByRole('button', { name: 'Like message' });
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await expect(heart).toHaveAttribute('title', 'Liked by you');
    await expect(canvas.getByRole('img', { name: 'Liked by ada@example.com' })).toHaveAttribute('title', 'Liked by ada@example.com');
    heart.click();
    await expect(args.onLikeChange).toHaveBeenCalledWith(0, false);
  },
};
export const LikedByOthersInGroup: Story = {
  args: { messages: [{ ...messages[0], likedBy: ['u3', 'u4'] }, { ...messages[1], likedBy: ['u2', 'u3', 'u4'] }] },
  play: async ({ canvas }) => {
    const heart = canvas.getByRole('button', { name: 'Like message' });
    await expect(heart).toBeVisible();
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await expect(heart).toHaveTextContent('2');
    await expect(canvas.getByRole('img', { name: /^Liked by/ })).toHaveTextContent('3');
  },
};
export const Loading: Story = {
  args: { title: 'Loading…', messages: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('list')).toHaveAttribute('aria-busy', 'true');
  },
};
export const LoadFailed: Story = {
  args: { title: 'Loading…', messages: undefined, error: 'Request failed (500)' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('list')).toHaveAttribute('aria-busy', 'false');
  },
};
export const NoMessages: Story = { args: { messages: [] } };
export const NoMessagesAlone: Story = {
  args: { messages: [], alone: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^This is your space\./)).toBeVisible();
  },
};
export const Alone: Story = {
  args: {
    alone: true,
    members: undefined,
    messages: [
      { senderId: 'u1', text: 'Buy milk', sentAt: '2026-11-01T09:30:00Z', likedBy: [] },
      { senderId: 'u1', text: 'Draft: the deploy went out about ten minutes ago, all green.', sentAt: '2026-11-01T09:32:00Z', likedBy: [] },
    ],
  },
};
export const JoinedLater: Story = {
  args: { firstMessageIndex: 5 },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("Messages sent before you joined aren't visible.")).toBeVisible();
    canvas.getByText('Did the deploy go out?').click();
    canvas.getByRole('button', { name: 'Like message' }).click();
    await expect(args.onLikeChange).toHaveBeenCalledWith(0, true);
  },
};
export const HasOlderMessages: Story = {
  args: { firstMessageIndex: 40, hasOlder: true, onLoadOlder: fn() },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Messages sent before you joined aren't visible.")).toBeNull();
  },
};
export const JoinedLaterNoMessages: Story = {
  args: { messages: [], firstMessageIndex: 5 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Messages sent before you joined aren't visible.")).toBeVisible();
    await expect(canvas.queryByText('No messages yet. Say hi.')).toBeNull();
  },
};
export const WithAddPeople: Story = {
  args: {
    title: 'ada@example.com, Grace Hopper',
    headerActions: <AddPeopleMenu people={[{ id: 'u4', email: 'linus@example.com' }]} onAdd={fn()} />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Add people' })).toBeVisible();
  },
};
export const FriendTyping: Story = { args: { typing: ['u2'] } };
export const Drafting: Story = { args: { text: 'On my way' } };
export const DraftingMultipleLines: Story = {
  args: { text: 'On my way\nBack in ten' },
  play: async ({ args, canvas }) => {
    const message = canvas.getByRole('textbox', { name: 'Message' });
    await userEvent.type(message, '{Shift>}{Enter}{/Shift}');
    await expect(args.onSend).not.toHaveBeenCalled();
    await userEvent.type(message, '{Enter}');
    await expect(args.onSend).toHaveBeenCalledOnce();
  },
};
export const Sending: Story = { args: { text: 'On my way', sending: true } };
export const Failed: Story = { args: { text: 'On my way', error: 'Request failed (500)' } };
export const MobileGoingBack: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ args, canvas }) => {
    // hidden: the button is display:none whenever the test viewport is wider than the mobile breakpoint.
    canvas.getByRole('button', { name: 'Back to chats', hidden: true }).click();
    await expect(args.onBack).toHaveBeenCalledOnce();
  },
};
export const EditingMessage: Story = {
  args: {
    editing: true,
    text: 'Yes, about five minutes ago.',
    messages: [
      messages[0],
      { senderId: 'u1', text: 'Yes, about ten minutes ago.', sentAt: new Date().toISOString(), likedBy: [], editedAt: new Date().toISOString() },
    ],
  },
  play: async ({ args, canvas }) => {
    const edit = canvas.getByRole('button', { name: 'Edit message' });
    await userEvent.click(edit.closest('li')!);
    await userEvent.click(edit);
    await expect(args.onEdit).toHaveBeenCalledWith(1);
    await expect(canvas.getByText('Edited')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel edit' }));
    await expect(args.onCancelEdit).toHaveBeenCalled();
  },
};
export const KeyChanged: Story = {
  args: {
    text: 'See you at noon',
    keyWarning: 'Ada has a new security key. That happens when someone resets their password, but it could also mean someone else is trying to read this chat. Check with them before you go on.',
    onTrustKey: fn(),
  },
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Message' }), '{Enter}');
    await expect(args.onTrustKey).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Trust new key' }));
    await expect(args.onTrustKey).toHaveBeenCalledOnce();
  },
};
export const RenamingChat: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Did the deploy go out?' }));
    const input = canvas.getByRole('textbox', { name: 'Chat title' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Release{Enter}');
    await expect(args.onRename).toHaveBeenCalledWith('Release');
  },
};
export const MobileTitleHidesOnScrollDown: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: {
    messages: Array.from({ length: 30 }, (_, i) => ({ senderId: i % 2 ? 'u1' : 'u2', text: `Message ${i + 1}`, sentAt: '2026-11-01T09:30:00Z', likedBy: [] })),
  },
  play: async ({ canvas, canvasElement }) => {
    const list = canvasElement.querySelector('ol')!;
    const bar = canvas.getByRole('button', { name: 'Did the deploy go out?', hidden: true });
    await expect(getComputedStyle(bar).transform).toBe('none');
    list.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
    await waitFor(() => expect(getComputedStyle(bar).transform).not.toBe('none'));
    list.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true }));
    await waitFor(() => expect(getComputedStyle(bar).transform).toBe('none'));
  },
};
export const MobileTitleHidesOnNewMessage: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  render: function Render(args) {
    const [list, setList] = useState(args.messages ?? []);
    useEffect(() => {
      const timer = setTimeout(() => setList(l => [...l, { senderId: 'u2', text: 'Great, thanks!', sentAt: '2026-11-01T09:33:00Z', likedBy: [] }]), 300);
      return () => clearTimeout(timer);
    }, []);
    return <ChatThread {...args} messages={list} />;
  },
  play: async ({ canvas }) => {
    const bar = canvas.getByRole('button', { name: 'Did the deploy go out?', hidden: true });
    await expect(getComputedStyle(bar).transform).toBe('none');
    await canvas.findByText('Great, thanks!');
    await waitFor(() => expect(getComputedStyle(bar).transform).not.toBe('none'));
  },
};
export const LongTitleWraps: Story = {
  args: {
    title: 'ada@example.com, Grace Hopper',
    chatTitle: 'Did the deploy go out to the staging cluster before the freeze started, or do we need to wait until Monday morning before trying again?',
    headerActions: <AddPeopleMenu people={[{ id: 'u4', email: 'linus@example.com' }]} onAdd={fn()} />,
  },
};
