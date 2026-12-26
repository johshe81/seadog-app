import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { AudioClip } from './AudioClip';
import { toneWav } from './toneWav';

const meta = {
  component: AudioClip,
  args: { src: toneWav(75), onToggle: fn() },
} satisfies Meta<typeof AudioClip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await waitFor(() => expect(canvas.getByText('1:15')).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: 'Play audio' }));
    await expect(args.onToggle).toHaveBeenCalled();
  },
};
export const Playing: Story = { args: { playing: true } };
