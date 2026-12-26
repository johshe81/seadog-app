import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Me } from './api';
import { CalendarPane } from './Calendar';
import type { CalendarEvent } from './calendarDates';
import { fakeServer } from './fakeServer';

const me: Me = { id: 'me', email: 'me@sea.dog', role: 'user', pendingInvites: 0, friends: [{ id: 'ann', email: 'ann@sea.dog', name: 'Ann' }] };
const local = (day: number, hour = 0, minute = 0) => new Date(2026, 10, day, hour, minute);
const range = (from: Date, to: Date) => `GET /api/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
const thisWeek = range(local(23), local(30));

const event = (id: string, title: string, start: Date, extra: Partial<CalendarEvent> = {}): CalendarEvent => {
  const [startsAt, endsAt] = [start.toISOString(), new Date(start.getTime() + 3_600_000).toISOString()];
  return { id, ownerId: 'me', ownerName: 'Me', title, description: '', address: '', startsAt, endsAt, guests: [], reminders: [], firstStartsAt: startsAt, firstEndsAt: endsAt, ...extra };
};
const lunch = event('e1', 'Lunch', local(26, 12), { guests: [{ id: 'ann', name: 'Ann', answer: 'Accepted' }], reminders: [10] });
const party = event('e2', 'Party', local(28, 20), { ownerId: 'ann', ownerName: 'Ann', address: 'Main St 1', guests: [{ id: 'me', name: 'Me', answer: 'Pending' }] });

const onAnswered = vi.fn();
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const value = (label: string) => (dialog().getByLabelText(label) as HTMLInputElement).value;

beforeEach(() => {
  localStorage.clear();
  onAnswered.mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(local(28, 15));
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const serve = (routes: Record<string, unknown> = {}) => fakeServer({ [thisWeek]: [lunch, party], 'GET /api/events/reminders': [20, 1, 10, 60, 180], ...routes });
const dialog = () => within(screen.getByRole('dialog', { hidden: true }));
const eventButton = (title: RegExp) => screen.getByRole('button', { name: title });

it('shows this week with my events, and an unanswered invite as a draft', async () => {
  serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);

  expect(await screen.findByRole('button', { name: /Lunch/ })).toBeTruthy();
  expect(screen.getByRole('heading', { name: '23 Nov – 29 Nov 2026' })).toBeTruthy();
  expect(eventButton(/Party/).textContent).toContain('(invite, not answered)');
  expect(eventButton(/Lunch/).textContent).not.toContain('not answered');
});

it('marks now with a line across today only', async () => {
  serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);

  const line = await screen.findByRole('separator', { name: 'Now, 15:00' });
  expect(screen.getAllByRole('separator', { name: /^Now/ })).toHaveLength(1);
  expect(within(screen.getByRole('group', { name: 'Sat 28 Nov' })).getByRole('separator')).toBe(line);
  expect(line.style.getPropertyValue('--at')).toBe('30');
});

it('steps through weeks, days and months, loading each range', async () => {
  const nextWeek = range(local(30), new Date(2026, 11, 7));
  const saturday = range(new Date(2026, 11, 5), new Date(2026, 11, 6));
  const december = range(local(30), new Date(2027, 0, 4));
  const november = range(new Date(2026, 9, 26), new Date(2026, 11, 7));
  const calls = serve({ [nextWeek]: [], [saturday]: [], [december]: [], [november]: [party], [range(local(28), local(29))]: [party] });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  expect(screen.getByRole('heading', { name: '30 Nov – 6 Dec 2026' })).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('button', { name: /Lunch/ })).toBeNull());

  fireEvent.click(screen.getByRole('button', { name: 'Day' }));
  expect(screen.getByRole('heading', { name: 'Sat 5 December 2026' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Month' }));
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Show Sat 28 Nov' }));
  expect(screen.getByRole('heading', { name: 'Sat 28 November 2026' })).toBeTruthy();
  expect(await screen.findByRole('button', { name: /Party/ })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Week' }));
  fireEvent.click(screen.getByRole('button', { name: 'Today' }));
  expect(screen.getByRole('heading', { name: '23 Nov – 29 Nov 2026' })).toBeTruthy();

  await waitFor(() => expect(calls.filter(c => c.path.startsWith('/api/events?')).map(c => `GET ${c.path}`))
    .toEqual(expect.arrayContaining([thisWeek, nextWeek, saturday, december, november, range(local(28), local(29))])));
});

const swipe = (el: Element, dx: number, dy = 0) => {
  fireEvent.touchStart(el, { touches: [{ clientX: 200, clientY: 200 }] });
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: 200 + dx, clientY: 200 + dy }] });
};

it('swipes left to the next and right to the previous day, week or month', async () => {
  serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  const grid = () => screen.getAllByRole('group').find(g => g.getAttribute('aria-label') !== 'View')!;

  swipe(grid(), -80);
  expect(screen.getByRole('heading', { name: '30 Nov – 6 Dec 2026' })).toBeTruthy();
  swipe(grid(), 80);
  swipe(grid(), 80);
  expect(screen.getByRole('heading', { name: '16 Nov – 22 Nov 2026' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Day' }));
  swipe(grid(), -80);
  expect(screen.getByRole('heading', { name: 'Sun 22 November 2026' })).toBeTruthy();
  swipe(grid(), 80);
  expect(screen.getByRole('heading', { name: 'Sat 21 November 2026' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Month' }));
  swipe(screen.getByRole('button', { name: 'Show Sat 21 Nov' }), -80);
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy();
  swipe(screen.getByRole('button', { name: 'Show Tue 1 Dec' }), 80);
  expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy();
});

it('ignores short, mostly vertical and multi-finger swipes', async () => {
  serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  const grid = screen.getByRole('group', { name: 'Sat 28 Nov' });

  swipe(grid, -30);
  swipe(grid, -80, 60);
  fireEvent.touchStart(grid, { touches: [{ clientX: 200, clientY: 200 }, { clientX: 300, clientY: 200 }] });
  fireEvent.touchEnd(grid, { changedTouches: [{ clientX: 100, clientY: 200 }] });
  expect(screen.getByRole('heading', { name: '23 Nov – 29 Nov 2026' })).toBeTruthy();
});

it('drags the grid and title along with a sideways swipe, with the range it’s heading for beside them', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  serve();
  const { container } = render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  const column = screen.getByRole('group', { name: 'Sat 28 Nov' });
  const track = container.querySelector<HTMLElement>('[aria-busy]')!.parentElement!;
  const title = screen.getByRole('heading', { name: '23 Nov – 29 Nov 2026' }).firstElementChild as HTMLElement;
  const peek = () => container.querySelector('[inert]');
  const move = (clientX: number, clientY = 205) => fireEvent.touchMove(column, { touches: [{ clientX, clientY }] });
  const end = (clientX: number, clientY = 205) => fireEvent.touchEnd(column, { changedTouches: [{ clientX, clientY }] });

  fireEvent.touchStart(column, { touches: [{ clientX: 200, clientY: 200 }] });
  move(140);
  expect([track.style.translate, title.style.translate]).toEqual(['-15%', '-15%']);
  expect(within(peek() as HTMLElement).getByRole('group', { name: 'Mon 30 Nov', hidden: true })).toBeTruthy();
  expect(title.textContent).toBe('23 Nov – 29 Nov 202630 Nov – 6 Dec 2026');
  move(260);
  expect(track.style.translate).toBe('15%');
  expect(within(peek() as HTMLElement).getByRole('group', { name: 'Sun 22 Nov', hidden: true })).toBeTruthy();
  move(230);
  end(230);
  expect([track.style.translate, title.style.translate]).toEqual(['', '']);
  expect(peek()).toBeNull();
  expect(screen.getByRole('heading', { name: '23 Nov – 29 Nov 2026' })).toBeTruthy();

  fireEvent.touchStart(column, { touches: [{ clientX: 200, clientY: 200 }] });
  move(205, 240);
  move(100, 240);
  expect(track.style.translate).toBe('');
  expect(peek()).toBeNull();
  end(100, 240);
  expect(screen.getByRole('heading', { name: '23 Nov – 29 Nov 2026' })).toBeTruthy();

  fireEvent.touchStart(column, { touches: [{ clientX: 200, clientY: 200 }] });
  move(120, 210);
  end(120, 210);
  expect(track.style.translate).toBe('');
  expect(peek()).toBeNull();
  expect(screen.getByRole('heading', { name: '30 Nov – 6 Dec 2026' })).toBeTruthy();
});

it('preloads the ranges before and after, so a swipe drags them in with their events', async () => {
  const dinner = event('e3', 'Dinner', local(30, 19));
  const brunch = event('e4', 'Brunch', local(22, 11));
  serve({ [range(local(30), new Date(2026, 11, 7))]: [dinner], [range(local(16), local(23))]: [brunch] });
  const { container } = render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });
  const column = screen.getByRole('group', { name: 'Sat 28 Nov' });
  const peek = () => within(container.querySelector('[inert]') as HTMLElement);

  fireEvent.touchStart(column, { touches: [{ clientX: 200, clientY: 200 }] });
  fireEvent.touchMove(column, { touches: [{ clientX: 140, clientY: 200 }] });
  expect(await peek().findByRole('button', { name: /Dinner/, hidden: true })).toBeTruthy();
  fireEvent.touchMove(column, { touches: [{ clientX: 260, clientY: 200 }] });
  expect(peek().getByRole('button', { name: /Brunch/, hidden: true })).toBeTruthy();
  fireEvent.touchEnd(column, { changedTouches: [{ clientX: 120, clientY: 200 }] });

  expect(screen.getByRole('heading', { name: '30 Nov – 6 Dec 2026' })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Dinner/ })).toBeTruthy();
});

it('opens in the view I picked last time, but a day opened from the month isn’t remembered', async () => {
  const november = range(new Date(2026, 9, 26), new Date(2026, 11, 7));
  serve({ [november]: [lunch, party], [range(local(28), local(29))]: [party] });
  const first = render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Month' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Show Sat 28 Nov' }));
  expect(screen.getByRole('heading', { name: 'Sat 28 November 2026' })).toBeTruthy();
  first.unmount();

  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy();
});

it('opens on a notification’s day even when I last picked another view', async () => {
  localStorage.setItem('calendarView', 'month');
  serve({ [range(local(28), local(29))]: [party] });
  render(<CalendarPane me={me} at={party.startsAt} onAnswered={onAnswered} onBack={() => {}} />);
  expect(screen.getByRole('heading', { name: 'Sat 28 November 2026' })).toBeTruthy();
});

it('books a 30-minute slot: the form starts there, offers my usual reminders, and creating reloads and closes', async () => {
  let saved = false;
  const calls = serve({
    [thisWeek]: () => saved ? [lunch, party, event('e3', 'Coffee', local(27, 9, 30))] : [lunch, party],
    'POST /api/users/me/events': () => { saved = true; return { id: 'e3' }; },
  });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Book Fri 27 Nov 09:30' }));
  expect([value('Start date'), value('Start time'), value('End date'), value('End time')]).toEqual(['2026-11-27', '09:30', '2026-11-27', '10:00']);
  await waitFor(() => expect(dialog().getAllByRole('checkbox', { hidden: true, name: /minute|hour/ }).map(c => c.parentElement!.textContent))
    .toEqual(['20 minutes', '1 minute', '10 minutes', '1 hour', '3 hours']));

  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: ' Coffee ' } });
  fireEvent.click(dialog().getByLabelText('Ann'));
  fireEvent.click(dialog().getByLabelText('20 minutes'));
  fireEvent.click(dialog().getByRole('button', { name: 'Create event', hidden: true }));

  await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull());
  expect(calls.find(c => c.method === 'POST')!.body).toEqual({
    title: 'Coffee', description: '', address: '', startsAt: local(27, 9, 30).toISOString(), endsAt: local(27, 10).toISOString(), guests: ['ann'], reminders: [20],
    repeat: null, timeZone,
  });
  expect(await screen.findByRole('button', { name: /Coffee/ })).toBeTruthy();
  expect(calls.filter(c => c.path === '/api/events/reminders')).toHaveLength(2);
});

it('opens Create event at the next full hour and adds custom notifications', async () => {
  const calls = serve({ 'POST /api/users/me/events': { id: 'e3' } });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
  expect([value('Start date'), value('Start time')]).toEqual(['2026-11-28', '16:00']);
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: 'Run' } });
  fireEvent.change(dialog().getByLabelText('Custom notification'), { target: { value: '45' } });
  fireEvent.click(dialog().getByRole('button', { name: 'Add', hidden: true }));
  fireEvent.change(dialog().getByLabelText('Custom notification'), { target: { value: '2' } });
  fireEvent.change(dialog().getByLabelText('Unit'), { target: { value: 'hours' } });
  fireEvent.click(dialog().getByRole('button', { name: 'Add', hidden: true }));
  fireEvent.change(dialog().getByLabelText('Custom notification'), { target: { value: '0' } });
  fireEvent.click(dialog().getByRole('button', { name: 'Add', hidden: true }));
  expect((dialog().getByLabelText('45 minutes') as HTMLInputElement).checked).toBe(true);
  fireEvent.click(dialog().getByRole('button', { name: 'Create event', hidden: true }));

  await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ title: 'Run', reminders: [45, 120] }));
});

it('won’t create an event that ends before it starts', async () => {
  const calls = serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: 'Oops' } });
  fireEvent.change(dialog().getByLabelText('End time'), { target: { value: '15:00' } });
  fireEvent.click(dialog().getByRole('button', { name: 'Create event', hidden: true }));

  expect(dialog().getByRole('alert', { hidden: true }).textContent).toBe('The event must end after it starts.');
  expect(calls.some(c => c.method === 'POST')).toBe(false);
});

it('takes typed times, moves the end along with the start, and lets the end change how long it lasts', async () => {
  const calls = serve({ 'POST /api/users/me/events': { id: 'e3' } });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: 'Late' } });
  fireEvent.change(dialog().getByLabelText('End time'), { target: { value: '17:00' } });
  fireEvent.change(dialog().getByLabelText('Start time'), { target: { value: '23:3' } });
  expect(value('End time')).toBe('17:00');
  fireEvent.change(dialog().getByLabelText('Start time'), { target: { value: '23:37' } });
  expect([value('End date'), value('End time')]).toEqual(['2026-11-29', '00:37']);
  fireEvent.change(dialog().getByLabelText('Start date'), { target: { value: '2026-12-01' } });
  expect([value('End date'), value('End time')]).toEqual(['2026-12-02', '00:37']);
  fireEvent.click(dialog().getByRole('button', { name: 'Create event', hidden: true }));

  await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body)
    .toMatchObject({ startsAt: new Date(2026, 11, 1, 23, 37).toISOString(), endsAt: new Date(2026, 11, 2, 0, 37).toISOString() }));
});

it('picks a quarter hour from the time list', async () => {
  serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
  const times = dialog().getAllByRole('listbox', { hidden: true })[0];
  expect(within(times).getAllByRole('option', { hidden: true })).toHaveLength(96);
  fireEvent.click(within(times).getByRole('option', { name: '13:45', hidden: true }));
  expect([value('Start time'), value('End time')]).toEqual(['13:45', '14:15']);
});

it('edits my own event with a PUT and keeps its guests, showing why a save failed', async () => {
  const calls = serve({ 'PUT /api/users/me/events/e1': new Response('{"detail":"You can only invite friends."}', { status: 400 }) });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Lunch/ }));

  expect(dialog().getByRole('heading', { name: 'Edit event', hidden: true })).toBeTruthy();
  expect(dialog().getByText('Going')).toBeTruthy();
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: 'Long lunch' } });
  fireEvent.click(dialog().getByRole('button', { name: 'Save', hidden: true }));

  await waitFor(() => expect(dialog().getByRole('alert', { hidden: true }).textContent).toBe('You can only invite friends.'));
  expect(calls.find(c => c.method === 'PUT')!.body).toMatchObject({ title: 'Long lunch', guests: ['ann'], reminders: [10] });
});

it('lets a guest see the invite, open the address in Google Maps, and accept it', async () => {
  let answered = false;
  const calls = serve({
    [thisWeek]: () => [lunch, answered ? { ...party, guests: [{ id: 'me', name: 'Me', answer: 'Accepted' }] } : party],
    'POST /api/events/e2/answer': () => { answered = true; },
  });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Party/ }));

  expect(dialog().queryByLabelText('Title')).toBeNull();
  expect(dialog().getByText('Organized by Ann')).toBeTruthy();
  expect(dialog().getByRole('link', { name: /Main St 1/, hidden: true }).getAttribute('href')).toBe('https://www.google.com/maps/search/?api=1&query=Main%20St%201');
  const checked = () => dialog().getAllByRole('checkbox', { hidden: true }).filter(c => (c as HTMLInputElement).checked).map(c => c.parentElement!.textContent);
  expect(checked()).toEqual(['20 minutes', '1 minute']);
  fireEvent.click(dialog().getByLabelText('1 minute'));
  fireEvent.click(dialog().getByLabelText('1 hour'));
  fireEvent.click(dialog().getByRole('button', { name: 'Accept', hidden: true }));

  await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull());
  expect(calls.find(c => c.method === 'POST')!.body).toEqual({ accept: true, reminders: [20, 60] });
  expect(onAnswered).toHaveBeenCalledOnce();
  await waitFor(() => expect(eventButton(/Party/).textContent).not.toContain('not answered'));
});

it('lets a guest who accepted change their own notifications', async () => {
  const accepted = { ...party, guests: [{ id: 'me', name: 'Me', answer: 'Accepted' as const }], reminders: [180] };
  const calls = serve({ [thisWeek]: [lunch, accepted], 'POST /api/events/e2/answer': undefined });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Party/ }));

  expect((dialog().getByLabelText('3 hours') as HTMLInputElement).checked).toBe(true);
  expect((dialog().getByLabelText('20 minutes') as HTMLInputElement).checked).toBe(false);
  fireEvent.change(dialog().getByLabelText('Custom notification'), { target: { value: '2' } });
  fireEvent.change(dialog().getByLabelText('Unit'), { target: { value: 'days' } });
  fireEvent.click(dialog().getByRole('button', { name: 'Add', hidden: true }));
  fireEvent.click(dialog().getByRole('button', { name: 'Save', hidden: true }));

  await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toEqual({ accept: true, reminders: [180, 2880] }));
});

it('keeps a declined invite as a draft until I remove it from my calendar', async () => {
  let state: 'pending' | 'declined' | 'removed' = 'pending';
  const declinedParty = { ...party, guests: [{ id: 'me', name: 'Me', answer: 'Declined' as const }] };
  const calls = serve({
    [thisWeek]: () => state === 'removed' ? [lunch] : [lunch, state === 'declined' ? declinedParty : party],
    'POST /api/events/e2/answer': () => { state = 'declined'; },
    'POST /api/events/e2/remove': () => { state = 'removed'; },
  });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Party/ }));
  fireEvent.click(dialog().getByRole('button', { name: 'Decline', hidden: true }));

  await waitFor(() => expect(eventButton(/Party/).textContent).toContain('(declined)'));
  expect(onAnswered).toHaveBeenCalledOnce();
  fireEvent.click(eventButton(/Party/));
  expect(dialog().queryByRole('button', { name: 'Decline', hidden: true })).toBeNull();
  fireEvent.click(dialog().getByRole('button', { name: 'Remove from calendar', hidden: true }));

  await waitFor(() => expect(screen.queryByRole('button', { name: /Party/ })).toBeNull());
  expect(calls.some(c => c.method === 'POST' && c.path === '/api/events/e2/remove')).toBe(true);
});

it('deletes my own event once I confirm', async () => {
  let deleted = false;
  vi.stubGlobal('confirm', vi.fn(() => true));
  const calls = serve({
    [thisWeek]: () => deleted ? [party] : [lunch, party],
    'DELETE /api/events/e1': () => { deleted = true; },
  });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Lunch/ }));
  fireEvent.click(dialog().getByRole('button', { name: 'Delete event', hidden: true }));

  await waitFor(() => expect(screen.queryByRole('button', { name: /Lunch/ })).toBeNull());
  expect(calls.filter(c => c.method === 'DELETE').map(c => c.path)).toEqual(['/api/events/e1']);
  expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
});

it('saves and deletes without telling guests when I untick notifying them', async () => {
  vi.stubGlobal('confirm', vi.fn(() => true));
  const calls = serve({ 'PUT /api/users/me/events/e1?notify=false': undefined, 'DELETE /api/events/e1?notify=false': undefined });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Lunch/ }));
  fireEvent.click(dialog().getByRole('checkbox', { name: 'Notify guests when I save or delete', hidden: true }));
  fireEvent.click(dialog().getByRole('button', { name: 'Save', hidden: true }));

  await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull());
  fireEvent.click(eventButton(/Lunch/));
  fireEvent.click(dialog().getByRole('checkbox', { name: 'Notify guests when I save or delete', hidden: true }));
  fireEvent.click(dialog().getByRole('button', { name: 'Delete event', hidden: true }));

  await waitFor(() => expect(calls.filter(c => c.method !== 'GET').map(c => `${c.method} ${c.path}`))
    .toEqual(['PUT /api/users/me/events/e1?notify=false', 'DELETE /api/events/e1?notify=false']));
});

it('offers deleting only to the organizer', async () => {
  serve();
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Party/ }));

  expect(dialog().queryByRole('button', { name: 'Delete event', hidden: true })).toBeNull();
});

it('opens on the day and event a notification links to, once', async () => {
  serve({ [range(local(28), local(29))]: [party] });
  render(<CalendarPane me={me} at={local(28, 20).toISOString()} openEventId="e2" onAnswered={onAnswered} onBack={() => {}} />);

  await waitFor(() => expect(dialog().getByText('Organized by Ann')).toBeTruthy());
  expect(screen.getByRole('heading', { name: 'Sat 28 November 2026' })).toBeTruthy();
  fireEvent.click(dialog().getByRole('button', { name: 'Close', hidden: true }));
  expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
});

it('shows why the events didn’t load', async () => {
  serve({ [thisWeek]: new Response('{"detail":"Pick a range of up to 62 days."}', { status: 400 }) });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);

  expect((await screen.findByRole('alert')).textContent).toBe('Pick a range of up to 62 days.');
});

it('creates a repeating event in my time zone', async () => {
  const calls = serve({ 'POST /api/users/me/events': { id: 'e3' } });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Book Mon 23 Nov 08:00' }));
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: 'Gym' } });
  fireEvent.change(dialog().getByLabelText('Repeat'), { target: { value: 'custom' } });
  fireEvent.click(dialog().getByLabelText('Thursday'));
  fireEvent.click(dialog().getByLabelText('After'));
  fireEvent.change(dialog().getByLabelText('Ends after'), { target: { value: '8' } });
  expect(dialog().getByText('Every week on Mon, Thu, 8 times')).toBeTruthy();
  fireEvent.click(dialog().getByRole('button', { name: 'Create event', hidden: true }));

  await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body)
    .toMatchObject({ title: 'Gym', repeat: { unit: 'Week', interval: 1, weekdays: [1, 4], until: null, count: 8 }, timeZone }));
});

it('shows every occurrence, and edits the series from its first', async () => {
  const gym = (day: number) => ({ ...event('g1', 'Gym', local(day, 8)), firstStartsAt: local(16, 8).toISOString(), firstEndsAt: local(16, 9).toISOString(),
    repeat: { unit: 'Week' as const, interval: 1, weekdays: [1, 4] } });
  const calls = serve({ [thisWeek]: [gym(23), gym(26)], 'PUT /api/users/me/events/g1': undefined });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);

  await waitFor(() => expect(screen.getAllByRole('button', { name: /Gym/ })).toHaveLength(2));
  fireEvent.click(screen.getAllByRole('button', { name: /Gym/ })[1]);
  expect([value('Start date'), value('Start time')]).toEqual(['2026-11-16', '08:00']);
  expect(dialog().getByText('Every week on Mon, Thu')).toBeTruthy();
  expect(dialog().getByText('Changes apply to every time it repeats.')).toBeTruthy();
  fireEvent.click(dialog().getByRole('button', { name: 'Save', hidden: true }));

  await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body)
    .toMatchObject({ startsAt: local(16, 8).toISOString(), repeat: { unit: 'Week', interval: 1, weekdays: [1, 4] } }));
});

it('tells a guest how the invite repeats', async () => {
  serve({ [thisWeek]: [{ ...party, repeat: { unit: 'Month', interval: 1, until: '2027-06-30' } }] });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Party/ }));

  expect(dialog().getByText('Every month, until 30 Jun 2027')).toBeTruthy();
});

it('repeats weekly on the days picked, or every day minus the days dropped', async () => {
  const calls = serve({ 'POST /api/users/me/events': { id: 'e3' } });
  render(<CalendarPane me={me} onAnswered={onAnswered} onBack={() => {}} />);
  await screen.findByRole('button', { name: /Lunch/ });

  fireEvent.click(screen.getByRole('button', { name: 'Book Mon 23 Nov 08:00' }));
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: 'Swim' } });
  fireEvent.change(dialog().getByLabelText('Repeat'), { target: { value: 'Week' } });
  expect((dialog().getByLabelText('Monday') as HTMLInputElement).checked).toBe(true);
  fireEvent.click(dialog().getByLabelText('Friday'));
  expect(dialog().getByText('Every week on Mon, Fri')).toBeTruthy();

  fireEvent.change(dialog().getByLabelText('Repeat'), { target: { value: 'Day' } });
  fireEvent.click(dialog().getByLabelText('Saturday'));
  fireEvent.click(dialog().getByLabelText('Sunday'));
  fireEvent.click(dialog().getByRole('button', { name: 'Create event', hidden: true }));

  await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ repeat: { unit: 'Week', interval: 1, weekdays: [1, 2, 3, 4, 5] } }));
});
