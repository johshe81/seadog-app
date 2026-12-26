import { useState, type FormEvent } from 'react';
import { displayName, matchesQuery, type UserView } from '../api';
import { addMinutes, answerOf, combine, mapsUrl, reminderChoices, reminderLabel, repeatLabel, SLOT_MINUTES, time, timeRange, toDateInput, type Answer, type CalendarEvent, type EventDraft, type Repeat } from '../calendarDates';
import { Button } from './Button';
import styles from './EventDialog.module.css';
import { Icon } from './Icon';
import { Input } from './Input';
import { Lightbox } from './Lightbox';
import { Note } from './Note';
import { RepeatPicker } from './RepeatPicker';
import { TimeInput } from './TimeInput';
import './tokens.css';

type EventDialogProps = {
  /** Undefined when creating one. */
  event?: CalendarEvent;
  meId: string;
  /** Where a new event starts; it lasts one 30-minute slot. Defaults to the next full hour. */
  start?: Date;
  friends: UserView[];
  /** The signed-in user's reminder minutes to offer, most used first; a guest who hasn't answered starts with the top two. */
  suggestions: number[];
  pending?: boolean;
  error?: string;
  /** `notify`: whether guests already invited hear about the change; newcomers always get their invite. */
  onSave: (draft: EventDraft, notify: boolean) => void;
  /** A guest's answer; accepting again saves new reminders. */
  onAnswer: (accept: boolean, reminders: number[]) => void;
  /** Takes an event the guest declined off their calendar for good. */
  onRemove: () => void;
  /** The organizer deletes the event for everyone, after confirming; `notify` tells guests who haven't declined. */
  onDelete: (notify: boolean) => void;
  onClose: () => void;
};

const open = (dialog: HTMLDialogElement | null) => {
  if (dialog && !dialog.open) dialog.showModal();
};

const ANSWERS: Record<Answer, string> = { Pending: 'Not answered', Accepted: 'Going', Declined: 'Declined' };
const UNITS = { minutes: 1, hours: 60, days: 1440 };

const nextHour = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1);
};

const fields = (d: Date) => ({ date: toDateInput(d), time: time(d) });
type Moment = ReturnType<typeof fields>;

/** A modal that opens as it mounts: the organizer edits the event, guests see it and answer. Unmount it on `onClose`. */
export function EventDialog(props: EventDialogProps) {
  const { event, meId, onClose } = props;
  const editable = !event || event.ownerId === meId;
  return (
    <Lightbox ref={open} label={event ? event.title : 'New event'} onClose={onClose}>
      <div className={styles.card}>
        {editable ? <EventForm {...props} /> : <EventDetails {...props} event={event} />}
      </div>
    </Lightbox>
  );
}

function AddressLink({ address }: { address: string }) {
  return (
    <a className={styles.address} href={mapsUrl(address)} target="_blank" rel="noreferrer">
      <Icon name="pin" />{address}<span className={styles.visuallyHidden}> (opens Google Maps)</span>
    </a>
  );
}

function Reminders({ suggestions, reminders, onChange }: { suggestions: number[]; reminders: number[]; onChange: (reminders: number[]) => void }) {
  const [custom, setCustom] = useState({ amount: '', unit: 'minutes' as keyof typeof UNITS });
  const toggle = (minutes: number) => onChange(reminders.includes(minutes) ? reminders.filter(m => m !== minutes) : [...reminders, minutes]);
  const addCustom = () => {
    const minutes = Math.round(Number(custom.amount) * UNITS[custom.unit]);
    if (!(minutes > 0)) return;
    if (!reminders.includes(minutes)) onChange([...reminders, minutes]);
    setCustom(c => ({ ...c, amount: '' }));
  };

  return (
    <fieldset className={styles.group}>
      <legend>Notifications before</legend>
      <div className={styles.chips}>
        {reminderChoices(suggestions, reminders).map(m => (
          <label key={m} className={styles.chip}>
            <input type="checkbox" checked={reminders.includes(m)} onChange={() => toggle(m)} />
            {reminderLabel(m)}
          </label>
        ))}
      </div>
      <div className={styles.row}>
        {/* No min or step: a leftover invalid amount would block saving the event. */}
        <Input type="number" step="any" aria-label="Custom notification" placeholder="Custom" value={custom.amount}
          onChange={e => setCustom(c => ({ ...c, amount: e.target.value }))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
        <select className={styles.select} aria-label="Unit" value={custom.unit} onChange={e => setCustom(c => ({ ...c, unit: e.target.value as keyof typeof UNITS }))}>
          {Object.keys(UNITS).map(u => <option key={u}>{u}</option>)}
        </select>
        <Button type="button" variant="small" className={styles.add} onClick={addCustom}>Add</Button>
      </div>
    </fieldset>
  );
}

function MomentFields({ label, value, onChange }: { label: 'Start' | 'End'; value: Moment; onChange: (value: Moment) => void }) {
  return (
    <fieldset className={styles.moment}>
      <legend>{label === 'Start' ? 'From' : 'To'}</legend>
      <Input type="date" required aria-label={`${label} date`} value={value.date} onChange={e => onChange({ ...value, date: e.target.value })} />
      <TimeInput required aria-label={`${label} time`} value={value.time} onChange={t => onChange({ ...value, time: t })} />
    </fieldset>
  );
}

function EventForm({ event, start, friends, suggestions, pending, error, onSave, onDelete }: EventDialogProps) {
  // A repeating event is edited as a whole, from its first occurrence.
  const from = event ? new Date(event.firstStartsAt) : start ?? nextHour();
  const to = event ? new Date(event.firstEndsAt) : addMinutes(from, SLOT_MINUTES);
  const [starts, setStarts] = useState(() => fields(from));
  const [ends, setEnds] = useState(() => fields(to));
  // Moving the start moves the end with it; changing the end changes how long it lasts.
  const [duration, setDuration] = useState(to.getTime() - from.getTime());
  const [address, setAddress] = useState(event?.address ?? '');
  const [reminders, setReminders] = useState(event?.reminders ?? []);
  const [repeat, setRepeat] = useState<Repeat | null>(event?.repeat ?? null);
  const [invalid, setInvalid] = useState('');
  const [notify, setNotify] = useState(true);
  const [q, setQ] = useState('');
  // Guests who aren't (or are no longer) friends stay listed so saving keeps them.
  const people = [...friends, ...(event?.guests ?? []).filter(g => !friends.some(f => f.id === g.id)).map(g => ({ id: g.id, email: '', name: g.name }))];
  const answers = new Map(event?.guests.map(g => [g.id, g.answer]));

  const changeStart = (next: Moment) => {
    setStarts(next);
    const at = combine(next.date, next.time);
    if (at) setEnds(fields(new Date(at.getTime() + duration)));
  };
  const changeEnd = (next: Moment) => {
    setEnds(next);
    const [s, e] = [combine(starts.date, starts.time), combine(next.date, next.time)];
    if (s && e) setDuration(e.getTime() - s.getTime());
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const [startsAt, endsAt] = [combine(starts.date, starts.time), combine(ends.date, ends.time)];
    if (!startsAt || !endsAt) return setInvalid('Enter dates, and times like 09:30.');
    if (endsAt <= startsAt) return setInvalid('The event must end after it starts.');
    setInvalid('');
    onSave({
      title: String(form.get('title')).trim(), description: String(form.get('description')).trim(), address: address.trim(),
      startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), guests: form.getAll('guest').map(String), reminders,
      repeat, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }, notify);
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <h2 className={styles.heading}>{event ? 'Edit event' : 'New event'}</h2>
      <label className={styles.field}>Title<Input name="title" required maxLength={200} defaultValue={event?.title} /></label>
      <MomentFields label="Start" value={starts} onChange={changeStart} />
      <MomentFields label="End" value={ends} onChange={changeEnd} />
      <RepeatPicker value={repeat} onChange={setRepeat} start={combine(starts.date, starts.time) ?? from} />
      {event?.repeat && <Note>Changes apply to every time it repeats.</Note>}
      <label className={styles.field}>Address<Input name="address" maxLength={500} value={address} onChange={e => setAddress(e.target.value)} /></label>
      {address.trim() && <AddressLink address={address.trim()} />}
      <label className={styles.field}>Description<textarea className={styles.textarea} name="description" maxLength={4000} rows={3} defaultValue={event?.description} /></label>

      <fieldset className={styles.group}>
        <legend>Friends</legend>
        {people.length === 0
          ? <Note>Add friends to invite them.</Note>
          : <Input type="search" aria-label="Filter friends" placeholder="Filter friends…" value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />}
        {people.length > 0 && !people.some(p => matchesQuery(p, q)) && <Note>No friends match.</Note>}
        {/* Hidden, not unmounted, so friends ticked before filtering stay invited. */}
        {people.map(p => (
          <label key={p.id} className={styles.check} hidden={!matchesQuery(p, q)}>
            <input type="checkbox" name="guest" value={p.id} defaultChecked={answers.has(p.id)} />
            {displayName(p)}
            {answers.has(p.id) && <span className={styles.answer}>{ANSWERS[answers.get(p.id)!]}</span>}
          </label>
        ))}
      </fieldset>

      <Reminders suggestions={suggestions} reminders={reminders} onChange={setReminders} />

      {!!event?.guests.length && (
        <label className={styles.check}>
          <input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} />
          Notify guests when I save or delete
        </label>
      )}

      {(invalid || error) && <Note tone="error">{invalid || error}</Note>}
      <div className={styles.actions}>
        {event && <Button type="button" variant="small" icon="trash" disabled={pending}
          onClick={() => confirm('Delete this event for everyone? This can’t be undone.') && onDelete(notify)}>Delete event</Button>}
        <Button type="submit" loading={pending}>{event ? 'Save' : 'Create event'}</Button>
      </div>
    </form>
  );
}

function EventDetails({ event, meId, suggestions, pending, error, onAnswer, onRemove }: EventDialogProps & { event: CalendarEvent }) {
  const answer = answerOf(event, meId);
  const [reminders, setReminders] = useState(() => answer === 'Accepted' ? event.reminders : suggestions.slice(0, 2));
  return (
    <div className={styles.form}>
      <h2 className={styles.heading}>{event.title}</h2>
      <p className={styles.when}>{timeRange(event.startsAt, event.endsAt)}</p>
      {event.repeat && <p className={styles.muted}>{repeatLabel(event.repeat)}</p>}
      <p className={styles.muted}>Organized by {event.ownerName}</p>
      {event.address && <AddressLink address={event.address} />}
      {event.description && <p className={styles.description}>{event.description}</p>}
      {event.guests.length > 0 && (
        <ul className={styles.guests} aria-label="Guests">
          {event.guests.map(g => <li key={g.id}>{g.id === meId ? 'You' : g.name}<span className={styles.answer}>{ANSWERS[g.answer]}</span></li>)}
        </ul>
      )}
      <Reminders suggestions={suggestions} reminders={reminders} onChange={setReminders} />
      {answer === 'Pending' && <Note>You haven’t answered yet. Until you do, this shows as a draft.</Note>}
      {answer === 'Declined' && <Note>You declined. It shows as a draft until you accept or remove it.</Note>}
      {error && <Note tone="error">{error}</Note>}
      <div className={styles.actions}>
        {answer === 'Declined'
          ? <Button variant="small" icon="trash" disabled={pending} onClick={onRemove}>Remove from calendar</Button>
          : <Button variant="small" disabled={pending} onClick={() => onAnswer(false, [])}>Decline</Button>}
        <Button loading={pending} onClick={() => onAnswer(true, reminders)}>{answer === 'Accepted' ? 'Save' : 'Accept'}</Button>
      </div>
    </div>
  );
}
