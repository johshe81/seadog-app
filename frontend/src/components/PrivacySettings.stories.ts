import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { PrivacySettings } from './PrivacySettings';

const meta = {
  component: PrivacySettings,
  args: { screenCaptureAllowed: false, onChangeScreenCapture: fn() },
} satisfies Meta<typeof PrivacySettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Blocked: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Allow screenshots' }));
    await expect(args.onChangeScreenCapture).toHaveBeenCalledWith(true);
  },
};
export const Allowed: Story = {
  args: { screenCaptureAllowed: true },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Allow screenshots' }));
    await expect(args.onChangeScreenCapture).toHaveBeenCalledWith(false);
  },
};
