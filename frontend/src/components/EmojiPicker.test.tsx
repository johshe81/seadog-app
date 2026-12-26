import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { EmojiPicker } from './EmojiPicker';

beforeEach(() => localStorage.clear());

// jsdom has no popover support, so toggles are dispatched by hand.
const toggle = (newState: 'open' | 'closed') =>
  fireEvent(document.querySelector('[popover]')!, Object.assign(new Event('toggle'), { newState }));

const open = async () => {
  toggle('open');
  return screen.findByRole('region', { name: 'Smileys & Emotion', hidden: true });
};

it('keeps picking without closing and lists recent picks first on the next open', async () => {
  const onPick = vi.fn();
  render(<EmojiPicker onPick={onPick} />);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'fire', hidden: true }));
  fireEvent.click(screen.getByRole('button', { name: 'thumbs up', hidden: true }));
  expect(onPick.mock.calls).toEqual([['🔥'], ['👍']]);
  expect(screen.queryByRole('region', { name: 'Recent', hidden: true })).toBeNull();

  toggle('closed');
  toggle('open');
  const recent = await screen.findByRole('region', { name: 'Recent', hidden: true });
  expect([...recent.querySelectorAll('button')].map(b => b.textContent)).toEqual(['👍', '🔥']);
});

it('preloads the emojis before the picker opens', async () => {
  render(<EmojiPicker onPick={vi.fn()} />);
  await screen.findByRole('navigation', { name: 'Emoji categories', hidden: true });
  toggle('open');
  expect(screen.getByRole('region', { name: 'Smileys & Emotion', hidden: true })).toBeTruthy();
});

it('searches by name across categories', async () => {
  render(<EmojiPicker onPick={vi.fn()} />);
  await open();
  const search = screen.getByRole('searchbox', { name: 'Search emojis', hidden: true });
  fireEvent.change(search, { target: { value: 'SAILBOAT' } });
  expect(screen.getByRole('region', { name: 'Results', hidden: true }).textContent).toContain('⛵');
  expect(screen.queryByRole('navigation', { hidden: true })).toBeNull();

  fireEvent.change(search, { target: { value: 'zzz nothing' } });
  expect(screen.getByText('No emojis match.')).toBeTruthy();
});
