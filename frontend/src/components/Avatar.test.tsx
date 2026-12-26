import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { avatarColor } from '../avatarColor';
import { Avatar } from './Avatar';

it('shows the first letter of the name, or of the email without one, on the user\'s color', () => {
  const { rerender } = render(<Avatar user={{ id: 'u1', email: 'bob@sea.dog', name: 'ann' }} />);
  const avatar = screen.getByTestId('avatar');
  expect(avatar.dataset.initial).toBe('A');
  expect(avatar.style.getPropertyValue('--avatar-bg')).toBe(avatarColor('u1'));
  expect(avatar.querySelector('img')).toBeNull();

  rerender(<Avatar user={{ id: 'u1', email: 'bob@sea.dog' }} />);
  expect(screen.getByTestId('avatar').dataset.initial).toBe('B');
});

it('keeps a color per user id', () => {
  expect(avatarColor('u1')).toBe(avatarColor('u1'));
  expect(new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(avatarColor)).size).toBeGreaterThan(1);
});

it('shows the uploaded photo', () => {
  render(<Avatar user={{ id: 'u1', email: 'a@sea.dog', avatarId: 'p1' }} />);
  expect(screen.getByTestId('avatar').querySelector('img')?.getAttribute('src')).toBe('/api/users/u1/avatars/p1');
});

it('badges how many more people there are, and keeps the name text clean', () => {
  render(<Avatar user={{ id: 'u1', email: 'a@sea.dog' }} more={2}>Ann</Avatar>);
  expect(screen.getByTestId('avatar').dataset.more).toBe('+2');
  expect(screen.getByText('Ann').parentElement?.textContent).toBe('Ann');
});

it('is a button when it opens something', () => {
  const onOpen = vi.fn();
  render(<Avatar user={{ id: 'u1', email: 'a@sea.dog', name: 'Ann' }} size="small" onOpen={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: "Show Ann's info" }));
  expect(onOpen).toHaveBeenCalledOnce();
});

it('is not a button otherwise', () => {
  render(<Avatar user={{ id: 'u1', email: 'a@sea.dog' }} />);
  expect(screen.queryByRole('button')).toBeNull();
});
