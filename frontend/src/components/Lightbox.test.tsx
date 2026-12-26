import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Lightbox } from './Lightbox';

const renderBox = (children = <><input aria-label="Hidden" hidden /><button>First</button><button>Middle</button></>) =>
  render(<Lightbox ref={d => d?.setAttribute('open', '')} label="Box">{children}</Lightbox>);
const button = (name: string) => screen.getByRole('button', { name, hidden: true });

it('wraps Tab from the close button to the first control, skipping hidden ones', () => {
  renderBox();
  button('Close').focus();
  expect(fireEvent.keyDown(button('Close'), { key: 'Tab' })).toBe(false);
  expect(document.activeElement).toBe(button('First'));
});

it('wraps Shift+Tab from the first control to the close button', () => {
  renderBox();
  button('First').focus();
  expect(fireEvent.keyDown(button('First'), { key: 'Tab', shiftKey: true })).toBe(false);
  expect(document.activeElement).toBe(button('Close'));
});

it('leaves Tab between inner controls to the browser', () => {
  renderBox();
  button('First').focus();
  expect(fireEvent.keyDown(button('First'), { key: 'Tab' })).toBe(true);
  expect(fireEvent.keyDown(button('First'), { key: 'Enter', shiftKey: true })).toBe(true);
  expect(document.activeElement).toBe(button('First'));
});

it('adds the given classes to the dialog', () => {
  render(<Lightbox ref={d => d?.setAttribute('open', '')} label="Box" className="viewer"><img alt="Photo" /></Lightbox>);
  const dialog = screen.getByRole('dialog', { hidden: true });
  expect(dialog.classList.contains('viewer')).toBe(true);
  expect(dialog.classList.length).toBe(2);
});

it('passes keys pressed inside it to onKeyDown', () => {
  const onKeyDown = vi.fn();
  render(<Lightbox ref={d => d?.setAttribute('open', '')} label="Box" onKeyDown={onKeyDown}><button>First</button></Lightbox>);
  fireEvent.keyDown(button('First'), { key: 'ArrowRight' });
  expect(onKeyDown.mock.calls[0][0].key).toBe('ArrowRight');
});

it('keeps Tab on the close button when it is the only control', () => {
  renderBox(<img alt="Photo" />);
  button('Close').focus();
  expect(fireEvent.keyDown(button('Close'), { key: 'Tab' })).toBe(false);
  expect(fireEvent.keyDown(button('Close'), { key: 'Tab', shiftKey: true })).toBe(false);
  expect(document.activeElement).toBe(button('Close'));
});
