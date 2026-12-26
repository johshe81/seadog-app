import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { PaneHeader } from './PaneHeader';

const meta = {
  component: PaneHeader,
  args: { title: 'Settings', onBack: fn() },
} satisfies Meta<typeof PaneHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Desktop: Story = {};
export const MobileGoingBack: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ args, canvas }) => {
    // hidden: the button is display:none whenever the test viewport is wider than the mobile breakpoint.
    canvas.getByRole('button', { name: 'Back to chats', hidden: true }).click();
    await expect(args.onBack).toHaveBeenCalledOnce();
  },
};
