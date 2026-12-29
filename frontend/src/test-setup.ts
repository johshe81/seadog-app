import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The 600,000-round PBKDF2 tests hog the CPU while other files run, which pushed findBy*/waitFor past the 1 s default.
configure({ asyncUtilTimeout: 5000 });

Element.prototype.scrollIntoView = () => {};
// jsdom's own says motion is fine, but it can't animate.
window.matchMedia = media => ({ matches: false, media }) as MediaQueryList;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

afterEach(cleanup);
