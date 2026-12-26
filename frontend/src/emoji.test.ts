import { beforeEach, expect, it } from 'vitest';
import { emojify, loadEmojis, recentEmojis, rememberEmoji, searchEmojis } from './emoji';

beforeEach(() => localStorage.clear());

it('turns standalone smileys into emojis', () => {
  expect(emojify(':) hi :D')).toBe('🙂 hi 😀');
  expect(emojify('love you <3\n;)')).toBe('love you ❤️\n😉');
});

it('leaves smileys inside words and links alone', () => {
  expect(emojify('see http://x.dog :)')).toBe('see http://x.dog 🙂');
  expect(emojify('a:) (b:D) :)x')).toBe('a:) (b:D) :)x');
});

it('puts the latest picked emojis first, without duplicates, capped at 14', () => {
  rememberEmoji('🔥');
  rememberEmoji('👍');
  rememberEmoji('🔥');
  expect(recentEmojis()).toEqual(['🔥', '👍']);
  for (let i = 0; i < 30; i++) rememberEmoji(String(i));
  expect(recentEmojis()).toHaveLength(14);
});

it('ignores corrupt stored recents', () => {
  localStorage.setItem('recentEmojis', '{bad');
  expect(recentEmojis()).toEqual([]);
});

it('loads every category, without emojis too new for most fonts', async () => {
  const groups = await loadEmojis();
  expect(groups.map(g => g.name)).toContain('Flags');
  expect(groups.flatMap(g => g.emojis).length).toBeGreaterThan(1800);
  expect(searchEmojis(groups, 'face with bags under eyes')).toEqual([]);
});

it('loads the emojis once and shares them', () => {
  expect(loadEmojis()).toBe(loadEmojis());
});

it('matches every search word anywhere in the name', async () => {
  const groups = await loadEmojis();
  expect(searchEmojis(groups, 'HEART red').map(e => e.emoji)).toContain('❤️');
  expect(searchEmojis(groups, '  ')).toHaveLength(groups.flatMap(g => g.emojis).length);
});
