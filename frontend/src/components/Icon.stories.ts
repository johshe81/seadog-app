import type { Meta, StoryObj } from '@storybook/react-vite';
import { Icon } from './Icon';

const meta = {
  component: Icon,
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Hamburger: Story = { args: { name: 'hamburger' } };
export const Back: Story = { args: { name: 'back' } };
export const Plus: Story = { args: { name: 'plus' } };
export const Heart: Story = { args: { name: 'heart' } };
export const Loader: Story = { args: { name: 'loader' } };
export const Dot: Story = { args: { name: 'dot' } };
export const Attach: Story = { args: { name: 'attach' } };
export const Play: Story = { args: { name: 'play' } };
export const Pause: Story = { args: { name: 'pause' } };
export const Rewind: Story = { args: { name: 'rewind' } };
export const Forward: Story = { args: { name: 'forward' } };
export const Close: Story = { args: { name: 'close' } };
export const Download: Story = { args: { name: 'download' } };
export const Edit: Story = { args: { name: 'edit' } };
export const Trash: Story = { args: { name: 'trash' } };
export const File: Story = { args: { name: 'file' } };
export const Smile: Story = { args: { name: 'smile' } };
export const Gif: Story = { args: { name: 'gif' } };
export const Send: Story = { args: { name: 'send' } };
export const Next: Story = { args: { name: 'next' } };
export const Calendar: Story = { args: { name: 'calendar' } };
export const Pin: Story = { args: { name: 'pin' } };
