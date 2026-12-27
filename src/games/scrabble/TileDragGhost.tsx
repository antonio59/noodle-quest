import { createPortal } from 'react-dom';
import { TILE_SCORES } from './logic';
import type { TileDrag } from './useTileDrag';

/**
 * The tile that follows the pointer while dragging. Sits a little above the
 * finger so it stays visible; the drop point is the pointer itself.
 * Portalled to <body> so no transformed ancestor can offset `position: fixed`.
 */
export function TileDragGhost({ drag }: { drag: TileDrag | null }) {
  if (!drag) return null;
  return createPortal(
    <div
      aria-hidden
      className="fixed z-[100] pointer-events-none w-11 h-12 rounded-lg bg-amber-200 text-amber-900 font-bold text-lg flex flex-col items-center justify-center shadow-2xl ring-2 ring-accent"
      style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, -115%) rotate(-4deg)' }}
    >
      <span className="leading-none">{drag.letter}</span>
      <span className="text-[9px] leading-none mt-0.5 text-amber-700">{TILE_SCORES[drag.letter]}</span>
    </div>,
    document.body,
  );
}
