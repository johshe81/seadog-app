import { useId, useRef, useState, type ComponentProps, type CSSProperties } from 'react';
import { parseTime, QUARTER_HOURS, TIME_PATTERN } from '../calendarDates';
import { Input } from './Input';
import styles from './TimeInput.module.css';
import './tokens.css';

type TimeInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  /** As typed: "H:MM" or "HH:MM" once valid. */
  value: string;
  onChange: (value: string) => void;
};

/** A time field that takes any typed time and also lists every quarter of an hour to pick from. */
export function TimeInput({ value, onChange, ...props }: TimeInputProps) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const anchor = `--time-${id.replace(/[^\w-]/g, '')}`;

  const show = () => {
    const el = list.current;
    if (!el || open) return;
    el.showPopover();
    const minutes = parseTime(value) ?? 8 * 60;
    el.children[Math.min(Math.ceil(minutes / 15), QUARTER_HOURS.length - 1)]?.scrollIntoView({ block: 'center' });
  };
  const hide = () => {
    if (open) list.current?.hidePopover();
  };

  return (
    <>
      <Input {...props} type="text" inputMode="numeric" autoComplete="off" pattern={TIME_PATTERN} placeholder="HH:MM" title="A time like 09:30"
        role="combobox" aria-expanded={open} aria-controls={`${id}-times`} aria-autocomplete="list" style={{ anchorName: anchor } as CSSProperties}
        value={value} onChange={e => onChange(e.target.value)} onFocus={show} onClick={show}
        onBlur={e => { if (!list.current?.contains(e.relatedTarget)) hide(); }}
        onKeyDown={e => {
          if (open && (e.key === 'Escape' || e.key === 'Enter')) {
            // Keeps Escape from also closing the dialog the field is in.
            e.preventDefault();
            hide();
          }
        }} />
      <div ref={list} id={`${id}-times`} popover="manual" role="listbox" aria-label="Times" className={styles.list}
        style={{ positionAnchor: anchor } as CSSProperties} onToggle={e => setOpen(e.newState === 'open')}>
        {QUARTER_HOURS.map(t => (
          <button key={t} type="button" role="option" tabIndex={-1} aria-selected={t === value} className={styles.option}
            onMouseDown={e => e.preventDefault()} onClick={() => { onChange(t); hide(); }}>{t}</button>
        ))}
      </div>
    </>
  );
}
