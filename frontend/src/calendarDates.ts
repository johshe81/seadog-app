export type CalendarView = 'day' | 'week' | 'month';
export type Answer = 'Pending' | 'Accepted' | 'Declined';
export type Guest = { id: string; name: string; answer: Answer };
export type RepeatUnit = 'Day' | 'Week' | 'Month' | 'Year';
/** Every `interval` units; `weekdays` (1 = Monday … 7 = Sunday) only for weeks, else the start's day. Ends on the date `until`
 * (yyyy-MM-dd, inclusive) or after `count` times; neither means never. */
export type Repeat = { unit: RepeatUnit; interval: number; weekdays?: number[] | null; until?: string | null; count?: number | null };
/** One occurrence: times are ISO strings, `startsAt`/`endsAt` this occurrence's and `firstStartsAt`/`firstEndsAt` the series'
 * first, which editing changes. `reminders` are the viewer's own, in minutes before the start. */
export type CalendarEvent = {
  id: string; ownerId: string; ownerName: string; title: string; description: string; address: string;
  startsAt: string; endsAt: string; guests: Guest[]; reminders: number[];
  repeat?: Repeat | null; firstStartsAt: string; firstEndsAt: string;
};
/** What creating or editing sends; `guests` are user ids, `timeZone` the IANA zone a repeat follows. */
export type EventDraft = Pick<CalendarEvent, 'title' | 'description' | 'address' | 'startsAt' | 'endsAt' | 'reminders'>
  & { guests: string[]; repeat: Repeat | null; timeZone: string };

/** Occurrences of one repeating event share an id. */
export const occurrenceKey = (e: CalendarEvent) => `${e.id}:${e.startsAt}`;

export const DEFAULT_REMINDERS = [1, 10, 60, 180, 1440];
export const SLOT_MINUTES = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const addMinutes = (d: Date, n: number) => new Date(d.getTime() + n * 60_000);
export const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime();

/** Weeks start on Monday. */
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));

const daysFrom = (start: Date, count: number) => Array.from({ length: count }, (_, i) => addDays(start, i));

/** Midnight of each day the view shows: one, Monday to Sunday, or the whole weeks covering the month. */
export function visibleDays(view: CalendarView, anchor: Date) {
  if (view === 'day') return [startOfDay(anchor)];
  if (view === 'week') return daysFrom(startOfWeek(anchor), 7);
  const start = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  const end = addDays(startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)), 7);
  return daysFrom(start, Math.round((end.getTime() - start.getTime()) / DAY_MS));
}

export function step(view: CalendarView, anchor: Date, by: 1 | -1) {
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + by, 1);
  return addDays(anchor, view === 'week' ? 7 * by : by);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** 1 = Monday … 7 = Sunday. */
export const isoWeekday = (d: Date) => (d.getDay() + 6) % 7 + 1;
const weekday = (d: Date) => WEEKDAYS[(d.getDay() + 6) % 7];
const short = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;

export function rangeLabel(view: CalendarView, anchor: Date) {
  const month = `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
  if (view === 'month') return month;
  if (view === 'day') return `${weekday(anchor)} ${anchor.getDate()} ${month}`;
  const [first, last] = [startOfWeek(anchor), addDays(startOfWeek(anchor), 6)];
  return `${short(first)} – ${short(last)} ${last.getFullYear()}`;
}

export const dayName = (d: Date) => `${weekday(d)} ${short(d)}`;

export const time = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function timeRange(startsAt: string, endsAt: string) {
  const [start, end] = [new Date(startsAt), new Date(endsAt)];
  return sameDay(start, end)
    ? `${dayName(start)}, ${time(start)} – ${time(end)}`
    : `${dayName(start)} ${time(start)} – ${dayName(end)} ${time(end)}`;
}

/** Short, for the grid: "12:30 – 15:00", with the end's day too when it ends on another day. */
export function shortTimeRange(startsAt: string, endsAt: string) {
  const [start, end] = [new Date(startsAt), new Date(endsAt)];
  return `${time(start)} – ${sameDay(start, end) ? '' : `${dayName(end)} `}${time(end)}`;
}

export const overlaps = (e: CalendarEvent, from: Date, to: Date) => new Date(e.startsAt) < to && new Date(e.endsAt) > from;

/** The events on `day`, clipped to it: `top` and `bottom` are minutes after midnight. */
export function daySegments(events: CalendarEvent[], day: Date) {
  const start = startOfDay(day);
  const end = addDays(start, 1);
  const minutes = (d: Date) => (Math.min(Math.max(d.getTime(), start.getTime()), end.getTime()) - start.getTime()) / 60_000;
  const segments = events.filter(e => overlaps(e, start, end))
    .map(event => ({ event, top: minutes(new Date(event.startsAt)), bottom: minutes(new Date(event.endsAt)), lane: 0, lanes: 1 }))
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  // Events that overlap, directly or through others, share the column width; each takes the leftmost free lane.
  let laneEnds: number[] = [];
  let group: typeof segments = [];
  for (const s of segments) {
    if (laneEnds.every(e => e <= s.top)) [laneEnds, group] = [[], []];
    const free = laneEnds.findIndex(e => e <= s.top);
    s.lane = free < 0 ? laneEnds.length : free;
    laneEnds[s.lane] = Math.max(s.bottom, s.top + SLOT_MINUTES / 2);
    group.push(s);
    for (const g of group) g.lanes = laneEnds.length;
  }
  return segments;
}

/** The value a `date` input takes, in local time. */
export const toDateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Every quarter of an hour, as the time picker offers them. */
export const QUARTER_HOURS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String(i % 4 * 15).padStart(2, '0')}`);

export const TIME_PATTERN = '([01]?[0-9]|2[0-3]):([0-5][0-9])';
const TIME = new RegExp(`^${TIME_PATTERN}$`);

/** Minutes after midnight of a typed "H:MM" or "HH:MM"; null for anything else. */
export function parseTime(value: string) {
  const match = TIME.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** The local moment of a `date` input value and a typed time; null if either isn't valid. */
export function combine(date: string, timeOfDay: string) {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const minutes = parseTime(timeOfDay);
  return day && minutes !== null ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 0, minutes) : null;
}

export const mapsUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export const reminderLabel = (minutes: number) =>
  minutes === 0 ? 'At the start'
    : minutes % 1440 === 0 ? plural(minutes / 1440, 'day')
      : minutes % 60 === 0 ? plural(minutes / 60, 'hour')
        : plural(minutes, 'minute');

const UNIT_NAMES: Record<RepeatUnit, string> = { Day: 'day', Week: 'week', Month: 'month', Year: 'year' };

export const unitLabel = (unit: RepeatUnit, n: number) => n === 1 ? UNIT_NAMES[unit] : `${UNIT_NAMES[unit]}s`;

/** Like "Every 2 weeks on Mon, Wed, until 31 Dec 2026". */
export function repeatLabel(repeat: Repeat) {
  const every = repeat.interval === 1 ? `Every ${unitLabel(repeat.unit, 1)}` : `Every ${repeat.interval} ${unitLabel(repeat.unit, repeat.interval)}`;
  const days = repeat.unit === 'Week' && repeat.weekdays?.length ? ` on ${repeat.weekdays.map(d => WEEKDAYS[d - 1]).join(', ')}` : '';
  const [y, m, d] = (repeat.until ?? '').split('-').map(Number);
  const ends = repeat.until ? `, until ${d} ${MONTHS[m - 1].slice(0, 3)} ${y}` : repeat.count ? `, ${plural(repeat.count, 'time')}` : '';
  return every + days + ends;
}

/** The suggestions as ranked, then any other chosen reminders, soonest first. */
export const reminderChoices = (suggested: number[], chosen: number[]) =>
  [...suggested, ...chosen.filter(m => !suggested.includes(m)).sort((a, b) => a - b)];

/** Undefined for the organizer. */
export const answerOf = (e: CalendarEvent, userId: string) => e.guests.find(g => g.id === userId)?.answer;
