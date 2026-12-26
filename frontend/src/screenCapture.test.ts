import { beforeEach, expect, it, vi } from 'vitest';
import { getScreenCaptureAllowed, setScreenCaptureAllowed } from './screenCapture';

beforeEach(() => localStorage.clear());

it('blocks screenshots by default', () => {
  expect(getScreenCaptureAllowed()).toBe(false);
});

it('remembers allowing and blocking again', () => {
  setScreenCaptureAllowed(true);
  expect(getScreenCaptureAllowed()).toBe(true);
  setScreenCaptureAllowed(false);
  expect(getScreenCaptureAllowed()).toBe(false);
});

it('stays blocked when storage is blocked', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  setScreenCaptureAllowed(true);
  expect(getScreenCaptureAllowed()).toBe(false);
  vi.restoreAllMocks();
});
