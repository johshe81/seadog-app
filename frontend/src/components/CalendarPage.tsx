import { useCallback, useEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react';
import { addDays, answerOf, occurrenceKey, dayName, daySegments, overlaps, rangeLabel, sameDay, shortTimeRange, SLOT_MINUTES, step, time, timeRange, visibleDays, WEEKDAYS, type Answer, type CalendarEvent, type CalendarView } from '../calendarDates';
import { Button } from './Button';
import styles from './CalendarPage.module.css';
import { Note } from './Note';
import { PaneHeader } from './PaneHeader';
import './tokens.css';

type CalendarPageProps = {
  view: CalendarView;
  /** Any moment in the day, week or month shown. */
  anchor: Date;
  /** `undefined` while loading. */
  events?: CalendarEvent[];
  /** Of the range before and after, shown beside it while swiping; `undefined` while loading. */
  previousEvents?: CalendarEvent[];
  nextEvents?: CalendarEvent[];
  meId: string;
  error?: string;
  /** Highlighted in the grid, with a line across its day at this time; defaults to now, kept current. */
  today?: Date;
  onView: (view: CalendarView) => void;
  onStep: (by: 1 | -1) => void;
  onToday: () => void;
  onCreate: () => void;
  /** A 30-minute slot of the day or week grid was picked; `start` is its local start. */
  onSlot: (start: Date) => void;
  /** A day of the month grid was picked. */
  onDay: (day: Date) => void;
  onEvent: (event: CalendarEvent) => void;
  onBack: () => void;
};

const VIEWS: { view: CalendarView; label: string }[] = [{ view: 'day', label: 'Day' }, { view: 'week', label: 'Week' }, { view: 'month', label: 'Month' }];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const SLOTS = Array.from({ length: 24 * 60 / SLOT_MINUTES }, (_, i) => i);
const MONTH_CHIPS = 3;

const SWIPE_PX = 50;
const SLOP_PX = 10;
// Mostly sideways, so scrolling the day grid doesn't page it.
const sideways = (dx: number, dy: number) => Math.abs(dx) > 2 * Math.abs(dy);
const animates = () => window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;

type Peek = { by: 1 | -1; scrollTop?: number };

export function CalendarPage({ view, anchor, events, previousEvents, nextEvents, meId, error, today: fixedToday, onView, onStep, onToday, onCreate, onSlot, onDay, onEvent, onBack }: CalendarPageProps) {
  const swipe = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const titleTrack = useRef<HTMLSpanElement>(null);
  /** `sideways` is settled once the finger has moved past the slop, so a scroll never turns into a drag. */
  const touch = useRef<{ x: number; y: number; sideways?: boolean } | null>(null);
  const gliding = useRef<Animation[]>([]);
  /** The range beside the shown one while it's dragged, `by` steps away. */
  const [peek, setPeek] = useState<Peek | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (fixedToday) return;
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, [fixedToday]);
  const today = fixedToday ?? now;

  const tracks = () => [track.current, titleTrack.current].filter(el => el !== null);
  /** Drags both tracks by a fraction of their width, so the title keeps up with the grid however wide each is. */
  const move = (fraction: number) => tracks().forEach(el => { el.style.translate = fraction ? `${fraction * 100}%` : ''; });
  const scrollTop = () => track.current?.firstElementChild?.querySelector(`.${styles.scroller}`)?.scrollTop;
  const peekAt = (by: 1 | -1) => setPeek({ by, scrollTop: scrollTop() });
  /** Lets go of the drag, gliding back from `from` (a fraction of the width). */
  const glide = (from: number) => {
    move(0);
    if (!from || !animates()) return setPeek(null);
    gliding.current = tracks().map(el => el.animate([{ translate: `${from * 100}%` }, { translate: '0' }], { duration: 200, easing: 'ease-out' }));
    gliding.current[0].onfinish = () => setPeek(null);
  };
  const fractionOf = (dx: number) => dx / (swipe.current?.clientWidth || 1);

  const swipeStart = (e: TouchEvent) => {
    gliding.current.forEach(a => a.cancel());
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const swipeMove = (e: TouchEvent) => {
    const start = touch.current;
    if (!start) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (start.sideways === undefined && Math.hypot(dx, dy) >= SLOP_PX) start.sideways = sideways(dx, dy);
    if (!start.sideways) return;
    const by = dx < 0 ? 1 : -1;
    if (dx && peek?.by !== by) peekAt(by);
    move(fractionOf(dx));
  };
  const swipeEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= SWIPE_PX && (start.sideways ?? sideways(dx, dy))) {
      const by = dx < 0 ? 1 : -1;
      onStep(by);
      // The range just left stays beside the new one as it glides in from where the dragged peek was.
      peekAt(by === 1 ? -1 : 1);
      glide(fractionOf(dx) + by);
    } else glide(start.sideways ? fractionOf(dx) : 0);
  };
  const swipeCancel = () => {
    touch.current = null;
    glide(0);
  };

  const peekAnchor = peek && step(view, anchor, peek.by);
  const gridOf = (at: Date, shownEvents?: CalendarEvent[], openAt?: number) => view === 'month'
    ? <MonthGrid days={visibleDays(view, at)} month={at.getMonth()} events={shownEvents} meId={meId} today={today} onDay={onDay} onEvent={onEvent} />
    : <TimeGrid days={visibleDays(view, at)} events={shownEvents} meId={meId} today={today} scrollTop={openAt} onSlot={onSlot} onEvent={onEvent} />;
  const peekStyle = (by: 1 | -1) => ({ left: `${by * 100}%` });
  return (
    <>
      <PaneHeader title="Calendar" onBack={onBack}>
        <Button variant="small" className={styles.create} icon="plus" onClick={onCreate}>Create event</Button>
      </PaneHeader>
      <div className={styles.toolbar}>
        <div className={styles.views} role="group" aria-label="View">
          {VIEWS.map(v => <Button key={v.view} variant="small" active={v.view === view} aria-pressed={v.view === view} onClick={() => onView(v.view)}>{v.label}</Button>)}
        </div>
        <div className={styles.steps}>
          <Button variant="icon" icon="back" aria-label={`Previous ${view}`} onClick={() => onStep(-1)} />
          <Button variant="small" onClick={onToday}>Today</Button>
          <Button variant="icon" icon="next" aria-label={`Next ${view}`} onClick={() => onStep(1)} />
        </div>
        <h3 className={styles.range} aria-live="polite">
          <span ref={titleTrack} className={styles.track}>
            {rangeLabel(view, anchor)}
            {peek && peekAnchor && <span className={styles.peek} style={peekStyle(peek.by)} aria-hidden="true">{rangeLabel(view, peekAnchor)}</span>}
          </span>
        </h3>
      </div>
      {error && <Note tone="error">{error}</Note>}
      <div ref={swipe} className={styles.swipe} onTouchStart={swipeStart} onTouchMove={swipeMove} onTouchEnd={swipeEnd} onTouchCancel={swipeCancel}>
        <div ref={track} className={styles.track}>
          {gridOf(anchor, events)}
          {peek && peekAnchor && <div className={styles.peek} style={peekStyle(peek.by)} inert aria-hidden="true">
            {gridOf(peekAnchor, peek.by === 1 ? nextEvents : previousEvents, peek.scrollTop)}
          </div>}
        </div>
      </div>
    </>
  );
}

type GridProps = { days: Date[]; events?: CalendarEvent[]; meId: string; today: Date; onEvent: (event: CalendarEvent) => void };

const DRAFTS: Partial<Record<Answer, string>> = { Pending: ' (invite, not answered)', Declined: ' (declined)' };
const draftOf = (e: CalendarEvent, meId: string) => {
  const answer = answerOf(e, meId);
  return answer && DRAFTS[answer];
};

function EventLabel({ event, draft }: { event: CalendarEvent; draft?: string }) {
  return (
    <>
      <span className={styles.title}>{event.title}</span>
      {draft && <span className={styles.visuallyHidden}>{draft}</span>}
      <span className={styles.time}>{shortTimeRange(event.startsAt, event.endsAt)}</span>
    </>
  );
}

/** `scrollTop` opens the grid scrolled there instead of at 08:00. */
function TimeGrid({ days, events, meId, today, scrollTop, onSlot, onEvent }: GridProps & { scrollTop?: number; onSlot: (start: Date) => void }) {
  const open = useCallback((el: HTMLDivElement | null) => {
    if (el) el.scrollTop = scrollTop ?? el.scrollHeight / 3;
  }, [scrollTop]);
  return (
    <div className={styles.timeGrid} style={{ '--days': days.length } as CSSProperties} aria-busy={!events}>
      <div className={styles.heads}>
        {days.map(day => <div key={day.getTime()} className={sameDay(day, today) ? styles.today : undefined}>{dayName(day)}</div>)}
      </div>
      <div className={styles.scroller} ref={open}>
        <div className={styles.hours} aria-hidden="true">
          {HOURS.map(h => <span key={h}>{String(h).padStart(2, '0')}:00</span>)}
        </div>
        {days.map(day => (
          <div key={day.getTime()} className={styles.column} role="group" aria-label={dayName(day)}>
            {SLOTS.map(i => {
              const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, i * SLOT_MINUTES);
              // Out of the tab order: 48 a day would bury the rest of the page, and Create event does the same.
              return <button key={i} type="button" tabIndex={-1} className={styles.slot} aria-label={`Book ${dayName(day)} ${time(start)}`} onClick={() => onSlot(start)} />;
            })}
            {daySegments(events ?? [], day).map(({ event, top, bottom, lane, lanes }) => {
              const draft = draftOf(event, meId);
              return (
                <button key={occurrenceKey(event)} type="button" className={draft ? `${styles.event} ${styles.draft}` : styles.event}
                  style={{ '--from': top / SLOT_MINUTES, '--slots': Math.max(bottom - top, SLOT_MINUTES / 2) / SLOT_MINUTES, '--lane': lane, '--lanes': lanes } as CSSProperties}
                  title={`${event.title}, ${timeRange(event.startsAt, event.endsAt)}`} onClick={() => onEvent(event)}>
                  <EventLabel event={event} draft={draft} />
                </button>
              );
            })}
            {sameDay(day, today) && <hr className={styles.now} style={{ '--at': (today.getHours() * 60 + today.getMinutes()) / SLOT_MINUTES } as CSSProperties} aria-label={`Now, ${time(today)}`} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthGrid({ days, month, events, meId, today, onDay, onEvent }: GridProps & { month: number; onDay: (day: Date) => void }) {
  return (
    <div className={styles.month} aria-busy={!events}>
      {WEEKDAYS.map(w => <div key={w} className={styles.weekday} aria-hidden="true">{w}</div>)}
      {days.map(day => {
        const list = (events ?? []).filter(e => overlaps(e, day, addDays(day, 1)));
        return (
          // The empty space of a day opens it too; the date button is the keyboard way in.
          <div key={day.getTime()} className={[styles.cell, day.getMonth() !== month && styles.outside, sameDay(day, today) && styles.today].filter(Boolean).join(' ')}
            onClick={e => { if (e.target === e.currentTarget) onDay(day); }}>
            <button type="button" className={styles.date} aria-label={`Show ${dayName(day)}`} onClick={() => onDay(day)}>{day.getDate()}</button>
            {list.slice(0, MONTH_CHIPS).map(e => {
              const draft = draftOf(e, meId);
              return (
                <button key={occurrenceKey(e)} type="button" className={draft ? `${styles.chip} ${styles.draft}` : styles.chip}
                  title={`${e.title}, ${timeRange(e.startsAt, e.endsAt)}`} onClick={() => onEvent(e)}>
                  <EventLabel event={e} draft={draft} />
                </button>
              );
            })}
            {list.length > MONTH_CHIPS && <span className={styles.more}>+{list.length - MONTH_CHIPS} more</span>}
          </div>
        );
      })}
    </div>
  );
}
