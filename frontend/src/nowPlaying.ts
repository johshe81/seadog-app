import { useSyncExternalStore } from 'react';

export type Track = { src: string; title: string };
type NowPlaying = { track: Track | null; playing: boolean };

// Module state rather than React state, so the bottom player keeps playing across chats and pages.
let state: NowPlaying = { track: null, playing: false };
const listeners = new Set<() => void>();
const set = (next: Partial<NowPlaying>) => {
  state = { ...state, ...next };
  listeners.forEach(l => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

export const useNowPlaying = () => useSyncExternalStore(subscribe, () => state);

/** Opens the clip in the bottom player and plays it, or pauses/resumes it when it's the clip already loaded. */
export const playClip = (track: Track) =>
  set(state.track?.src === track.src ? { playing: !state.playing } : { track, playing: true });

export const setPlaying = (playing: boolean) => {
  if (playing !== state.playing) set({ playing });
};

export const closePlayer = () => set({ track: null, playing: false });
