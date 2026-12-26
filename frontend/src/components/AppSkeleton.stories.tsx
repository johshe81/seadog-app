import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AppSkeleton } from './AppSkeleton';

const meta = {
  component: AppSkeleton,
  parameters: { layout: 'fullscreen' },
  decorators: [Story => <div style={{ height: '100vh' }}><Story /></div>],
  args: { onNewChat: fn(), onCalendarClick: fn(e => e.preventDefault()) },
} satisfies Meta<typeof AppSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const MobileChatList: Story = {
  args: { showList: true },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};

export const MobileChatPane: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};
