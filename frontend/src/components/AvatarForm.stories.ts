import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AvatarForm } from './AvatarForm';

const meta = {
  component: AvatarForm,
  args: { user: { id: 'u1', email: 'ada@example.com', name: 'Ada' }, onUpload: fn() },
} satisfies Meta<typeof AvatarForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoPhoto: Story = {};
export const Uploading: Story = { args: { pending: true } };
export const Failed: Story = { args: { error: 'Avatar is larger than 1 MB.' } };
