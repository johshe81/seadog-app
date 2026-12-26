import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { EventDialog } from './EventDialog';

const friends = [{ id: 'ann', email: 'ann@sea.dog', name: 'Ann' }, { id: 'mary', email: 'mary@sea.dog' }];
const handlers = { onAnswer: vi.fn(), onRemove: vi.fn(), onDelete: vi.fn(), onClose: vi.fn() };

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
});

const checkbox = (name: string | RegExp) => screen.getByLabelText<HTMLInputElement>(name);
const filter = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Filter friends', hidden: true }), { target: { value } });

it('filters friends by name or email and keeps ticked ones invited while they are filtered out', () => {
  const onSave = vi.fn();
  render(<EventDialog meId="me" friends={friends} suggestions={[]} onSave={onSave} {...handlers} />);

  fireEvent.click(checkbox('Ann'));
  filter('MARY@');
  expect(checkbox('Ann').closest('label')!.hidden).toBe(true);
  expect(checkbox('mary@sea.dog').closest('label')!.hidden).toBe(false);

  filter('nobody');
  expect(screen.getByText('No friends match.')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Coffee' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create event', hidden: true }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ guests: ['ann'] }), true);
});

it('also filters guests who are no longer friends', () => {
  const at = new Date(2026, 10, 30, 12).toISOString();
  const event = {
    id: 'e1', ownerId: 'me', ownerName: 'Me', title: 'Lunch', description: '', address: '', startsAt: at, endsAt: at, firstStartsAt: at, firstEndsAt: at,
    guests: [{ id: 'old', name: 'Olga', answer: 'Accepted' as const }], reminders: [],
  };
  render(<EventDialog event={event} meId="me" friends={friends} suggestions={[]} onSave={vi.fn()} {...handlers} />);

  filter('olg');
  expect(checkbox(/^Olga/).closest('label')!.hidden).toBe(false);
  expect(checkbox('Ann').closest('label')!.hidden).toBe(true);
});

it('offers no filter without friends', () => {
  render(<EventDialog meId="me" friends={[]} suggestions={[]} onSave={vi.fn()} {...handlers} />);
  expect(screen.getByText('Add friends to invite them.')).toBeTruthy();
  expect(screen.queryByRole('searchbox', { hidden: true })).toBeNull();
});
