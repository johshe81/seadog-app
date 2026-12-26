import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { firstLink, linkify } from './linkify';

const links = (text: string) => {
  const { container } = render(<p>{linkify(text)}</p>);
  return { text: container.textContent, links: [...container.querySelectorAll('a')] };
};

it('turns http(s) URLs into links that open safely in a new tab', () => {
  const result = links('see https://sea.dog/a?b=1 and http://x.y');
  expect(result.text).toBe('see https://sea.dog/a?b=1 and http://x.y');
  expect(result.links.map(a => a.getAttribute('href'))).toEqual(['https://sea.dog/a?b=1', 'http://x.y']);
  expect(result.links[0].target).toBe('_blank');
  expect(result.links[0].rel).toBe('noopener noreferrer');
});

it('leaves trailing punctuation out of the link', () => {
  const result = links('Look (https://sea.dog/x).');
  expect(result.links[0].getAttribute('href')).toBe('https://sea.dog/x');
  expect(result.text).toBe('Look (https://sea.dog/x).');
});

it('ignores other schemes', () => {
  expect(links('javascript:alert(1) ftp://x.y').links).toHaveLength(0);
});

it('finds the first link, without trailing punctuation', () => {
  expect(firstLink('read (https://a.b/x), then https://c.d')).toBe('https://a.b/x');
  expect(firstLink('no links here')).toBeUndefined();
});
