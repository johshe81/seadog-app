import { useState } from 'react';
import { useFileSrc } from '../attachments';
import { clock } from '../clock';
import { Button } from './Button';
import styles from './AudioClip.module.css';
import './tokens.css';

type AudioClipProps = {
  src: string;
  /** Whether this clip is the one playing in the bottom player. */
  playing?: boolean;
  onToggle: () => void;
};

export function AudioClip({ src, playing, onToggle }: AudioClipProps) {
  const url = useFileSrc(src) || undefined;
  const [duration, setDuration] = useState(0);

  return (
    <div className={styles.clip}>
      <audio src={url} preload="metadata" onLoadedMetadata={e => setDuration(e.currentTarget.duration)} onDurationChange={e => setDuration(e.currentTarget.duration)} />
      <Button type="button" variant="icon" icon={playing ? 'pause' : 'play'} active={playing} aria-label={playing ? 'Pause audio' : 'Play audio'} onClick={onToggle} />
      <span className={styles.duration}>{clock(duration)}</span>
    </div>
  );
}
