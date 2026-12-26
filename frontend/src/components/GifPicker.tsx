import { useEffect, useId, useState } from 'react';
import { api, message, type GifResult } from '../api';
import { Button } from './Button';
import styles from './GifPicker.module.css';
import { Input } from './Input';
import { Note } from './Note';
import './tokens.css';

type GifPickerProps = {
  disabled?: boolean;
  onPick: (gif: GifResult) => void;
};

const SEARCH_DELAY_MS = 300;

export function GifPicker({ disabled, onPick }: GifPickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<GifResult[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<{ results: GifResult[] }>(`/api/gifs?q=${encodeURIComponent(q.trim())}`).then(
        r => { if (!stale) { setResults(r.results); setError(''); } },
        e => { if (!stale) setError(message(e)); },
      );
    }, q.trim() ? SEARCH_DELAY_MS : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [open, q]);

  return (
    <>
      <Button type="button" variant="icon" className={styles.trigger} icon="gif" aria-label="Send a GIF" title="GIF" disabled={disabled} popoverTarget={id} />
      <div id={id} popover="auto" className={styles.popover} onToggle={e => { setOpen(e.newState === 'open'); if (e.newState === 'closed') setQ(''); }}>
        <div className={styles.search} role="search">
          <Input type="search" aria-label="Search GIFs" placeholder="Search KLIPY" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className={styles.scroller}>
          {error ? <Note tone="error">{error}</Note>
            : !results ? <Note>Loading GIFs…</Note>
            : results.length === 0 ? <Note>No GIFs match.</Note>
            : (
              <div className={styles.grid}>
                {open && results.map(gif => (
                  <button key={gif.url} type="button" className={styles.gif} aria-label={gif.title || 'GIF'} title={gif.title ?? undefined} popoverTarget={id} popoverTargetAction="hide" onClick={() => onPick(gif)}>
                    <img src={gif.previewUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  </button>
                ))}
              </div>
            )}
        </div>
        <Note>Powered by KLIPY</Note>
      </div>
    </>
  );
}
