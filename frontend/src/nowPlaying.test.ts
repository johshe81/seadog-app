import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { closePlayer, playClip, setPlaying, useNowPlaying } from './nowPlaying';

afterEach(closePlayer);

const song = { src: '/files/song', title: 'Song' };

it('opens and plays a clip, toggles it when played again, and switches to another clip', () => {
  const { result } = renderHook(useNowPlaying);
  expect(result.current).toEqual({ track: null, playing: false });

  act(() => playClip(song));
  expect(result.current).toEqual({ track: song, playing: true });

  act(() => playClip(song));
  expect(result.current.playing).toBe(false);
  act(() => playClip(song));
  expect(result.current.playing).toBe(true);

  const other = { src: '/files/other', title: 'Other' };
  act(() => playClip(other));
  expect(result.current).toEqual({ track: other, playing: true });
});

it('follows the player pausing, and closing clears the clip', () => {
  const { result } = renderHook(useNowPlaying);
  act(() => playClip(song));
  act(() => setPlaying(false));
  expect(result.current).toEqual({ track: song, playing: false });

  act(closePlayer);
  expect(result.current).toEqual({ track: null, playing: false });
});
