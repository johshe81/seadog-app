import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { RecoveryCodeForm } from './RecoveryCodeForm';

const meta = {
  component: RecoveryCodeForm,
  args: { onChange: fn() },
} satisfies Meta<typeof RecoveryCodeForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Changing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText('Password'), 'correct horse');
    await userEvent.click(canvas.getByRole('button', { name: 'Get a new recovery code' }));
    await expect(args.onChange).toHaveBeenCalledWith('correct horse');
    await expect(canvas.getByLabelText('Password')).toHaveValue('');
  },
};
export const Working: Story = { args: { pending: true } };
export const Changed: Story = {
  args: { code: 'K7QM-2XRP-9HWA-T4NE-BC8D-UFJ3-M6PV-QZ2K-8RTE' },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText<HTMLInputElement>('New recovery code').value).toBe('K7QM-2XRP-9HWA-T4NE-BC8D-UFJ3-M6PV-QZ2K-8RTE');
  },
};
export const WrongPassword: Story = { args: { error: 'Current password is wrong.' } };
