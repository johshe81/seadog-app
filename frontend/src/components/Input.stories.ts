import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { Input } from './Input';

const meta = {
  component: Input,
  args: { 'aria-label': 'Email', placeholder: 'you@example.com', onChange: fn() },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const WithValue: Story = { args: { defaultValue: 'ada@example.com' } };
export const Disabled: Story = { args: { disabled: true } };

export const Typing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText('Email'), 'ada');
    await expect(args.onChange).toHaveBeenCalledTimes(3);
  },
};
