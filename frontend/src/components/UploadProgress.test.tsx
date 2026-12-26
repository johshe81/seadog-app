import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { UploadProgress } from './UploadProgress';
import styles from './UploadProgress.module.css';

it('names a lone photo or file without counting or a bar', () => {
  const { rerender } = render(<UploadProgress done={0} total={1} photos />);
  expect(screen.getByRole('status').textContent).toBe('Sending photo…');
  expect(document.querySelector(`.${styles.bar}`)).toBeNull();
  rerender(<UploadProgress done={0} total={1} />);
  expect(screen.getByRole('status').textContent).toBe('Sending file…');
});

it('counts the file being sent and fills the bar with those already sent', () => {
  render(<UploadProgress done={2} total={4} photos />);
  expect(screen.getByRole('status').textContent).toBe('Sending 3 of 4 photos…');
  expect((document.querySelector(`.${styles.bar}`) as HTMLElement).style.getPropertyValue('--done')).toBe('0.5');
});

it('never counts past the last file once all are sent', () => {
  render(<UploadProgress done={3} total={3} />);
  expect(screen.getByRole('status').textContent).toBe('Sending 3 of 3 files…');
});
