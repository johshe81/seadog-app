import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { UploadProgress } from './UploadProgress';

const meta = {
  component: UploadProgress,
  args: { done: 0, total: 1, photos: true },
} satisfies Meta<typeof UploadProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePhoto: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Sending photo…');
  },
};
export const OneFile: Story = {
  args: { photos: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Sending file…');
  },
};
export const PhotosPartway: Story = {
  args: { done: 2, total: 5 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Sending 3 of 5 photos…');
  },
};
export const FilesPartway: Story = {
  args: { done: 1, total: 3, photos: false },
};
