import type { Meta, StoryObj } from '@storybook/react-vite';
import type { MouseEvent } from 'react';
import { expect, fn, userEvent } from 'storybook/test';
import { ChatList } from './ChatList';

const chats = [
  { id: 'c1', href: '#c1', name: 'ada@example.com', avatar: { id: 'u2', email: 'ada@example.com' }, title: 'Did the deploy go out to the staging cluster before the freeze started?', sentAt: '2026-11-01T09:30:00Z', unread: true },
  { id: 'c2', href: '#c2', name: 'grace@example.com, linus@example.com, ken@example.com', avatar: { id: 'u3', email: 'grace@example.com' }, more: 2, title: 'Weekend trip', sentAt: '2026-10-28T17:05:00Z' },
  { id: 'c3', href: '#c3', name: 'linus@example.com', avatar: { id: 'u4', email: 'linus@example.com' } },
];

const meta = {
  component: ChatList,
  args: { chats, onLinkClick: (e: MouseEvent) => e.preventDefault(), onNewChat: fn() },
} satisfies Meta<typeof ChatList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Chats: Story = {};
export const Active: Story = { args: { activeId: 'c1' } };
export const Unread: Story = { args: { chats: chats.map(c => ({ ...c, unread: true })) } };
export const NoChats: Story = { args: { chats: [] } };
export const Loading: Story = { args: { chats: undefined } };

export const StartingNewChat: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'New chat' }));
    await expect(args.onNewChat).toHaveBeenCalledOnce();
  },
};
