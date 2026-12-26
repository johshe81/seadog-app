import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { PasswordForm } from './PasswordForm';

const meta = {
  component: PasswordForm,
  args: { onSave: fn() },
} satisfies Meta<typeof PasswordForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Changing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText('Current password'), 'correct horse');
    await userEvent.type(canvas.getByLabelText('New password'), 'battery staple');
    await userEvent.click(canvas.getByRole('button', { name: 'Change password' }));
    await expect(args.onSave).toHaveBeenCalledWith('correct horse', 'battery staple');
    await expect(canvas.getByLabelText('New password')).toHaveValue('');
  },
};
export const Saving: Story = { args: { pending: true } };
export const Changed: Story = { args: { notice: 'Password changed.' } };
export const WrongPassword: Story = { args: { error: 'Current password is wrong.' } };
