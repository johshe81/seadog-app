import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MediaSession, type ActionHandler } from '@capgo/capacitor-media-session';
import { AudioPlayer } from './AudioPlayer';

vi.mock('@capgo/capacitor-media-session', () => ({
  MediaSession: {
    setMetadata: vi.fn(async () => {}),
    setPlaybackState: vi.fn(async () => {}),
    setActionHandler: vi.fn(async () => {}),
    setPositionState: vi.fn(async () => {}),
  },
}));

// jsdom has no media playback, so play/pause just flip `paused` and fire the events a browser would.
beforeEach(() => {
  let paused = true;
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    paused = false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    paused = true;
    this.dispatchEvent(new Event('pause'));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const setup = (playing: boolean) => {
  const handlers = { onPlayingChange: vi.fn(), onClose: vi.fn() };
  const view = render(<AudioPlayer src="/files/song" title="song.mp3" playing={playing} {...handlers} />);
  return { ...handlers, rerender: (p: boolean) => view.rerender(<AudioPlayer src="/files/song" title="song.mp3" playing={p} {...handlers} />) };
};

it('starts playing when opened as playing, and pauses when told to', () => {
  const { onPlayingChange, rerender } = setup(true);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  expect(onPlayingChange).toHaveBeenLastCalledWith(true);

  rerender(false);
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
  expect(onPlayingChange).toHaveBeenLastCalledWith(false);
});

it('asks to toggle from its own play button, and closes', () => {
  const { onPlayingChange, onClose } = setup(false);
  expect(screen.getByText('song.mp3')).toBeTruthy();
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  expect(onPlayingChange).toHaveBeenLastCalledWith(true);

  fireEvent.click(screen.getByRole('button', { name: 'Close player' }));
  expect(onClose).toHaveBeenCalled();
});

it('rewinds to the beginning when the clip finishes', () => {
  const { onPlayingChange } = setup(true);
  const audio = document.querySelector('audio')!;
  let time = 30;
  vi.spyOn(audio, 'currentTime', 'get').mockImplementation(() => time);
  vi.spyOn(audio, 'currentTime', 'set').mockImplementation(v => { time = v; });

  fireEvent(audio, new Event('ended'));
  expect(time).toBe(0);
  expect(onPlayingChange).toHaveBeenLastCalledWith(false);
});

it('reports a blocked play as paused', async () => {
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('NotAllowedError'));
  const { onPlayingChange } = setup(true);
  await vi.waitFor(() => expect(onPlayingChange).toHaveBeenLastCalledWith(false));
});

it('shows the clip in the OS media controls and follows their play, pause and stop', () => {
  const { onPlayingChange, onClose, rerender } = setup(false);
  expect(MediaSession.setMetadata).toHaveBeenCalledWith(expect.objectContaining({ title: 'song.mp3', artwork: [expect.objectContaining({ src: '/icon.png' })] }));
  expect(MediaSession.setPlaybackState).toHaveBeenLastCalledWith({ playbackState: 'paused' });

  const handler = (action: string) => vi.mocked(MediaSession.setActionHandler).mock.calls.find(([o, h]) => o.action === action && h)![1] as ActionHandler;
  handler('play')({ action: 'play' });
  expect(onPlayingChange).toHaveBeenLastCalledWith(true);
  handler('pause')({ action: 'pause' });
  expect(onPlayingChange).toHaveBeenLastCalledWith(false);
  handler('stop')({ action: 'stop' });
  expect(onClose).toHaveBeenCalled();

  rerender(true);
  expect(MediaSession.setPlaybackState).toHaveBeenLastCalledWith({ playbackState: 'playing' });
});
