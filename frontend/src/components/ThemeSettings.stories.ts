import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { ThemeSettings } from './ThemeSettings';

const meta = {
  component: ThemeSettings,
  args: { theme: 'system', onChange: fn() },
} satisfies Meta<typeof ThemeSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const System: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'Dark' }));
    await expect(args.onChange).toHaveBeenCalledWith('dark');
  },
};
export const Light: Story = { args: { theme: 'light' } };
export const Dark: Story = { args: { theme: 'dark' } };
