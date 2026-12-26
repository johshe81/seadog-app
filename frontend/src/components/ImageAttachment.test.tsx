import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ImageAttachment } from './ImageAttachment';
import styles from './ImageAttachment.module.css';

it('takes the photo’s shape once it loads', () => {
  render(<ImageAttachment src="/photo.png" />);
  const img = screen.getAllByRole('img', { name: 'Photo' })[0] as HTMLImageElement;
  expect(img.style.getPropertyValue('--ratio')).toBe('');

  vi.spyOn(img, 'naturalWidth', 'get').mockReturnValue(1200);
  vi.spyOn(img, 'naturalHeight', 'get').mockReturnValue(800);
  fireEvent.load(img);
  expect(img.style.getPropertyValue('--ratio')).toBe('1.5');
});

const openGallery = () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  render(<ImageAttachment src="/a.jpg" others={['/b.jpg', '/c.jpg', '/d.jpg']} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open 4 photos' }));
  return screen.getByRole('dialog', { hidden: true });
};
const shownPhoto = () => screen.getByRole('dialog', { hidden: true }).querySelector(`img.${styles.full}:not([hidden])`)!.getAttribute('src');

it('has every photo of the gallery in place before stepping, with only the current one shown', () => {
  const dialog = openGallery();
  const photos = [...dialog.querySelectorAll<HTMLImageElement>(`img.${styles.full}`)];
  expect(photos.map(img => img.getAttribute('src'))).toEqual(['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg']);
  expect(photos.map(img => img.hidden)).toEqual([false, true, true, true]);
  fireEvent.click(galleryButton('Next photo'));
  expect(photos.map(img => img.hidden)).toEqual([true, false, true, true]);
  expect(dialog.querySelectorAll(`img.${styles.full}`)[1]).toBe(photos[1]);
});
const galleryButton = (name: string) => screen.getByRole('button', { name, hidden: true });

it('stacks the photos sent with it behind it, at most two, and counts the rest', () => {
  render(<ImageAttachment src="/a.jpg" others={['/b.jpg', '/c.jpg', '/d.jpg']} />);
  const stack = screen.getByRole('button', { name: 'Open 4 photos' });
  expect([...stack.querySelectorAll(`.${styles.behind}`)].map(img => img.getAttribute('src'))).toEqual(['/b.jpg', '/c.jpg']);
  expect(stack.textContent).toBe('+3');
});

it('shows a lone photo without a stack, count or gallery controls', () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  render(<ImageAttachment src="/a.jpg" />);
  fireEvent.click(screen.getByRole('button', { name: 'Open photo' }));
  expect(document.querySelector(`.${styles.behind}`)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Next photo', hidden: true })).toBeNull();
  expect(screen.getByRole('dialog', { hidden: true }).getAttribute('aria-label')).toBe('Photo');
});

it('steps through every photo with next and back, wrapping around at both ends', () => {
  const dialog = openGallery();
  expect(shownPhoto()).toBe('/a.jpg');
  expect(dialog.getAttribute('aria-label')).toBe('Photo 1 of 4');
  expect(dialog.textContent).toContain('1 / 4');

  fireEvent.click(galleryButton('Next photo'));
  expect(shownPhoto()).toBe('/b.jpg');
  expect(dialog.textContent).toContain('2 / 4');
  fireEvent.click(galleryButton('Previous photo'));
  fireEvent.click(galleryButton('Previous photo'));
  expect(shownPhoto()).toBe('/d.jpg');
  fireEvent.click(galleryButton('Next photo'));
  expect(shownPhoto()).toBe('/a.jpg');
});

it('steps with the arrow keys and swipes, ignoring short drags', () => {
  const dialog = openGallery();
  fireEvent.keyDown(dialog, { key: 'ArrowRight' });
  fireEvent.keyDown(dialog, { key: 'ArrowRight' });
  expect(shownPhoto()).toBe('/c.jpg');
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
  expect(shownPhoto()).toBe('/b.jpg');

  const gallery = dialog.querySelector(`.${styles.gallery}`)!;
  fireEvent.pointerDown(gallery, { clientX: 300 });
  fireEvent.pointerUp(gallery, { clientX: 200 });
  expect(shownPhoto()).toBe('/c.jpg');
  fireEvent.pointerDown(gallery, { clientX: 200 });
  fireEvent.pointerUp(gallery, { clientX: 300 });
  expect(shownPhoto()).toBe('/b.jpg');
  fireEvent.pointerDown(gallery, { clientX: 200 });
  fireEvent.pointerUp(gallery, { clientX: 220 });
  expect(shownPhoto()).toBe('/b.jpg');
});

it('tells the viewer where the shown photo is, so the controls can sit around it, and follows the photo shown', () => {
  let resized = () => {};
  const observed: Element[] = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: () => void) { resized = cb; }
    observe(el: Element) { observed.push(el); }
    disconnect() { observed.length = 0; }
  });
  const dialog = openGallery();
  expect(dialog.classList.contains(styles.viewer)).toBe(true);
  const [first, second] = dialog.querySelectorAll<HTMLImageElement>(`img.${styles.full}`);
  expect(observed).toContain(first);
  vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 60, 300, 200));
  resized();
  expect(['top', 'right', 'bottom', 'left'].map(e => dialog.style.getPropertyValue(`--img-${e}`))).toEqual(['60px', '340px', '260px', '40px']);

  fireEvent.click(galleryButton('Next photo'));
  expect(observed).toContain(second);
  expect(observed).not.toContain(first);
  vi.unstubAllGlobals();
});

it('measures the gallery, not the lone photo it replaced, when the rest of a batch arrives after the first photo', () => {
  const observed: Element[] = [];
  vi.stubGlobal('ResizeObserver', class {
    observe(el: Element) { observed.push(el); }
    disconnect() { observed.length = 0; }
  });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  const { rerender } = render(<ImageAttachment src="/a.jpg" />);
  const lone = screen.getByRole('dialog', { hidden: true }).querySelector(`img.${styles.full}`)!;
  expect(observed).toContain(lone);

  rerender(<ImageAttachment src="/a.jpg" others={['/b.jpg']} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open 2 photos' }));
  const first = screen.getByRole('dialog', { hidden: true }).querySelector(`img.${styles.full}`)!;
  expect(first).not.toBe(lone);
  expect(observed).toContain(first);
  expect(observed).not.toContain(lone);
  expect(galleryButton('Next photo')).toBeTruthy();
  vi.unstubAllGlobals();
});

it('opens again at the first photo', () => {
  openGallery();
  fireEvent.click(galleryButton('Next photo'));
  fireEvent.click(screen.getByRole('button', { name: 'Open 4 photos' }));
  expect(shownPhoto()).toBe('/a.jpg');
});

it('waits as a skeleton in its saved shape until it loads', () => {
  render(<ImageAttachment src="/photo.png" width={400} height={200} />);
  const button = screen.getByRole('button', { name: 'Open photo' });
  const img = screen.getAllByRole('img', { name: 'Photo' })[0] as HTMLImageElement;
  expect(img.style.getPropertyValue('--ratio')).toBe('2');
  expect(button.classList.contains(styles.loading)).toBe(true);

  fireEvent.load(img);
  expect(button.classList.contains(styles.loading)).toBe(false);
});
