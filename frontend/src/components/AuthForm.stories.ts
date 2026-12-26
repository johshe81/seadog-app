import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { AuthForm } from './AuthForm';

const meta = {
  component: AuthForm,
  parameters: { layout: 'fullscreen' },
  args: { mode: 'login', action: fn(), onToggleMode: fn() },
} satisfies Meta<typeof AuthForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Login: Story = {};
export const Register: Story = { args: { mode: 'register' } };
export const RegisterFailed: Story = { args: { mode: 'register', name: 'Ada', error: 'Use the email address your invite was sent to.' } };
export const RequestInvite: Story = { args: { mode: 'invite' } };
export const InviteRequested: Story = { args: { mode: 'invite', email: 'ada@example.com', notice: 'Thanks! You’ll get an invite link once an admin approves your request.' } };
export const SetUpTwoFactor: Story = {
  args: { mode: 'setup', totp: { secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/SeaDog:ada%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=SeaDog' } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByLabelText<HTMLInputElement>('Key').value).toBe('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
    await expect(canvas.queryByLabelText('Password')).toBeNull();
    await userEvent.type(canvas.getByLabelText('Code'), '123456');
    await userEvent.click(canvas.getByRole('button', { name: 'Verify' }));
    const form = (args.action as ReturnType<typeof fn>).mock.calls[0][0] as FormData;
    await expect(form.get('code')).toBe('123456');
  },
};
export const EnterCode: Story = {
  args: { mode: 'code' },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Back to log in' }));
    await expect(args.onToggleMode).toHaveBeenCalledOnce();
  },
};
export const WrongCode: Story = { args: { mode: 'code', error: 'Invalid code.' } };
export const ResetPassword: Story = {
  args: { mode: 'reset', onRecover: fn() },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByLabelText('Email')).toBeTruthy();
    await userEvent.click(canvas.getByRole('button', { name: 'Use my recovery code' }));
    await expect(args.onRecover).toHaveBeenCalledOnce();
  },
};
export const LoginWithRecovery: Story = {
  args: { onRecover: fn() },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Forgot your password?' }));
    await expect(args.onRecover).toHaveBeenCalledOnce();
  },
};
export const Recover: Story = {
  args: { mode: 'recover', email: 'ada@example.com' },
  play: async ({ canvas, args }) => {
    await userEvent.type(canvas.getByLabelText('Recovery code'), 'ABCD-EFGH');
    await userEvent.type(canvas.getByLabelText('New password'), 'new password');
    await userEvent.click(canvas.getByRole('button', { name: 'Save password' }));
    const form = (args.action as ReturnType<typeof fn>).mock.calls[0][0] as FormData;
    await expect([form.get('email'), form.get('recoveryCode'), form.get('password')]).toEqual(['ada@example.com', 'ABCD-EFGH', 'new password']);
  },
};
export const RecoveryCode: Story = {
  args: { mode: 'recoveryCode', recoveryCode: 'K7QM-2XRP-9HWA-T4NE-BC8D-UFJ3-M6PV-QZ2K-8RTE', onToggleMode: undefined },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByLabelText<HTMLInputElement>('Recovery code').value).toBe('K7QM-2XRP-9HWA-T4NE-BC8D-UFJ3-M6PV-QZ2K-8RTE');
    await expect(canvas.queryByRole('button', { name: 'Back to log in' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'I’ve saved it' }));
    await expect(args.action).toHaveBeenCalledOnce();
  },
};
export const Unlock: Story = { args: { mode: 'unlock' } };
export const UnlockFailed: Story = { args: { mode: 'unlock', error: 'Wrong password.' } };
export const Pending: Story = { args: { email: 'ada@example.com', pending: true } };
export const Failed: Story = { args: { email: 'ada@example.com', error: 'Invalid email or password.' } };
export const RememberMe: Story = {
  args: { email: 'ada@example.com' },
  play: async ({ canvas, args }) => {
    await userEvent.type(canvas.getByLabelText('Password'), 'correct horse');
    await userEvent.click(canvas.getByLabelText('Remember me'));
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }));
    await expect(args.action).toHaveBeenCalledOnce();
    const form = (args.action as ReturnType<typeof fn>).mock.calls[0][0] as FormData;
    await expect(form.has('rememberMe')).toBe(true);
  },
};
