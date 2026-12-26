import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { FriendList } from './FriendList';

const friends = [
  { id: 'u2', email: 'ada@example.com' },
  { id: 'u3', email: 'grace@example.com', name: 'Grace Hopper' },
];

const meta = {
  component: FriendList,
  args: { friends, onStartChat: fn() },
} satisfies Meta<typeof FriendList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Friends: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('ada@example.com')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /photo/i })).toBeNull();
    await userEvent.click(canvas.getAllByRole('button', { name: 'New chat' })[0]);
    await expect(args.onStartChat).toHaveBeenCalledWith(friends[0]);
  },
};

export const NoMatches: Story = {
  args: { friends: [], q: 'linus' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No friends match.')).toBeVisible();
  },
};

export const Searching: Story = {
  args: { friends: undefined, q: 'ada' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Searching…')).toBeVisible();
  },
};

export const FindNewPeople: Story = {
  args: { q: 'ada', onFindPeople: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Find new people matching/ }));
    await expect(args.onFindPeople).toHaveBeenCalled();
  },
};

export const NoFriends: Story = {
  args: { friends: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/No friends yet/)).toBeVisible();
  },
};

export const Pending: Story = {
  args: { pending: true },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('button', { name: 'New chat' })[0]).toBeDisabled();
  },
};

export const Failed: Story = {
  args: { error: 'Request failed (500)' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Request failed (500)');
  },
};
