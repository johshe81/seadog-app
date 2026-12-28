import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { ImageAttachment } from './ImageAttachment';

const shade = (fill: string, width = 1200, height = 800) =>
  'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>`);
const photo = shade('#9e9e9e');

const meta = {
  component: ImageAttachment,
  args: { src: photo, onDownload: fn(async () => true) },
} satisfies Meta<typeof ImageAttachment>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Thumbnail: Story = {};
export const Opened: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open photo' }));
    const dialog = canvas.getByRole('dialog', { name: 'Photo' });
    await expect(dialog).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Download photo' }));
    await expect(args.onDownload).toHaveBeenCalledWith(0);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeVisible());
  },
};
export const Stack: Story = {
  // A small first photo in front of much larger ones: those behind still take the front one's size.
  args: { src: shade('#9e9e9e', 400, 300), others: [shade('#6e6e6e', 1600, 2400), shade('#4a4a4a', 3000, 2000), shade('#2e2e2e')] },
};
export const Gallery: Story = {
  args: Stack.args,
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open 4 photos' }));
    const dialog = canvas.getByRole('dialog', { name: 'Photo 1 of 4' });
    await expect(dialog).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Next photo' }));
    await expect(canvas.getByRole('dialog', { name: 'Photo 2 of 4' })).toBeVisible();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect(canvas.getByRole('dialog', { name: 'Photo 4 of 4' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Download photo' }));
    await expect(args.onDownload).toHaveBeenCalledWith(3);
  },
};
