import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { EmojiPicker } from './EmojiPicker';

const meta = {
  component: EmojiPicker,
  args: { onPick: fn() },
  beforeEach: () => localStorage.removeItem('recentEmojis'),
} satisfies Meta<typeof EmojiPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PickingStaysOpen: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Insert emoji' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'thumbs up' }));
    await userEvent.click(canvas.getByRole('button', { name: 'fire' }));
    await expect(args.onPick).toHaveBeenCalledTimes(2);
    await expect(canvas.getByRole('searchbox', { name: 'Search emojis' })).toBeVisible();
  },
};

export const RecentFirst: Story = {
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('button', { name: 'Insert emoji' });
    await userEvent.click(trigger);
    await userEvent.click(await canvas.findByRole('button', { name: 'fire' }));
    await userEvent.click(trigger);
    await userEvent.click(trigger);
    await expect(await canvas.findByRole('region', { name: 'Recent' })).toHaveTextContent('🔥');
  },
};

export const Searching: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Insert emoji' }));
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search emojis' }), 'anchor');
    await expect(await canvas.findByRole('button', { name: 'anchor' })).toBeVisible();
  },
};

export const Disabled: Story = {
  args: { disabled: true },
};
