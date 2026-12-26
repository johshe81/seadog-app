import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { UpdateRequired } from './UpdateRequired';

const meta = {
  component: UpdateRequired,
  args: { onUpdate: fn() },
} satisfies Meta<typeof UpdateRequired>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Android: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Update' }));
    await expect(args.onUpdate).toHaveBeenCalled();
  },
};
export const AndroidUpdating: Story = {
  args: { updating: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Update' })).toBeDisabled();
  },
};
export const AndroidUpdateFailed: Story = { args: { error: 'No Android build has been published yet.' } };
export const IPhone: Story = { args: { onUpdate: undefined } };
