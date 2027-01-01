import { MediaSession, type ActionHandler, type MediaSessionAction } from '@capgo/capacitor-media-session';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { apiBase } from '../api';
import { useFileSrc } from '../attachments';
import { clock } from '../clock';
import styles from './AudioPlayer.module.css';
import { Button } from './Button';
import './tokens.css';

const SKIP_SECONDS = 10;

const seekTo = (a: HTMLAudioElement | null, to: number) => {
  if (a) a.currentTime = Math.max(0, Math.min(to, a.duration || to));
};

type AudioPlayerProps = {
  src: string;
  /** Shown above the timeline and on the lock screen. */
  title: string;
  playing: boolean;
  /** Called with the element's actual state, including play/pause from the lock screen or headphones. */
  onPlayingChange: (playing: boolean) => void;
  onClose: () => void;
};

export function AudioPlayer({ src, title, playing, onPlayingChange, onClose }: AudioPlayerProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const url = useFileSrc(src) || undefined;
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const seek = (to: number) => seekTo(audio.current, to);

  useEffect(() => {
    const a = audio.current;
    if (!a || !url || playing !== a.paused) return;
    if (playing) a.play().catch(() => onPlayingChange(false));
    else a.pause();
  }, [playing, url, onPlayingChange]);

  // Lock screen, notification and headphone controls. Calls reject where there's no media session (old browsers, tests).
  useEffect(() => {
    const ignore = () => {};
    // The native side loads artwork itself and can't reach the app's bundled files, so it gets the server's copy.
    MediaSession.setMetadata({ title, artist: 'SeaDog', artwork: [{ src: `${apiBase}/icon.png`, sizes: '1024x1024', type: 'image/png' }] }).catch(ignore);
    const handlers: [MediaSessionAction, ActionHandler][] = [
      ['play', () => onPlayingChange(true)],
      ['pause', () => onPlayingChange(false)],
      ['stop', onClose],
      ['seekbackward', () => seekTo(audio.current, (audio.current?.currentTime ?? 0) - SKIP_SECONDS)],
      ['seekforward', () => seekTo(audio.current, (audio.current?.currentTime ?? 0) + SKIP_SECONDS)],
      ['seekto', d => d.seekTime != null && seekTo(audio.current, d.seekTime)],
    ];
    for (const [action, handler] of handlers) MediaSession.setActionHandler({ action }, handler).catch(ignore);
    return () => {
      for (const [action] of handlers) MediaSession.setActionHandler({ action }, null).catch(ignore);
      MediaSession.setPlaybackState({ playbackState: 'none' }).catch(ignore);
    };
  }, [title, onPlayingChange, onClose]);

  useEffect(() => {
    MediaSession.setPlaybackState({ playbackState: playing ? 'playing' : 'paused' }).catch(() => {});
  }, [playing]);

  // Sent on state changes only; the OS moves the position along itself while playing.
  const reportPosition = (a: HTMLAudioElement) => {
    if (Number.isFinite(a.duration)) MediaSession.setPositionState({ duration: a.duration, position: a.currentTime, playbackRate: a.playbackRate }).catch(() => {});
  };

  return (
    <section className={styles.player} aria-label="Audio player">
      <audio
        ref={audio}
        src={url}
        preload="metadata"
        onPlay={e => { onPlayingChange(true); reportPosition(e.currentTarget); }}
        onPause={e => { onPlayingChange(false); reportPosition(e.currentTarget); }}
        onEnded={e => { seekTo(e.currentTarget, 0); setTime(0); onPlayingChange(false); }}
        onSeeked={e => reportPosition(e.currentTarget)}
        onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={e => { setDuration(e.currentTarget.duration); reportPosition(e.currentTarget); }}
        onDurationChange={e => setDuration(e.currentTarget.duration)}
      />
      <div className={styles.header}>
        <span className={styles.title}>{title}</span>
        <Button type="button" variant="icon" icon="close" aria-label="Close player" title="Close" onClick={onClose} />
      </div>
      <div className={styles.timeline}>
        <span className={styles.time}>{clock(time)}</span>
        <input
          className={styles.progress}
          type="range"
          aria-label="Position"
          aria-valuetext={`${clock(time)} of ${clock(duration)}`}
          min={0}
          max={duration || 0}
          step="any"
          value={time}
          style={{ '--played': `${duration ? (time / duration) * 100 : 0}%` } as CSSProperties}
          onChange={e => seek(Number(e.target.value))}
        />
        <span className={styles.time}>{clock(duration)}</span>
      </div>
      <div className={styles.controls}>
        <Button type="button" variant="icon" icon="rewind" aria-label={`Back ${SKIP_SECONDS} seconds`} onClick={() => seek(time - SKIP_SECONDS)} />
        <Button type="button" variant="icon" icon={playing ? 'pause' : 'play'} active={playing} aria-label={playing ? 'Pause' : 'Play'} onClick={() => onPlayingChange(!playing)} />
        <Button type="button" variant="icon" icon="forward" aria-label={`Forward ${SKIP_SECONDS} seconds`} onClick={() => seek(time + SKIP_SECONDS)} />
      </div>
    </section>
  );
}
