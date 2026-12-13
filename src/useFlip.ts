import { useRef, type Touch, type TouchEvent } from 'react';

// Only claim a deliberate one-finger horizontal turn. Leave scrolling, pinch zoom
// and Pencil strokes to the reader or the drawing canvas.
export function useFlip(turn: (direction: -1 | 1) => void) {
  const start = useRef<Touch | null>(null);
  return {
    onTouchStart(e: TouchEvent) { start.current = e.touches.length === 1 && !(e.target instanceof Element && e.target.closest('.file-ink')) ? e.touches[0] : null; },
    onTouchCancel() { start.current = null; },
    onTouchEnd(e: TouchEvent) {
      const a = start.current, b = e.changedTouches[0];
      start.current = null;
      if (!a || !b || a.identifier !== b.identifier || e.touches.length) return;
      const dx = b.clientX - a.clientX, dy = b.clientY - a.clientY;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > 2 * Math.abs(dy)) turn(dx < 0 ? 1 : -1);
    },
  };
}
