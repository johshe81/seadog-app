import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { AudioPlayer } from './AudioPlayer';
import { toneWav } from './toneWav';

const meta = {
  component: AudioPlayer,
  args: { src: toneWav(30), title: 'Audio from Anna', playing: false, onPlayingChange: fn(), onClose: fn() },
  render: function Render(args) {
    const [, updateArgs] = useArgs();
    return <AudioPlayer {...args} onPlayingChange={playing => { args.onPlayingChange(playing); updateArgs({ playing }); }} />;
  },
} satisfies Meta<typeof AudioPlayer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const LongTitle: Story = { args: { title: 'Recording of the quarterly harbour master committee meeting, part two.m4a' } };
export const Skipping: Story = {
  play: async ({ canvas }) => {
    const position = canvas.getByRole('slider', { name: 'Position' });
    await waitFor(() => expect(position).toHaveAttribute('max', '30'));
    canvas.getByRole('button', { name: 'Forward 10 seconds' }).click();
    await waitFor(() => expect(position).toHaveAttribute('aria-valuetext', '0:10 of 0:30'));
    await expect(canvas.getByText('0:10')).toBeVisible();
    await expect(canvas.getByText('0:30')).toBeVisible();
    canvas.getByRole('button', { name: 'Back 10 seconds' }).click();
    await waitFor(() => expect(position).toHaveAttribute('aria-valuetext', '0:00 of 0:30'));
  },
};
export const Closing: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Close player' }));
    await expect(args.onClose).toHaveBeenCalled();
  },
};
