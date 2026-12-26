import { useSyncExternalStore, type MouseEvent } from 'react';

const currentUrl = () => location.pathname + location.search;

function subscribe(onChange: () => void) {
  addEventListener('popstate', onChange);
  return () => removeEventListener('popstate', onChange);
}

export const useUrl = () => useSyncExternalStore(subscribe, currentUrl);

export function navigate(url: string, replace = false) {
  if (url === currentUrl()) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  dispatchEvent(new PopStateEvent('popstate'));
}

const backHandlers: (() => void)[] = [];

/** Makes the back gesture undo `close`'s state (like editing a message) before leaving the page; returns the unsubscribe. */
export function onBack(close: () => void) {
  backHandlers.push(close);
  return () => {
    const i = backHandlers.indexOf(close);
    if (i >= 0) backHandlers.splice(i, 1);
  };
}

/** Android's back gesture closes the open menu or dialog, then any state registered with `onBack`, else does what the on-screen back buttons do; false on the chat list, where there's nowhere left to go. */
export function goBack() {
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
  if (dialog) {
    dialog.close();
    return true;
  }
  const popover = document.querySelector<HTMLElement>(':popover-open');
  if (popover) {
    popover.hidePopover();
    return true;
  }
  const close = backHandlers[backHandlers.length - 1];
  if (close) {
    close();
    return true;
  }
  if (location.pathname === '/') return false;
  navigate('/');
  return true;
}

export function followLink(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(e.currentTarget.pathname + e.currentTarget.search);
}
