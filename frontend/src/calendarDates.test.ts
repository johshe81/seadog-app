import { describe, expect, it } from 'vitest';
import { answerOf, combine, isoWeekday, occurrenceKey, repeatLabel, daySegments, mapsUrl, parseTime, QUARTER_HOURS, rangeLabel, reminderChoices, reminderLabel, shortTimeRange, step, timeRange, toDateInput, visibleDays, type CalendarEvent } from './calendarDates';

const event = (startsAt: Date, endsAt: Date, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1', ownerId: 'me', ownerName: 'Me', title: 'Lunch', description: '', address: '', startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
  guests: [], reminders: [], firstStartsAt: startsAt.toISOString(), firstEndsAt: endsAt.toISOString(), ...extra,
});

// Saturday 28 November 2026, local time.
const sat = new Date(2026, 10, 28, 15, 20);

describe('visibleDays', () => {
  it('shows the day', () => expect(visibleDays('day', sat)).toEqual([new Date(2026, 10, 28)]));

  it('shows the week from Monday', () => {
    const days = visibleDays('week', sat);
    expect(days.map(d => d.getDate())).toEqual([23, 24, 25, 26, 27, 28, 29]);
    expect(visibleDays('week', new Date(2026, 10, 29))[0]).toEqual(new Date(2026, 10, 23));
  });

  it('shows whole weeks covering the month', () => {
    const days = visibleDays('month', sat);
    expect(days[0]).toEqual(new Date(2026, 9, 26));
    expect(days[days.length - 1]).toEqual(new Date(2026, 11, 6));
    expect(days).toHaveLength(42);
    expect(visibleDays('month', new Date(2027, 1, 10))).toHaveLength(28);
  });
});

it('steps by a day, a week or a month', () => {
  expect(step('day', sat, 1).getDate()).toBe(29);
  expect(step('week', sat, -1).getDate()).toBe(21);
  expect(step('month', sat, 1)).toEqual(new Date(2026, 11, 1));
  expect(step('month', new Date(2026, 0, 31), -1)).toEqual(new Date(2025, 11, 1));
});

it('labels the range', () => {
  expect(rangeLabel('day', sat)).toBe('Sat 28 November 2026');
  expect(rangeLabel('week', sat)).toBe('23 Nov – 29 Nov 2026');
  expect(rangeLabel('month', sat)).toBe('November 2026');
});

it('formats a time range on one or several days', () => {
  expect(timeRange(new Date(2026, 10, 28, 9, 0).toISOString(), new Date(2026, 10, 28, 9, 30).toISOString())).toBe('Sat 28 Nov, 09:00 – 09:30');
  expect(timeRange(new Date(2026, 10, 28, 22, 0).toISOString(), new Date(2026, 10, 29, 1, 0).toISOString())).toBe('Sat 28 Nov 22:00 – Sun 29 Nov 01:00');
});

it('shortens a time range for the grid, naming the end day only when it differs', () => {
  expect(shortTimeRange(new Date(2026, 10, 28, 12, 30).toISOString(), new Date(2026, 10, 28, 15).toISOString())).toBe('12:30 – 15:00');
  expect(shortTimeRange(new Date(2026, 10, 28, 22).toISOString(), new Date(2026, 10, 29, 1).toISOString())).toBe('22:00 – Sun 29 Nov 01:00');
});

it('clips events to the day they show on', () => {
  const late = event(new Date(2026, 10, 27, 23, 0), new Date(2026, 10, 28, 1, 30));
  const lunch = event(new Date(2026, 10, 28, 12, 0), new Date(2026, 10, 28, 13, 0));
  const tomorrow = event(new Date(2026, 10, 29, 0, 0), new Date(2026, 10, 29, 1, 0));

  expect(daySegments([lunch, late, tomorrow], sat)).toEqual([{ event: late, top: 0, bottom: 90, lane: 0, lanes: 1 }, { event: lunch, top: 720, bottom: 780, lane: 0, lanes: 1 }]);
});

it('puts events that overlap next to each other', () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 28, h, m);
  const a = event(at(9), at(11));
  const b = event(at(9, 30), at(10));
  const c = event(at(10), at(10, 30));
  const d = event(at(10, 30), at(11));
  const brief = event(at(12), at(12));
  const afterBrief = event(at(12, 10), at(13));
  const alone = event(at(14), at(15));

  const lanes = daySegments([alone, d, c, b, a, afterBrief, brief], sat).map(s => [s.lane, s.lanes]);
  expect(lanes).toEqual([[0, 2], [1, 2], [1, 2], [1, 2], [0, 2], [1, 2], [0, 1]]);
});

it('fills date inputs in local time', () => expect(toDateInput(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));

it('offers every quarter of an hour', () => {
  expect(QUARTER_HOURS).toHaveLength(96);
  expect([QUARTER_HOURS[0], QUARTER_HOURS[1], QUARTER_HOURS[37], QUARTER_HOURS[95]]).toEqual(['00:00', '00:15', '09:15', '23:45']);
});

it('reads typed times', () => {
  expect(['09:30', '9:30', ' 23:59 ', '0:00'].map(parseTime)).toEqual([570, 570, 1439, 0]);
  expect(['24:00', '9:5', '9.30', '', '09:60', 'noon'].map(parseTime)).toEqual([null, null, null, null, null, null]);
});

it('combines a date and a time into a local moment', () => {
  expect(combine('2026-11-28', '7:05')).toEqual(new Date(2026, 10, 28, 7, 5));
  expect(combine('', '07:05')).toBeNull();
  expect(combine('2026-11-28', '7')).toBeNull();
});

it('links addresses to Google Maps', () =>
  expect(mapsUrl('Main St 1, Åre & co')).toBe('https://www.google.com/maps/search/?api=1&query=Main%20St%201%2C%20%C3%85re%20%26%20co'));

it('labels reminders', () => {
  expect([0, 1, 10, 60, 90, 180, 1440, 2880].map(reminderLabel)).toEqual(['At the start', '1 minute', '10 minutes', '1 hour', '90 minutes', '3 hours', '1 day', '2 days']);
});

it('offers the suggestions first, then other chosen reminders', () => {
  expect(reminderChoices([20, 1, 10, 60, 180], [10, 2880, 5])).toEqual([20, 1, 10, 60, 180, 5, 2880]);
});

it('finds a guest’s answer', () => {
  const e = event(sat, sat, { guests: [{ id: 'ann', name: 'Ann', answer: 'Accepted' }] });
  expect(answerOf(e, 'ann')).toBe('Accepted');
  expect(answerOf(e, 'me')).toBeUndefined();
});

it('describes a repeat', () => {
  expect(repeatLabel({ unit: 'Day', interval: 1 })).toBe('Every day');
  expect(repeatLabel({ unit: 'Month', interval: 3, count: 4 })).toBe('Every 3 months, 4 times');
  expect(repeatLabel({ unit: 'Week', interval: 2, weekdays: [1, 3], until: '2026-12-31' })).toBe('Every 2 weeks on Mon, Wed, until 31 Dec 2026');
  expect(repeatLabel({ unit: 'Year', interval: 1, count: 1 })).toBe('Every year, 1 time');
});

it('numbers weekdays from Monday and tells occurrences apart', () => {
  expect([isoWeekday(new Date(2026, 10, 23)), isoWeekday(new Date(2026, 10, 29))]).toEqual([1, 7]);
  expect(occurrenceKey(event(sat, sat))).toBe(`e1:${sat.toISOString()}`);
});
