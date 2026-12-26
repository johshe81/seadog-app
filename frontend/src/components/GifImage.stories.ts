import type { Meta, StoryObj } from '@storybook/react-vite';
import { GifImage } from './GifImage';

const frame = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><rect width="200" height="150" fill="#9e9e9e"/></svg>');

const meta = {
  component: GifImage,
  args: { src: frame, width: 200, height: 150, alt: 'Party' },
} satisfies Meta<typeof GifImage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playing: Story = {};

export const Paused: Story = { args: { paused: true } };
