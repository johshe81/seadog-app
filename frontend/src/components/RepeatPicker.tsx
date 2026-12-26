import { useId, useState } from 'react';
import { addDays, isoWeekday, repeatLabel, toDateInput, unitLabel, type Repeat, type RepeatUnit } from '../calendarDates';
import { Input } from './Input';
import styles from './RepeatPicker.module.css';
import './tokens.css';

type RepeatPickerProps = {
  /** Null for an event that doesn't repeat. */
  value: Repeat | null;
  onChange: (value: Repeat | null) => void;
  /** The event's start, local: its weekday is the default day to repeat on. */
  start: Date;
};

const UNITS: RepeatUnit[] = ['Day', 'Week', 'Month', 'Year'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
/** A whole number from 1 to 999, else null: the field keeps what's typed until it's one. */
const parse = (value: string) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 999 ? Number(value) : null;

/** How an event repeats, folded into one line until opened. */
export function RepeatPicker({ value, onChange, start }: RepeatPickerProps) {
  const id = useId();
  const [custom, setCustom] = useState(!!value && (value.interval !== 1 || !!value.weekdays?.length));
  const ends = value?.until ? 'on' : value?.count ? 'after' : 'never';
  // Every day is every weekday, so its days can be picked too: dropping some makes it weekly on the rest.
  const daily = value?.unit === 'Day' && value.interval === 1;
  const days = daily ? ALL_DAYS : value?.weekdays?.length ? value.weekdays : [isoWeekday(start)];

  const choose = (preset: string) => {
    if (preset === 'none') {
      setCustom(false);
      return onChange(null);
    }
    if (preset === 'custom') {
      setCustom(true);
      return onChange(value ?? { unit: 'Week', interval: 1 });
    }
    setCustom(false);
    onChange({ ...value, unit: preset as RepeatUnit, interval: 1, weekdays: null });
  };
  const change = (next: Partial<Repeat>) => onChange({ ...value!, ...next });
  const toggleDay = (day: number) => {
    const next = days.includes(day) ? days.filter(d => d !== day) : [...days, day].sort();
    if (next.length) change({ unit: 'Week', weekdays: next });
  };

  return (
    <details className={styles.foldout}>
      <summary>
        Repeat <span className={styles.summary}>{value ? repeatLabel(value) : 'Does not repeat'}</span>
      </summary>
      <div className={styles.body}>
        <select className={styles.select} aria-label="Repeat" value={!value ? 'none' : custom ? 'custom' : value.unit} onChange={e => choose(e.target.value)}>
          <option value="none">Does not repeat</option>
          {UNITS.map(u => <option key={u} value={u}>Every {unitLabel(u, 1)}</option>)}
          <option value="custom">Custom…</option>
        </select>

        {value && custom && (
          <div className={styles.row}>
            <span>Every</span>
            <Input type="number" min={1} max={999} className={styles.number} aria-label="Repeat every" defaultValue={value.interval}
              onChange={e => { const n = parse(e.target.value); if (n) change({ interval: n }); }} />
            <select className={styles.select} aria-label="Repeat unit" value={value.unit}
              onChange={e => change({ unit: e.target.value as RepeatUnit, weekdays: e.target.value === 'Week' ? value.weekdays : null })}>
              {UNITS.map(u => <option key={u} value={u}>{unitLabel(u, value.interval)}</option>)}
            </select>
          </div>
        )}

        {(value?.unit === 'Week' || daily) && (
          <fieldset className={styles.group}>
            <legend>Repeat on</legend>
            <div className={styles.days}>
              {DAYS.map((name, i) => (
                <label key={name} className={styles.day} title={name}>
                  <input type="checkbox" aria-label={name} checked={days.includes(i + 1)} onChange={() => toggleDay(i + 1)} />
                  {name[0]}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {value && (
          <fieldset className={styles.group}>
            <legend>Ends</legend>
            <label className={styles.row}>
              <input type="radio" name={`${id}-ends`} checked={ends === 'never'} onChange={() => change({ until: null, count: null })} />
              Never
            </label>
            <div className={styles.row}>
              <label className={styles.option}>
                <input type="radio" name={`${id}-ends`} checked={ends === 'on'}
                  onChange={() => change({ until: toDateInput(addDays(start, 30)), count: null })} />
                On
              </label>
              <Input type="date" aria-label="Ends on" min={toDateInput(start)} disabled={ends !== 'on'} value={value.until ?? ''}
                onChange={e => change({ until: e.target.value || null, count: null })} />
            </div>
            <div className={styles.row}>
              <label className={styles.option}>
                <input type="radio" name={`${id}-ends`} checked={ends === 'after'} onChange={() => change({ until: null, count: 10 })} />
                After
              </label>
              <Input key={ends} type="number" min={1} max={999} className={styles.number} aria-label="Ends after" disabled={ends !== 'after'}
                defaultValue={value.count ?? ''} onChange={e => { const n = parse(e.target.value); if (n) change({ until: null, count: n }); }} />
              <span>times</span>
            </div>
          </fieldset>
        )}
      </div>
    </details>
  );
}
