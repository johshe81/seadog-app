import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { SettingsPage } from './SettingsPage';

const meta = {
  component: SettingsPage,
  args: { user: { id: 'u1', email: 'ada@example.com', name: 'Ada' }, onUploadAvatar: fn(), name: 'Ada', notificationPermission: 'default', theme: 'system', onChangeTheme: fn(), onChangeScreenCapture: fn(), onEnableNotifications: fn(), onSaveName: fn(), onChangePassword: fn(), onChangeRecoveryCode: fn(), onBack: fn() },
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChangingName: Story = {
  play: async ({ args, canvas }) => {
    const input = canvas.getByLabelText('Your name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Ada Lovelace');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.onSaveName).toHaveBeenCalledWith('Ada Lovelace');
  },
};
export const OnAndroid: Story = { args: { screenCaptureAllowed: false } };
export const NoName: Story = { args: { name: null } };
export const Saving: Story = { args: { pending: true } };
export const ChangingPassword: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText('Current password'), 'correct horse');
    await userEvent.type(canvas.getByLabelText('New password'), 'battery staple');
    await userEvent.click(canvas.getByRole('button', { name: 'Change password' }));
    await expect(args.onChangePassword).toHaveBeenCalledWith('correct horse', 'battery staple');
  },
};
export const PasswordChanged: Story = { args: { password: { notice: 'Password changed.' } } };
