import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ChatTitle } from './ChatTitle';

const edit = (title: string) => {
  const onRename = vi.fn();
  render(<ChatTitle title={title} onRename={onRename} />);
  fireEvent.click(screen.getByRole('button', { name: title || 'Add a title' }));
  return { onRename, input: screen.getByRole<HTMLInputElement>('textbox', { name: 'Chat title' }) };
};

it('renames with the trimmed title on blur', () => {
  const { onRename, input } = edit('Old');
  fireEvent.change(input, { target: { value: '  New  ' } });
  fireEvent.blur(input);
  expect(onRename).toHaveBeenCalledWith('New');
  expect(screen.getByRole('button', { name: 'Old' })).toBeTruthy();
});

it('does not rename when unchanged', () => {
  const { onRename, input } = edit('Same');
  fireEvent.blur(input);
  expect(onRename).not.toHaveBeenCalled();
});

it('Escape restores the old title', () => {
  const { onRename, input } = edit('Old');
  fireEvent.change(input, { target: { value: 'New' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input.value).toBe('Old');
  fireEvent.blur(input);
  expect(onRename).not.toHaveBeenCalled();
});

it('an empty title prompts to add one, and clearing resets to the default', () => {
  const { onRename, input } = edit('');
  expect(input.maxLength).toBe(120);
  fireEvent.blur(input);
  expect(onRename).not.toHaveBeenCalled();

  const second = edit('Trip');
  fireEvent.change(second.input, { target: { value: ' ' } });
  fireEvent.blur(second.input);
  expect(second.onRename).toHaveBeenCalledWith('');
});
