// Pointer-based drag and drop for Scrabble tiles (mouse, touch and pen).
// A press only becomes a drag after the pointer travels a few pixels, so the
// existing tap-a-tile-then-tap-a-square flow keeps working unchanged.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragSource, DropTarget } from './tileDrop';

const DRAG_THRESHOLD_PX = 6;

export interface TileDrag {
  source: DragSource;
  letter: string;
  x: number;
  y: number;
  target: DropTarget | null;
}

/**
 * The drop target under a viewport point: a board square (`data-cell="r,c"`),
 * a rack slot (`data-rack-slot`), or the rack as a whole (`data-rack`).
 */
export function dropTargetAt(x: number, y: number): DropTarget | null {
  const el = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null;
  if (!el) return null;
  const cell = el.closest('[data-cell]');
  if (cell) {
    const [r, c] = (cell.getAttribute('data-cell') ?? '').split(',').map(Number);
    return Number.isInteger(r) && Number.isInteger(c) ? { kind: 'cell', r, c } : null;
  }
  const slot = el.closest('[data-rack-slot]');
  if (slot) return { kind: 'rack', index: Number(slot.getAttribute('data-rack-slot')) };
  return el.closest('[data-rack]') ? { kind: 'rack', index: null } : null;
}

interface Press {
  source: DragSource;
  letter: string;
  x: number;
  y: number;
  pointerId: number;
}

interface UseTileDragOptions {
  /** False when it isn't this player's turn (or the device is being passed). */
  enabled: boolean;
  onDrop: (source: DragSource, target: DropTarget) => void;
}

export function useTileDrag({ enabled, onDrop }: UseTileDragOptions) {
  const [drag, setDrag] = useState<TileDrag | null>(null);
  const pressRef = useRef<Press | null>(null);
  const dragRef = useRef<TileDrag | null>(null);
  const justDroppedRef = useRef(false);
  const onDropRef = useRef(onDrop);

  useEffect(() => {
    onDropRef.current = onDrop;
  }, [onDrop]);

  useEffect(() => {
    const update = (next: TileDrag | null) => {
      dragRef.current = next;
      setDrag(next);
    };

    const handleMove = (e: PointerEvent) => {
      const press = pressRef.current;
      if (!press || e.pointerId !== press.pointerId) return;
      if (!dragRef.current && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD_PX) return;
      update({
        source: press.source,
        letter: press.letter,
        x: e.clientX,
        y: e.clientY,
        target: dropTargetAt(e.clientX, e.clientY),
      });
    };

    const handleEnd = (e: PointerEvent) => {
      const press = pressRef.current;
      if (!press || e.pointerId !== press.pointerId) return;
      pressRef.current = null;
      const active = dragRef.current;
      if (!active) return; // a plain tap — the click handlers take it from here
      update(null);
      // Swallow the click the browser fires right after a drag ends.
      justDroppedRef.current = true;
      setTimeout(() => { justDroppedRef.current = false; }, 0);
      if (e.type !== 'pointerup') return;
      const target = dropTargetAt(e.clientX, e.clientY);
      if (target) onDropRef.current(active.source, target);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
    };
  }, []);

  /** Pointer-down handler for a draggable tile. */
  const pressTile = useCallback((source: DragSource, letter: string) => (e: React.PointerEvent) => {
    if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pressRef.current = { source, letter, x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  }, [enabled]);

  /** True right after a drag, so the trailing click doesn't also select or place. */
  const isClickAfterDrag = useCallback(() => justDroppedRef.current, []);

  return { drag: enabled ? drag : null, pressTile, isClickAfterDrag };
}
