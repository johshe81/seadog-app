import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dayLabel } from './dayLabel';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 4, 10, 9, 0));
});
afterEach(() => vi.useRealTimers());

it('labels today, yesterday, older days by weekday, day and month, and past years with the year', () => {
  expect(dayLabel(new Date(2026, 4, 10, 0, 1).toISOString())).toBe('Today');
  expect(dayLabel(new Date(2026, 4, 9, 23, 59).toISOString())).toBe('Yesterday');
  expect(dayLabel(new Date(2026, 4, 8, 12, 0).toISOString())).toBe('Fri 8 May');
  expect(dayLabel(new Date(2026, 0, 1, 12, 0).toISOString())).toBe('Thu 1 Jan');
  expect(dayLabel(new Date(2025, 10, 7, 10, 31).toISOString())).toBe('Fri 7 Nov 2025');
});
