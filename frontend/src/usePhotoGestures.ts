import { useCallback, useRef, type PointerEvent, type RefObject } from 'react';

type Point = { x: number; y: number };

const MAX_ZOOM = 5;
const SWIPE_PX = 40;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const middle = ([a, b = a]: Point[]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = ([a, b]: Point[]) => b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;

export const isPageZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

/** Pinch to zoom `img`, drag to move around it while zoomed, swipe sideways while not. The photo must be centered in `box`, which
 * fills the screen and gets the zoom as `--zoom`, `--pan-x` and `--pan-y`. Zooming the page instead would leave the chat zoomed. */
export function usePhotoGestures(box: RefObject<HTMLElement | null>, img: HTMLElement | null, onSwipe: (by: 1 | -1) => void) {
  const fingers = useRef(new Map<number, Point>());
  const zoom = useRef({ scale: 1, x: 0, y: 0 });
  const swipeFrom = useRef<Point | null>(null);

  const apply = useCallback((scale: number, x: number, y: number) => {
    zoom.current = { scale, x, y };
    box.current?.style.setProperty('--zoom', `${scale}`);
    box.current?.style.setProperty('--pan-x', `${x}px`);
    box.current?.style.setProperty('--pan-y', `${y}px`);
  }, [box]);
  const resetZoom = useCallback(() => apply(1, 0, 0), [apply]);

  const lift = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    const from = swipeFrom.current;
    swipeFrom.current = null;
    return from;
  };

  return {
    resetZoom,
    gestures: {
      onPointerDown: (e: PointerEvent) => {
        // The first finger of a new gesture: forgets any whose lift was never reported, e.g. as its photo was removed.
        if (e.isPrimary) fingers.current.clear();
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        swipeFrom.current = fingers.current.size === 1 && zoom.current.scale === 1 && !isPageZoomed() ? { x: e.clientX, y: e.clientY } : null;
      },
      onPointerMove: (e: PointerEvent) => {
        if (!img || !fingers.current.has(e.pointerId) || isPageZoomed()) return;
        const before = [...fingers.current.values()].slice(0, 2);
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const after = [...fingers.current.values()].slice(0, 2);
        const [from, to] = [middle(before), middle(after)];
        const { scale, x, y } = zoom.current;
        const next = clamp(scale * distance(after) / distance(before), 1, MAX_ZOOM);
        // Keeps what's between the fingers under them, without dragging the photo's edge into the screen.
        const pan = (offset: number, start: number, end: number, screen: number, size: number) => {
          const room = Math.max(0, (size * next - screen) / 2);
          return clamp(end - screen / 2 - (start - screen / 2 - offset) * next / scale, -room, room);
        };
        const { clientWidth, clientHeight } = e.currentTarget;
        apply(next, pan(x, from.x, to.x, clientWidth, img.offsetWidth), pan(y, from.y, to.y, clientHeight, img.offsetHeight));
      },
      onPointerUp: (e: PointerEvent) => {
        const from = lift(e);
        if (!from) return;
        const dx = e.clientX - from.x;
        if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - from.y)) onSwipe(dx < 0 ? 1 : -1);
      },
      onPointerCancel: (e: PointerEvent) => { lift(e); },
    },
  };
}
