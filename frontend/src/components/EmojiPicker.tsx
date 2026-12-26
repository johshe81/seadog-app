import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { loadEmojis, recentEmojis, rememberEmoji, searchEmojis, type EmojiGroup } from '../emoji';
import { Button } from './Button';
import styles from './EmojiPicker.module.css';
import { Heading } from './Heading';
import { Input } from './Input';
import { Note } from './Note';
import './tokens.css';

type EmojiPickerProps = {
  disabled?: boolean;
  onPick: (emoji: string) => void;
};

const TAB_ICONS: Record<string, string> = {
  Recent: '🕘', 'Smileys & Emotion': '😀', 'People & Body': '👋', 'Animals & Nature': '🐶', 'Food & Drink': '🍔',
  'Travel & Places': '✈️', Activities: '⚽', Objects: '💡', Symbols: '❤️', Flags: '🏁',
};

export function EmojiPicker({ disabled, onPick }: EmojiPickerProps) {
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<EmojiGroup[]>();
  const [failed, setFailed] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    let stale = false;
    loadEmojis().then(g => { if (!stale) setGroups(g); }, () => {});
    return () => { stale = true; };
  }, []);
  const names = useMemo(() => new Map(groups?.flatMap(g => g.emojis.map(e => [e.emoji, e.name]))), [groups]);

  const toggle = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen) return setQ('');
    // Read on open, not per pick, so the grid doesn't reshuffle under the pointer.
    setRecent(recentEmojis());
    if (!groups) loadEmojis().then(setGroups, () => setFailed(true));
  };

  const recentGroup = { name: 'Recent', emojis: recent.filter(e => names.has(e)).map(e => ({ emoji: e, name: names.get(e)! })) };
  const sections = !groups ? [] : q.trim()
    ? [{ name: 'Results', emojis: searchEmojis(groups, q) }]
    : [recentGroup, ...groups].filter(g => g.emojis.length > 0);

  return (
    <>
      <Button type="button" variant="icon" className={styles.trigger} icon="smile" aria-label="Insert emoji" title="Emoji" disabled={disabled} popoverTarget={id} />
      <div id={id} popover="auto" className={styles.popover} onToggle={e => toggle(e.newState === 'open')}>
        <div className={styles.search} role="search">
          <Input type="search" aria-label="Search emojis" placeholder="Search emojis…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {!q.trim() && groups && (
          <nav className={styles.tabs} aria-label="Emoji categories">
            {sections.map((g, i) => (
              <button key={g.name} type="button" className={styles.emoji} aria-label={g.name} title={g.name}
                onClick={() => {
                  const section = document.getElementById(`${id}-${i}`);
                  if (scroller.current && section) scroller.current.scrollTop = section.offsetTop;
                }}>
                {TAB_ICONS[g.name] ?? g.emojis[0].emoji}
              </button>
            ))}
          </nav>
        )}
        <div ref={scroller} className={styles.scroller}>
          {failed ? <Note tone="error">Couldn't load emojis.</Note>
            : !groups ? <Note>Loading emojis…</Note>
            : sections[0]?.emojis.length === 0 ? <Note>No emojis match.</Note>
            : open && sections.map((g, i) => (
              <section key={g.name} id={`${id}-${i}`} aria-label={g.name}>
                <div className={styles.label}><Heading level={3}>{g.name}</Heading></div>
                <div className={styles.grid}>
                  {g.emojis.map(e => (
                    <button key={e.emoji} type="button" className={styles.emoji} aria-label={e.name} title={e.name}
                      onClick={() => { rememberEmoji(e.emoji); onPick(e.emoji); }}>
                      {e.emoji}
                    </button>
                  ))}
                </div>
              </section>
            ))}
        </div>
      </div>
    </>
  );
}
