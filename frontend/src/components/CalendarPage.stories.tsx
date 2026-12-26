import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import type { CalendarEvent } from '../calendarDates';
import { CalendarPage } from './CalendarPage';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString();
const event = (id: string, title: string, startsAt: string, endsAt: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id, ownerId: 'me', ownerName: 'Me', title, description: '', address: '', startsAt, endsAt, guests: [], reminders: [],
  firstStartsAt: startsAt, firstEndsAt: endsAt, ...extra,
});

const events = [
  event('e1', 'Standup', at(26, 9), at(26, 9, 30)),
  event('e2', 'Lunch with Ada', at(28, 12), at(28, 13), { guests: [{ id: 'ada', name: 'Ada', answer: 'Accepted' }] }),
  event('e3', 'Board games', at(28, 18), at(28, 21), { ownerId: 'ada', ownerName: 'Ada', guests: [{ id: 'me', name: 'Me', answer: 'Pending' }] }),
  event('e4', 'Night train', at(29, 22), at(30, 6)),
];

const meta = {
  component: CalendarPage,
  parameters: { layout: 'fullscreen' },
  decorators: [Story => <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', padding: '1rem', boxSizing: 'border-box' }}><Story /></div>],
  args: {
    view: 'week',
    anchor: new Date(2026, 10, 28, 15),
    today: new Date(2026, 10, 28, 15),
    events,
    meId: 'me',
    onView: fn(), onStep: fn(), onToday: fn(), onCreate: fn(), onSlot: fn(), onDay: fn(), onEvent: fn(), onBack: fn(),
  },
} satisfies Meta<typeof CalendarPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Week: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('heading', { name: '23 Nov – 29 Nov 2026' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: /Lunch with Ada/ }));
    await expect(args.onEvent).toHaveBeenCalledWith(events[1]);
    await userEvent.click(canvas.getByRole('button', { name: 'Book Thu 26 Nov 14:30' }));
    await expect(args.onSlot).toHaveBeenCalledWith(new Date(2026, 10, 26, 14, 30));
  },
};

export const UnansweredOrDeclinedInviteIsADraft: Story = {
  args: { events: [...events, event('e5', 'Book club', at(27, 18), at(27, 20), { ownerId: 'ada', ownerName: 'Ada', guests: [{ id: 'me', name: 'Me', answer: 'Declined' }] })] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /Board games \(invite, not answered\)/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Book club \(declined\)/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /^Lunch with Ada ?\d\d:\d\d – \d\d:\d\d$/ })).toBeVisible();
  },
};

export const TitleThenTime: Story = {
  play: async ({ canvas }) => {
    const lunch = canvas.getByRole('button', { name: /Lunch with Ada/ });
    await expect(lunch.textContent).toMatch(/^Lunch with Ada\d\d:\d\d – \d\d:\d\d$/);
    await expect(lunch.lastElementChild!.getBoundingClientRect().top).toBeGreaterThan(lunch.firstElementChild!.getBoundingClientRect().top);
    await expect(canvas.getAllByRole('button', { name: /Night train/ })[0].textContent).toMatch(/– Mon 30 Nov \d\d:\d\d$/);
  },
};

export const Day: Story = {
  args: { view: 'day' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Sat 28 November 2026' })).toBeVisible();
    await expect(canvas.getAllByRole('group', { name: /Nov$/ })).toHaveLength(1);
    await expect(canvas.queryByRole('button', { name: /Standup/ })).toBeNull();
  },
};

export const Month: Story = {
  args: { view: 'month' },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'November 2026' })).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: /Night train/ })).toHaveLength(2);
    const sunday = canvas.getByRole('button', { name: 'Show Sun 29 Nov' }).getBoundingClientRect();
    await expect(sunday.bottom).toBeLessThanOrEqual(canvas.getAllByRole('button', { name: /Night train/ })[0].getBoundingClientRect().top);
    await userEvent.click(canvas.getByRole('button', { name: 'Show Fri 27 Nov' }));
    await expect(args.onDay).toHaveBeenCalledWith(new Date(2026, 10, 27));
  },
};

export const BusyDayInMonth: Story = {
  args: {
    view: 'month',
    events: [8, 10, 12, 14, 16].map(h => event(`b${h}`, `Meeting ${h}`, at(25, h), at(25, h + 1))),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('+2 more')).toBeVisible();
  },
};

export const Navigating: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Previous week' }));
    await expect(args.onStep).toHaveBeenCalledWith(-1);
    await userEvent.click(canvas.getByRole('button', { name: 'Next week' }));
    await expect(args.onStep).toHaveBeenCalledWith(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Today' }));
    await expect(args.onToday).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole('button', { name: 'Month' }));
    await expect(args.onView).toHaveBeenCalledWith('month');
    await userEvent.click(canvas.getByRole('button', { name: 'Create event' }));
    await expect(args.onCreate).toHaveBeenCalledOnce();
  },
};

export const Loading: Story = {
  args: { events: undefined },
};

export const Failed: Story = {
  args: { events: undefined, error: 'Request failed (500)' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Request failed (500)');
  },
};

export const LateEvening: Story = {
  args: { events: [event('late', 'Night swim', at(27, 23, 30), at(28, 0))] },
  play: async ({ canvas }) => {
    const top = (name: RegExp) => canvas.getByRole('button', { name }).getBoundingClientRect().top;
    await expect(top(/Night swim/)).toBe(top(/Book Fri 27 Nov 23:30/));
  },
};

export const SameTime: Story = {
  args: {
    view: 'day',
    events: [event('s1', 'Dentist', at(28, 10), at(28, 11)), event('s2', 'Call with Ada', at(28, 10, 30), at(28, 11, 30))],
  },
  play: async ({ canvas }) => {
    const [dentist, call] = [/Dentist/, /Call with Ada/].map(name => canvas.getByRole('button', { name }).getBoundingClientRect());
    await expect(call.left).toBeGreaterThanOrEqual(dentist.right);
    await expect(call.width).toBeCloseTo(dentist.width);
  },
};
