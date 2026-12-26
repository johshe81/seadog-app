const SMILEYS: Record<string, string> = {
  ':)': '🙂', ':-)': '🙂', ':D': '😀', ':-D': '😀', ';)': '😉', ';-)': '😉', ':(': '🙁', ':-(': '🙁',
  ":'(": '😢', ':P': '😛', ':-P': '😛', ':p': '😛', ':O': '😮', ':o': '😮', '<3': '❤️', ':*': '😘', 'B)': '😎', ':|': '😐',
};

const escaped = Object.keys(SMILEYS).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
// Only whole tokens, so URLs like http://x and text like "(a:b)" stay untouched.
const SMILEY_RE = new RegExp(`(^|\\s)(${escaped})(?=\\s|$)`, 'g');

export const emojify = (text: string) => text.replace(SMILEY_RE, (_, pre: string, s: string) => pre + SMILEYS[s]);

export type Emoji = { emoji: string; name: string };
export type EmojiGroup = { name: string; emojis: Emoji[] };

// ponytail: emojis newer than the device's font render as boxes; raise as devices catch up.
const MAX_EMOJI_VERSION = 15.1;

let loading: Promise<EmojiGroup[]> | undefined;

// Shared and cached, so the picker can preload on mount and opening reuses it; a failure clears it to retry next time.
export function loadEmojis(): Promise<EmojiGroup[]> {
  loading ??= import('unicode-emoji-json/data-by-group.json').then(({ default: groups }) => groups.map(g => ({
    name: g.name,
    emojis: g.emojis.filter(e => Number(e.emoji_version) <= MAX_EMOJI_VERSION).map(({ emoji, name }) => ({ emoji, name })),
  })));
  loading.catch(() => { loading = undefined; });
  return loading;
}

export function searchEmojis(groups: EmojiGroup[], query: string): Emoji[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return groups.flatMap(g => g.emojis).filter(e => words.every(w => e.name.includes(w)));
}

const KEY = 'recentEmojis';
const MAX_RECENT = 14;

export function recentEmojis(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((e): e is string => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberEmoji(emoji: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([emoji, ...recentEmojis().filter(e => e !== emoji)].slice(0, MAX_RECENT)));
  } catch { /* storage blocked: order resets next load */ }
}
