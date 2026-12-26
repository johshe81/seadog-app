import { useCallback, useEffect, useState, useTransition } from 'react';
import { api, message, type Me } from './api';
import { addDays, DEFAULT_REMINDERS, step, visibleDays, type CalendarEvent, type CalendarView, type EventDraft } from './calendarDates';
import { CalendarPage } from './components/CalendarPage';
import { EventDialog } from './components/EventDialog';

type CalendarPaneProps = {
  me: Me;
  /** From a notification's link: the moment to show and the event to open. */
  at?: string | null;
  openEventId?: string | null;
  /** After answering an invite, so the unanswered count can refresh. */
  onAnswered: () => void;
  onBack: () => void;
};

type Dialog = { event?: CalendarEvent; start?: Date };

const quiet = (notify: boolean) => notify ? '' : '?notify=false';

function rangeOf(view: CalendarView, at: Date) {
  const days = visibleDays(view, at);
  return `from=${encodeURIComponent(days[0].toISOString())}&to=${encodeURIComponent(addDays(days[days.length - 1], 1).toISOString())}`;
}

function savedView(): CalendarView {
  try {
    const v = localStorage.getItem('calendarView');
    return v === 'day' || v === 'month' ? v : 'week';
  } catch {
    return 'week';
  }
}

export function CalendarPane({ me, at, openEventId, onAnswered, onBack }: CalendarPaneProps) {
  const [view, setView] = useState<CalendarView>(() => at ? 'day' : savedView());
  const [anchor, setAnchor] = useState(() => at ? new Date(at) : new Date());
  /** Events by range, kept so a range stepped back into shows at once while it reloads. */
  const [loaded, setLoaded] = useState<Record<string, CalendarEvent[]>>({});
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState(DEFAULT_REMINDERS);
  const [dialog, setDialog] = useState<Dialog>();
  const [linkedClosed, setLinkedClosed] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [pending, startTransition] = useTransition();

  const range = rangeOf(view, anchor);
  const previousRange = rangeOf(view, step(view, anchor, -1));
  const nextRange = rangeOf(view, step(view, anchor, 1));
  const fetchRange = useCallback((r: string) => api<CalendarEvent[]>(`/api/events?${r}`).then(events => setLoaded(l => ({ ...l, [r]: events }))), []);
  // The neighbours are what a swipe drags in. A failed one just peeks in empty; landing on it reloads it and shows the error.
  // ponytail: refetches both neighbours on every step, though one was just shown; skip loaded ones if the requests add up.
  const load = useCallback(() => {
    for (const r of [previousRange, nextRange]) fetchRange(r).catch(() => {});
    return fetchRange(range).then(() => setError(''), e => setError(message(e)));
  }, [fetchRange, range, previousRange, nextRange]);
  useEffect(() => { load(); }, [load]);

  const loadSuggestions = useCallback(() => api<number[]>('/api/events/reminders').then(setSuggestions, () => {}), []);
  useEffect(() => { loadSuggestions(); }, [loadSuggestions]);

  const events = loaded[range];
  const linked = !linkedClosed && openEventId ? events?.find(e => e.id === openEventId) : undefined;
  const shown = dialog ?? (linked && { event: linked });

  const pickView = (next: CalendarView) => {
    setView(next);
    try { localStorage.setItem('calendarView', next); } catch { /* storage blocked: the choice lasts for this visit */ }
  };

  const openDialog = (next: Dialog) => {
    setDialogError('');
    setDialog(next);
  };
  const close = () => {
    setDialog(undefined);
    setLinkedClosed(true);
  };

  const run = (request: () => Promise<unknown>) => startTransition(async () => {
    setDialogError('');
    try {
      await request();
      await load();
      close();
    } catch (e) {
      setDialogError(message(e));
    }
  });

  const save = (draft: EventDraft, notify: boolean) => run(async () => {
    const event = shown?.event;
    if (event) await api(`/api/users/${me.id}/events/${event.id}${quiet(notify)}`, draft, 'PUT');
    else await api(`/api/users/${me.id}/events`, draft);
    loadSuggestions();
  });
  const answer = (accept: boolean, reminders: number[]) => run(async () => {
    await api(`/api/events/${shown!.event!.id}/answer`, { accept, reminders });
    onAnswered();
  });
  const remove = () => run(() => api(`/api/events/${shown!.event!.id}/remove`, {}));
  const deleteEvent = (notify: boolean) => run(() => api(`/api/events/${shown!.event!.id}${quiet(notify)}`, {}, 'DELETE'));

  return (
    <>
      <CalendarPage view={view} anchor={anchor} events={events} previousEvents={loaded[previousRange]} nextEvents={loaded[nextRange]} meId={me.id} error={error}
        onView={pickView} onStep={by => setAnchor(a => step(view, a, by))} onToday={() => setAnchor(new Date())}
        onCreate={() => openDialog({})} onSlot={start => openDialog({ start })} onEvent={event => openDialog({ event })}
        onDay={day => { setAnchor(day); setView('day'); }} onBack={onBack} />
      {shown && <EventDialog key={shown.event?.id ?? shown.start?.getTime() ?? 'new'} event={shown.event} start={shown.start} meId={me.id}
        friends={me.friends} suggestions={suggestions} pending={pending} error={dialogError} onSave={save} onAnswer={answer} onRemove={remove} onDelete={deleteEvent} onClose={close} />}
    </>
  );
}
