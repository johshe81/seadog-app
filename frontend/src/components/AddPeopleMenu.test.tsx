import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AddPeopleMenu } from './AddPeopleMenu';

const people = [{ id: '1', email: 'ann@sea.dog', name: 'Ann' }, { id: '2', email: 'mary@sea.dog' }];

it('filters friends and adds the chosen one', () => {
  const onAdd = vi.fn();
  render(<AddPeopleMenu people={people} onAdd={onAdd} />);

  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter friends', hidden: true }), { target: { value: 'MARY' } });
  expect(screen.queryByRole('button', { name: 'Add Ann', hidden: true })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add mary@sea.dog', hidden: true }));
  expect(onAdd).toHaveBeenCalledWith(people[1]);

  fireEvent.change(screen.getByRole('searchbox', { hidden: true }), { target: { value: 'nobody' } });
  expect(screen.getByText('No friends match.')).toBeTruthy();
});

it('says when everyone is already in the chat', () => {
  render(<AddPeopleMenu people={[]} onAdd={vi.fn()} />);
  expect(screen.getByText('All your friends are in this chat.')).toBeTruthy();
});

it('disables adding while pending', () => {
  render(<AddPeopleMenu people={people} pending onAdd={vi.fn()} />);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add Ann', hidden: true }).disabled).toBe(true);
});
