import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { Button } from './Button';
import { FriendCard } from './FriendCard';

function Demo(props: ComponentProps<typeof FriendCard>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      {open && <FriendCard {...props} onClose={() => { setOpen(false); props.onClose(); }} />}
    </>
  );
}

const ada = { id: 'u2', email: 'ada@example.com', name: 'Ada Lovelace' };

const meta = {
  component: FriendCard,
  render: args => <Demo {...args} />,
  args: { user: ada, friend: true, onChangePhoto: fn(), onResetPhoto: fn(), onClose: fn() },
} satisfies Meta<typeof FriendCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Friend: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(canvas.getByRole('dialog', { name: 'Ada Lovelace' })).toBeVisible();
    await expect(canvas.getByText('ada@example.com')).toBeVisible();
    await expect(canvas.getByText('Only you see this photo.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Reset photo' })).toBeNull();
    const file = new File(['x'], 'ada.png', { type: 'image/png' });
    await userEvent.upload(canvas.getByLabelText('Photo of Ada Lovelace'), file);
    await expect(args.onChangePhoto).toHaveBeenCalledWith(file);
  },
};

export const OwnPhoto: Story = {
  args: { user: { ...ada, customAvatarId: 'p1' } },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(canvas.getByRole('button', { name: 'Change photo' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Reset photo' }));
    await expect(args.onResetPhoto).toHaveBeenCalledOnce();
  },
};

export const NotAFriend: Story = {
  args: { user: { id: 'u3', email: 'grace@example.com' }, friend: false },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(canvas.getByRole('heading', { name: 'grace@example.com' })).toBeVisible();
    await expect(canvas.queryByText('Only you see this photo.')).toBeNull();
    await expect(canvas.queryByRole('button', { name: /photo/ })).toBeNull();
  },
};

export const Saving: Story = {
  args: { user: { ...ada, customAvatarId: 'p1' }, pending: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(canvas.getByRole('button', { name: 'Change photo' })).toHaveAttribute('aria-busy', 'true');
    await expect(canvas.getByRole('button', { name: 'Reset photo' })).toBeDisabled();
  },
};

export const Failed: Story = {
  args: { error: 'Not your friend.' },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(canvas.getByRole('alert')).toHaveTextContent('Not your friend.');
  },
};

export const Closing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(canvas.getByRole('dialog', { name: 'Ada Lovelace' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce());
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};
