import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { SearchForm } from './SearchForm';

const meta = {
  component: SearchForm,
  args: { q: '', onSearch: fn(), onBack: fn() },
} satisfies Meta<typeof SearchForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const WithQuery: Story = { args: { q: 'ada' } };

export const WithYourself: Story = {
  args: { me: { id: 'u1', email: 'me@example.com', name: 'Me' }, onStartChat: fn() },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('Me (you)')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'New chat' }));
    await expect(args.onStartChat).toHaveBeenCalledWith(args.me);
  },
};

export const StartingChat: Story = {
  args: { me: { id: 'u1', email: 'me@example.com', name: 'Me' }, onStartChat: fn(), pending: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'New chat' })).toBeDisabled();
  },
};

export const Typing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByRole('searchbox'), 'a');
    await expect(args.onSearch).toHaveBeenCalledWith('a');
  },
};
