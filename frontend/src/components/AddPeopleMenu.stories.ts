import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { AddPeopleMenu } from './AddPeopleMenu';

const people = [
  { id: 'u2', email: 'ada@example.com' },
  { id: 'u3', email: 'grace@example.com', name: 'Grace Hopper' },
];

const meta = {
  component: AddPeopleMenu,
  args: { people, onAdd: fn() },
} satisfies Meta<typeof AddPeopleMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AddingAFriend: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add people' }));
    const hint = "People you add won't see earlier messages.";
    await expect(canvas.getByText(hint)).toBeVisible();
    const add = canvas.getByRole('button', { name: 'Add Grace Hopper' });
    await expect(add).toHaveAccessibleDescription(hint);
    await userEvent.click(add);
    await expect(args.onAdd).toHaveBeenCalledWith(people[1]);
  },
};

export const Filtering: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add people' }));
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter friends' }), 'HOPPER');
    await expect(canvas.getByText('Grace Hopper')).toBeVisible();
    await expect(canvas.queryByText('ada@example.com')).toBeNull();
  },
};

export const NoMatches: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add people' }));
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter friends' }), 'linus');
    await expect(canvas.getByText('No friends match.')).toBeVisible();
  },
};

export const FilterClearsOnClose: Story = {
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('button', { name: 'Add people' });
    await userEvent.click(trigger);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter friends' }), 'linus');
    await userEvent.click(trigger);
    await userEvent.click(trigger);
    await waitFor(() => expect(canvas.getByRole('searchbox', { name: 'Filter friends' })).toHaveValue(''));
  },
};

export const EveryoneAlreadyAdded: Story = {
  args: { people: [] },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add people' }));
    await expect(canvas.getByText('All your friends are in this chat.')).toBeVisible();
  },
};

export const Pending: Story = {
  args: { pending: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add people' }));
    await expect(canvas.getByRole('button', { name: 'Add Grace Hopper' })).toBeDisabled();
  },
};
