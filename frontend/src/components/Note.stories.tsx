import type { Meta, StoryObj } from '@storybook/react-vite';
import { Note } from './Note';

const meta = {
  component: Note,
  args: { children: 'No chats yet.' },
} satisfies Meta<typeof Note>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Muted: Story = {};
export const Failed: Story = { args: { tone: 'error', children: 'Request failed (500)' } };
export const Succeeded: Story = { args: { tone: 'success', children: 'Password changed.' } };
export const Centered: Story = {
  args: { center: true, children: 'Pick a chat or start one with a friend.' },
  decorators: [Story => <div style={{ height: '20rem' }}><Story /></div>],
};
