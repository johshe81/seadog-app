import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GifImage } from './GifImage';
import styles from './GifImage.module.css';

const drawImage = vi.fn();
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  drawImage.mockClear();
});

const props = { src: 'https://static.klipy.com/a.gif', width: 200, height: 150, alt: 'Party' };

it('freezes the current frame when paused and animates again when not', () => {
  const { rerender } = render(<GifImage {...props} />);
  const gif = screen.getByRole('img', { name: 'Party' });
  expect(gif.tagName).toBe('IMG');

  rerender(<GifImage {...props} paused />);
  expect(drawImage).toHaveBeenCalledWith(gif, 0, 0);
  expect(screen.getByRole('img', { name: 'Party' }).tagName).toBe('CANVAS');

  rerender(<GifImage {...props} />);
  expect(screen.getByRole('img', { name: 'Party' }).tagName).toBe('IMG');
});

it('freezes a GIF that loads while paused', () => {
  render(<GifImage {...props} paused />);
  drawImage.mockClear();
  fireEvent.load(document.querySelector('img')!);
  expect(drawImage).toHaveBeenCalled();
});

it('waits as a skeleton until it loads', () => {
  render(<GifImage {...props} />);
  const box = screen.getByRole('img', { name: 'Party' }).parentElement!;
  expect(box.classList.contains(styles.loading)).toBe(true);
  fireEvent.load(screen.getByRole('img', { name: 'Party' }));
  expect(box.classList.contains(styles.loading)).toBe(false);
});
