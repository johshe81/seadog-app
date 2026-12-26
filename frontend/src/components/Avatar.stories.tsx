import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { Avatar } from './Avatar';

const meta = {
  component: Avatar,
  args: { user: { id: 'u2', email: 'ada@example.com', name: 'Ada Lovelace' } },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initial: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('avatar')).toHaveAttribute('data-initial', 'A');
  },
};
export const EmailOnly: Story = { args: { user: { id: 'u3', email: 'grace@example.com' } } };
export const Small: Story = { args: { size: 'small' } };
export const Large: Story = { args: { size: 'large' } };
export const GroupChat: Story = { args: { more: 3 } };
export const Clickable: Story = {
  args: { size: 'small', onOpen: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: "Show Ada Lovelace's info" }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
};
export const WithName: Story = { args: { size: 'small', children: 'Ada Lovelace' } };
export const Colors: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '0.5rem' }}>
      {['Ada', 'Grace', 'Linus', 'Margaret', 'Alan', 'Barbara', 'Ken', 'Dennis'].map(name => <Avatar key={name} user={{ id: name, email: '', name }} />)}
    </div>
  ),
};
