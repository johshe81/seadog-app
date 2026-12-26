import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LinkPreview } from './LinkPreview';

it('shows the title and image as one link to the page', () => {
  render(<LinkPreview url="https://a.b/x" title="Launch" image="/files/img" />);

  const link = screen.getByRole('link', { name: 'Launch' });
  expect(link.getAttribute('href')).toBe('https://a.b/x');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  expect(link.querySelector('img')?.getAttribute('src')).toBe('/files/img');
});

it('names an image-only preview after its url', () => {
  render(<LinkPreview url="https://a.b/x" image="/files/img" />);

  expect(screen.getByRole('link', { name: 'https://a.b/x' })).toBeTruthy();
});

it('renders nothing without a title or image', () => {
  const { container } = render(<LinkPreview url="https://a.b/x" title="" />);

  expect(container.innerHTML).toBe('');
});
