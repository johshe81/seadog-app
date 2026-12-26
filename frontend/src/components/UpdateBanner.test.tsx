import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UpdateBanner } from './UpdateBanner';

it('offers Update when the app can install it', () => {
  const onUpdate = vi.fn();
  render(<UpdateBanner onUpdate={onUpdate} onClose={() => {}} />);

  fireEvent.click(screen.getByRole('button', { name: 'Update' }));

  expect(onUpdate).toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toContain('A new version of SeaDog is available.');
  expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
});

it('disables Update while downloading', () => {
  render(<UpdateBanner onUpdate={() => {}} updating onClose={() => {}} />);
  expect((screen.getByRole('button', { name: 'Update' }) as HTMLButtonElement).disabled).toBe(true);
});

it('shows why the update failed', () => {
  render(<UpdateBanner onUpdate={() => {}} error="Couldn't download the update." onClose={() => {}} />);
  expect(screen.getByRole('status').textContent).toContain("Couldn't download the update.");
});

it('tells other native apps to update themselves', () => {
  render(<UpdateBanner onClose={() => {}} />);
  expect(screen.getByRole('status').textContent).toContain('Update the app to get it.');
  expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
});
