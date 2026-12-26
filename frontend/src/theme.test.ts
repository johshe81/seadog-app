import { beforeEach, expect, it, vi } from 'vitest';
import { getTheme, setTheme } from './theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

it('defaults to system', () => {
  expect(getTheme()).toBe('system');
  localStorage.setItem('theme', 'neon');
  expect(getTheme()).toBe('system');
});

it('applies and remembers an explicit theme', () => {
  setTheme('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(getTheme()).toBe('dark');
});

it('going back to system clears the override', () => {
  setTheme('light');
  setTheme('system');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(localStorage.getItem('theme')).toBeNull();
});

it('still applies the theme when storage is blocked', () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  setTheme('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(getTheme()).toBe('system');
  blocked.mockRestore();
  vi.restoreAllMocks();
});
