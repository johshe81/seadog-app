import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { UserMenu } from './UserMenu';

const meta = {
  component: UserMenu,
  decorators: [Story => <div style={{ width: '20rem', height: '14rem', display: 'grid', alignContent: 'end' }}><Story /></div>],
  args: {
    username: 'Ada Lovelace',
    userId: 'u1',
    onSettings: fn(),
    onLogout: fn(),
  },
} satisfies Meta<typeof UserMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];
const openMenu = (canvas: Canvas) => userEvent.click(canvas.getByRole('button', { name: 'Ada Lovelace' }));

export const Closed: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Settings')).not.toBeVisible();
  },
};

export const Open: Story = {
  play: async ({ canvas }) => {
    await openMenu(canvas);
    await expect(canvas.getByRole('button', { name: 'Settings' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Log out' })).toBeVisible();
  },
};

export const ChoosingSettings: Story = {
  play: async ({ args, canvas }) => {
    await openMenu(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Settings' }));
    await expect(args.onSettings).toHaveBeenCalledOnce();
    await expect(canvas.getByText('Settings')).not.toBeVisible();
  },
};

export const LoggingOut: Story = {
  play: async ({ args, canvas }) => {
    await openMenu(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Log out' }));
    await expect(args.onLogout).toHaveBeenCalledOnce();
  },
};

export const Admin: Story = {
  args: { pendingInvites: 2, onInvites: fn(), onStatistics: fn() },
  play: async ({ args, canvas }) => {
    await openMenu(canvas);
    await userEvent.click(canvas.getByRole('button', { name: /^Invites ?\(2 pending\)$/ }));
    await expect(args.onInvites).toHaveBeenCalledOnce();
    await openMenu(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Statistics' }));
    await expect(args.onStatistics).toHaveBeenCalledOnce();
  },
};

export const LogoutPending: Story = {
  args: { pending: true },
  play: async ({ canvas }) => {
    await openMenu(canvas);
    await expect(canvas.getByRole('button', { name: 'Log out' })).toBeDisabled();
  },
};
