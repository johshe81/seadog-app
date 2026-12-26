import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LinkPreview } from './LinkPreview';

const image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#5a5a5a"/></svg>');

const meta = {
  component: LinkPreview,
  args: { url: 'https://sea.dog/blog/launch', title: 'SeaDog is out: chat that stays between you', image },
  decorators: [Story => <div style={{ maxWidth: '24rem' }}><Story /></div>],
} satisfies Meta<typeof LinkPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithImage: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('link', { name: args.title! })).toHaveAttribute('href', args.url);
  },
};

export const TitleOnly: Story = { args: { title: 'A page without an image', image: undefined } };

export const ImageOnly: Story = {
  args: { title: null },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('link', { name: args.url })).toBeVisible();
  },
};
