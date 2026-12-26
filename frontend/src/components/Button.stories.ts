import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from './Button';

const meta = {
  component: Button,
  args: { children: 'Send', onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};
export const Small: Story = { args: { variant: 'small', children: 'New chat' } };
export const Link: Story = { args: { variant: 'link', children: 'Log out' } };
export const Icon: Story = { args: { variant: 'icon', icon: 'back', children: undefined, 'aria-label': 'Back' } };
export const Active: Story = { args: { variant: 'icon', icon: 'pause', children: undefined, 'aria-label': 'Pause', active: true } };
export const WithIconRight: Story = { args: { variant: 'link', text: 'Ada Lovelace', icon: 'hamburger', iconPosition: 'right' } };
export const Disabled: Story = { args: { disabled: true } };
export const Loading: Story = { args: { loading: true } };
