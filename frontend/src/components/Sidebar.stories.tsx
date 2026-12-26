import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { ChatList } from './ChatList';
import { Sidebar } from './Sidebar';
import { UserMenu } from './UserMenu';

const meta = {
  component: Sidebar,
  parameters: { layout: 'fullscreen' },
  decorators: [Story => <div style={{ width: '20rem', height: '100vh', display: 'grid' }}><Story /></div>],
  args: {
    menu: <UserMenu username="me@example.com" userId="u1" onSettings={fn()} onLogout={fn()} />,
    children: (
      <ChatList
        chats={[{ id: 'c1', href: '#c1', name: 'ada@example.com', sentAt: '2026-11-01T09:30:00Z' }]}
        activeId="c1"
        onLinkClick={e => e.preventDefault()}
        onNewChat={fn()}
      />
    ),
  },
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Failed: Story = { args: { error: 'Request failed (500)' } };

export const WithCalendar: Story = {
  args: { onCalendarClick: fn(e => e.preventDefault()) },
  play: async ({ args, canvas }) => {
    const link = canvas.getByRole('link', { name: 'Calendar' });
    await expect(link).toHaveAttribute('href', '/calendar');
    await expect(link).not.toHaveAttribute('aria-current');
    await userEvent.click(link);
    await expect(args.onCalendarClick).toHaveBeenCalledOnce();
  },
};

export const OnCalendar: Story = {
  args: { onCalendarClick: fn(e => e.preventDefault()), onCalendar: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
  },
};

export const UnansweredInvites: Story = {
  args: { onCalendarClick: fn(e => e.preventDefault()), unansweredInvites: 2 },
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link', { name: 'Calendar (2 unanswered)' });
    await expect(link).toHaveAttribute('title', 'Unanswered invites');
    await expect(link.querySelectorAll('svg')).toHaveLength(2);
  },
};
