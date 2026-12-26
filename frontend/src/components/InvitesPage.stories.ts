import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { InvitesPage } from './InvitesPage';

const invites = [
  { id: 'a', email: 'ada@example.com', requestedAt: '2026-11-14T10:00:00Z', approved: false },
  { id: 'b', email: 'grace@example.com', requestedAt: '2026-11-13T10:00:00Z', approved: true },
  { id: 'c', email: 'test@example.com', requestedAt: '2026-11-12T10:00:00Z', approved: true, twoFactorOff: true },
];

const meta = {
  component: InvitesPage,
  args: { invites, linkFor: id => `https://seadog.example/register/${id}`, onApprove: fn(), onDeny: fn(), onBack: fn() },
} satisfies Meta<typeof InvitesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Reviewing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }));
    await expect(args.onApprove).toHaveBeenCalledWith('a', false);
    await userEvent.click(canvas.getByRole('button', { name: 'Approve without 2FA' }));
    await expect(args.onApprove).toHaveBeenCalledWith('a', true);
    await userEvent.click(canvas.getByRole('button', { name: 'Deny' }));
    await expect(args.onDeny).toHaveBeenCalledWith('a');
    await expect(canvas.getByLabelText('grace@example.com')).toHaveValue('https://seadog.example/register/b');
    await expect(canvas.getByLabelText('test@example.com · without 2FA')).toHaveValue('https://seadog.example/register/c');
  },
};
export const Loading: Story = { args: { invites: undefined } };
export const Empty: Story = { args: { invites: [] } };
export const Pending: Story = { args: { pending: true } };
export const Failed: Story = { args: { invites: undefined, error: 'Request failed (500)' } };
