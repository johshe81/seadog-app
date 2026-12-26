import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { NotificationSettings } from './NotificationSettings';

const meta = {
  component: NotificationSettings,
  args: { permission: 'default', onEnable: fn() },
} satisfies Meta<typeof NotificationSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotAsked: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Enable notifications' }));
    await expect(args.onEnable).toHaveBeenCalled();
  },
};
export const Granted: Story = { args: { permission: 'granted' } };
export const Denied: Story = { args: { permission: 'denied' } };
export const Unsupported: Story = { args: { permission: 'unsupported' } };
