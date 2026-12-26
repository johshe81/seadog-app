import type { ReactNode } from 'react';

const URL_PATTERN = /https?:\/\/[^\s<]+/gi;
const TRAILING_PUNCTUATION = /[.,!?:;)'"]+$/;

const links = (text: string) => [...text.matchAll(URL_PATTERN)].map(m => ({ url: m[0].replace(TRAILING_PUNCTUATION, ''), index: m.index }));

export function linkify(text: string) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const { url, index } of links(text)) {
    parts.push(text.slice(last, index));
    parts.push(<a key={index} href={url} target="_blank" rel="noopener noreferrer">{url}</a>);
    last = index + url.length;
  }
  parts.push(text.slice(last));
  return parts;
}

export const firstLink = (text: string): string | undefined => links(text)[0]?.url;
