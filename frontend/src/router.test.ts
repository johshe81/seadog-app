import type { MouseEvent } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { followLink, goBack, navigate, onBack } from './router';

beforeEach(() => history.replaceState(null, '', '/'));

it('pushes a new url and notifies listeners', () => {
  const onChange = vi.fn();
  addEventListener('popstate', onChange);
  const length = history.length;

  navigate('/chat/1?x=2');

  expect(location.pathname + location.search).toBe('/chat/1?x=2');
  expect(history.length).toBe(length + 1);
  expect(onChange).toHaveBeenCalledOnce();
  removeEventListener('popstate', onChange);
});

it('replaces instead of pushing when asked', () => {
  const length = history.length;
  navigate('/friends', true);
  expect(location.pathname).toBe('/friends');
  expect(history.length).toBe(length);
});

it('ignores navigation to the current url', () => {
  const onChange = vi.fn();
  addEventListener('popstate', onChange);
  navigate('/');
  expect(onChange).not.toHaveBeenCalled();
  removeEventListener('popstate', onChange);
});

const click = (init: Partial<MouseEvent<HTMLAnchorElement>>) => {
  const a = document.createElement('a');
  a.href = '/chat/9?q=1';
  const e = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, currentTarget: a, preventDefault: vi.fn(), ...init };
  followLink(e as unknown as MouseEvent<HTMLAnchorElement>);
  return e.preventDefault;
};

it('follows plain left clicks client-side', () => {
  expect(click({})).toHaveBeenCalled();
  expect(location.pathname + location.search).toBe('/chat/9?q=1');
});

it('leaves modified and non-left clicks to the browser', () => {
  for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])
    expect(click(init)).not.toHaveBeenCalled();
  expect(location.pathname).toBe('/');
});

it('goes back to the chat list from any other page', () => {
  navigate('/settings');
  expect(goBack()).toBe(true);
  expect(location.pathname).toBe('/');
});

it('has nowhere to go back to from the chat list', () => {
  expect(goBack()).toBe(false);
  expect(location.pathname).toBe('/');
});

it('closes an open dialog before leaving the page', () => {
  navigate('/settings');
  const dialog = document.body.appendChild(document.createElement('dialog'));
  dialog.open = true;
  dialog.close = vi.fn();
  expect(goBack()).toBe(true);
  expect(dialog.close).toHaveBeenCalled();
  expect(location.pathname).toBe('/settings');
  dialog.remove();
});

it('closes an open menu, even on the chat list', () => {
  // jsdom can't open popovers, so it never matches :popover-open.
  const menu = { hidePopover: vi.fn() };
  const query = vi.spyOn(document, 'querySelector').mockImplementation(s => s === ':popover-open' ? menu as unknown as HTMLElement : null);
  expect(goBack()).toBe(true);
  expect(menu.hidePopover).toHaveBeenCalled();
  query.mockRestore();
});

it('undoes the latest registered state before leaving the page, until it unsubscribes', () => {
  navigate('/settings');
  const close = vi.fn();
  const unsubscribe = onBack(close);
  expect(goBack()).toBe(true);
  expect(close).toHaveBeenCalledOnce();
  expect(location.pathname).toBe('/settings');
  unsubscribe();
  goBack();
  expect(close).toHaveBeenCalledOnce();
  expect(location.pathname).toBe('/');
});
