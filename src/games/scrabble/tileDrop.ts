// Drag-and-drop rules for Scrabble tiles, as a pure function of the current
// layout. Only tiles placed this turn can move; earlier words are locked.

const SIZE = 15;

export type DragSource =
  | { kind: 'rack'; index: number }
  | { kind: 'board'; r: number; c: number };

export type DropTarget =
  | { kind: 'cell'; r: number; c: number }
  /** `index` is the rack slot dropped on, or null for the rack as a whole (append). */
  | { kind: 'rack'; index: number | null };

export interface TileLayout {
  board: (string | null)[][];
  rack: string[];
  /** Cells holding tiles placed this turn ("r,c"). */
  placed: ReadonlySet<string>;
}

const keyOf = (r: number, c: number) => `${r},${c}`;
const onBoard = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

function insertAt<T>(list: readonly T[], index: number | null, item: T): T[] {
  const at = index === null ? list.length : Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), item, ...list.slice(at)];
}

/** The layout after the drop, or null if the drop isn't allowed / changes nothing. */
export function applyTileDrop(
  layout: TileLayout,
  locked: ReadonlySet<string>,
  source: DragSource,
  target: DropTarget,
): TileLayout | null {
  const board = layout.board.map(row => [...row]);
  const placed = new Set(layout.placed);
  let rack = [...layout.rack];
  let letter: string;

  // Lift the tile from where it started.
  if (source.kind === 'rack') {
    if (source.index < 0 || source.index >= rack.length) return null;
    if (target.kind === 'rack' && target.index === source.index) return null;
    letter = rack[source.index];
    rack = rack.filter((_, i) => i !== source.index);
  } else {
    const from = keyOf(source.r, source.c);
    const tile = onBoard(source.r, source.c) ? board[source.r][source.c] : null;
    if (!tile || locked.has(from) || !placed.has(from)) return null;
    if (target.kind === 'cell' && target.r === source.r && target.c === source.c) return null;
    letter = tile;
    board[source.r][source.c] = null;
    placed.delete(from);
  }

  // Put it down.
  if (target.kind === 'cell') {
    if (!onBoard(target.r, target.c) || board[target.r][target.c]) return null;
    const to = keyOf(target.r, target.c);
    if (locked.has(to)) return null;
    board[target.r][target.c] = letter;
    placed.add(to);
  } else {
    // The tile takes the slot it was dropped on; the others shift along.
    rack = insertAt(rack, target.index, letter);
  }

  return { board, rack, placed };
}
