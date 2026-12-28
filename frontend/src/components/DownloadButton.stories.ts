import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { DownloadButton } from './DownloadButton';

const meta = {
  component: DownloadButton,
  args: { label: 'Download file', onDownload: fn(async () => {}) },
} satisfies Meta<typeof DownloadButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Download file' }));
    await expect(args.onDownload).toHaveBeenCalledOnce();
  },
};
export const Downloading: Story = {
  args: { onDownload: fn(() => new Promise(() => {})) },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Download file' });
    await userEvent.dblClick(button);
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(args.onDownload).toHaveBeenCalledOnce();
  },
};
