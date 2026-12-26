import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CalendarPage } from './CalendarPage';

afterEach(() => { vi.useRealTimers(); });

it('moves the now line along as the minutes pass', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 28, 15, 0, 30));
  const noop = () => {};
  render(<CalendarPage view="day" anchor={new Date(2026, 10, 28)} events={[]} meId="me"
    onView={noop} onStep={noop} onToday={noop} onCreate={noop} onSlot={noop} onDay={noop} onEvent={noop} onBack={noop} />);
  expect(screen.getByRole('separator', { name: 'Now, 15:00' })).toBeTruthy();

  act(() => { vi.advanceTimersByTime(60_000); });
  expect(screen.getByRole('separator', { name: 'Now, 15:01' })).toBeTruthy();
});
