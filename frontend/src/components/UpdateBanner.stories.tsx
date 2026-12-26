import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { UpdateBanner } from './UpdateBanner';

const meta = {
  component: UpdateBanner,
  args: { onRefresh: fn(), onClose: fn() },
} satisfies Meta<typeof UpdateBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Web: Story = {};
export const NativeApp: Story = { args: { onRefresh: undefined } };
export const Android: Story = { args: { onRefresh: undefined, onUpdate: fn() } };
export const AndroidUpdating: Story = { args: { onRefresh: undefined, onUpdate: fn(), updating: true } };
export const AndroidUpdateFailed: Story = { args: { onRefresh: undefined, onUpdate: fn(), error: 'Couldn’t download the update.' } };
