import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { SearchResults } from './SearchResults';

const people = [
  { id: 'u3', email: 'adam@example.com' },
  { id: 'u4', email: 'adele@example.com' },
];

const meta = {
  component: SearchResults,
  args: { people, onAdd: fn() },
} satisfies Meta<typeof SearchResults>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Results: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getAllByRole('button', { name: 'Add' })[0]);
    await expect(args.onAdd).toHaveBeenCalledWith('u3');
  },
};
export const Searching: Story = { args: { people: undefined } };
export const NoResults: Story = { args: { people: [] } };
export const Adding: Story = { args: { adding: true } };
export const Failed: Story = { args: { people: undefined, error: 'Request failed (500)' } };
export const Admin: Story = {
  args: {
    people: [people[0], { id: 'u4', email: 'adele@example.com', blocked: true, twoFactorOff: true }, { id: 'u5', email: 'ada@example.com', friend: true }],
    onBlock: fn(), onDelete: fn(), onResetPassword: fn(), onResetTwoFactor: fn(), onToggleTwoFactor: fn(),
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Reset 2FA for adele@example.com' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Turn on 2FA for adele@example.com' }));
    await expect(args.onToggleTwoFactor).toHaveBeenCalledWith(expect.objectContaining({ id: 'u4', twoFactorOff: true }));
    await userEvent.click(canvas.getByRole('button', { name: 'Turn off 2FA for ada@example.com' }));
    await expect(args.onToggleTwoFactor).toHaveBeenCalledWith(expect.objectContaining({ id: 'u5' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reset password for ada@example.com' }));
    await expect(args.onResetPassword).toHaveBeenCalledWith(expect.objectContaining({ id: 'u5' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reset 2FA for adam@example.com' }));
    await expect(args.onResetTwoFactor).toHaveBeenCalledWith(expect.objectContaining({ id: 'u3' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Unblock' }));
    await expect(args.onBlock).toHaveBeenCalledWith(expect.objectContaining({ id: 'u4', blocked: true }));
    await userEvent.click(canvas.getByRole('button', { name: 'Delete adam@example.com' }));
    await expect(args.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'u3' }));
    await expect(canvas.getAllByRole('button', { name: 'Add' })).toHaveLength(2);
  },
};
