import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatSkeleton } from './ChatSkeleton';

const list = { display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: 0 } as const;

const meta = {
  component: ChatSkeleton,
  decorators: [Story => <ol style={list}><Story /></ol>],
} satisfies Meta<typeof ChatSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
