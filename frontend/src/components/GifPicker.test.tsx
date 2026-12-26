import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeServer } from '../fakeServer';
import { GifPicker } from './GifPicker';

const gif = (title: string) => ({ url: `https://static.klipy.com/${title}.gif`, previewUrl: `https://static.klipy.com/${title}-sm.gif`, width: 200, height: 150, title });

let calls: ReturnType<typeof fakeServer>;
beforeEach(() => {
  calls = fakeServer({
    'GET /api/gifs?q=': { results: [gif('trending')] },
    'GET /api/gifs?q=happy%20cat': { results: [gif('cat')] },
    'GET /api/gifs?q=nothing': { results: [] },
    'GET /api/gifs?q=broken': new Response('{"detail":"GIF search failed."}', { status: 502 }),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// jsdom has no popover support, so toggles are dispatched by hand.
const toggle = (newState: 'open' | 'closed') =>
  fireEvent(document.querySelector('[popover]')!, Object.assign(new Event('toggle'), { newState }));

it('loads trending GIFs only once opened, and picks one', async () => {
  const onPick = vi.fn();
  render(<GifPicker onPick={onPick} />);
  expect(calls).toHaveLength(0);
  toggle('open');
  fireEvent.click(await screen.findByRole('button', { name: 'trending', hidden: true }));
  expect(onPick).toHaveBeenCalledWith(gif('trending'));
});

it('debounces searches and shows empty and error states', async () => {
  render(<GifPicker onPick={vi.fn()} />);
  toggle('open');
  await screen.findByRole('button', { name: 'trending', hidden: true });
  vi.useFakeTimers();
  const search = screen.getByRole('searchbox', { name: 'Search GIFs', hidden: true });
  fireEvent.change(search, { target: { value: 'happy' } });
  fireEvent.change(search, { target: { value: ' happy cat ' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(calls.map(c => c.path)).toEqual(['/api/gifs?q=', '/api/gifs?q=happy%20cat']);
  expect(screen.getByRole('button', { name: 'cat', hidden: true })).toBeTruthy();

  fireEvent.change(search, { target: { value: 'nothing' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText('No GIFs match.')).toBeTruthy();

  fireEvent.change(search, { target: { value: 'broken' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText('GIF search failed.')).toBeTruthy();
});

it('clears the search when closed', async () => {
  render(<GifPicker onPick={vi.fn()} />);
  toggle('open');
  const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search GIFs', hidden: true });
  fireEvent.change(search, { target: { value: 'cat' } });
  toggle('closed');
  expect(search.value).toBe('');
});
