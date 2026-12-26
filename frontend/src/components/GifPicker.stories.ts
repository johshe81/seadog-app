import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { GifPicker } from './GifPicker';

const swatch = (fill: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><rect width="200" height="150" fill="${fill}"/></svg>`);
const results = ['#bdbdbd', '#8a8a8a', '#5a5a5a', '#2e2e2e'].map((fill, i) => ({ url: swatch(fill), previewUrl: swatch(fill), width: 200, height: 150, title: `GIF ${i + 1}` }));

const stubSearch = (respond: (q: string) => Response) => () => {
  const real = window.fetch;
  window.fetch = async input => respond(new URL(String(input), location.href).searchParams.get('q') ?? '');
  return () => { window.fetch = real; };
};

const meta = {
  component: GifPicker,
  args: { onPick: fn() },
  beforeEach: stubSearch(q => new Response(JSON.stringify({ results: q === 'nothing' ? [] : results }))),
} satisfies Meta<typeof GifPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Picking: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send a GIF' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'GIF 2' }));
    await expect(args.onPick).toHaveBeenCalledWith(results[1]);
  },
};

export const NoMatches: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send a GIF' }));
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search GIFs' }), 'nothing');
    await expect(await canvas.findByText('No GIFs match.')).toBeVisible();
  },
};

export const SearchFails: Story = {
  beforeEach: stubSearch(() => new Response('{"detail":"GIF search isn\'t set up."}', { status: 503 })),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send a GIF' }));
    await expect(await canvas.findByText("GIF search isn't set up.")).toBeVisible();
  },
};

export const Disabled: Story = {
  args: { disabled: true },
};
