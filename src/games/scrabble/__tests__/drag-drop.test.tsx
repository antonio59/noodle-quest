import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ScrabbleGame from '@/games/scrabble';
import { clearDictionaryCache } from '@/games/scrabble/dictionary';

// Known rack: C A T X Y Z W.
vi.mock('@/games/scrabble/logic', async importOriginal => {
  const actual = await importOriginal<typeof import('@/games/scrabble/logic')>();
  return { ...actual, buildTilePool: () => ['C', 'A', 'T', 'X', 'Y', 'Z', 'W', ...Array<string>(60).fill('E')] };
});

const filler = (n: number): string => {
  let s = ''; let x = n;
  do { s = String.fromCharCode(65 + (x % 26)) + s; x = Math.floor(x / 26); } while (x > 0);
  return 'Q' + s.padStart(4, 'A');
};
const dict = ['CAT', ...Array.from({ length: 20000 }, (_, i) => filler(i))].join('\n');

let pointAt: Element | null = null;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve(dict) }));
  // jsdom has no layout; tests say what's under the pointer.
  document.elementFromPoint = vi.fn(() => pointAt);
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearDictionaryCache();
  pointAt = null;
});

async function start() {
  render(<ScrabbleGame stage={1} onScore={vi.fn()} onProgress={vi.fn()} onMessage={vi.fn()} onEnd={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: /start game/i }));
}

const rackTile = (letter: string) => screen.getByRole('button', { name: new RegExp(`^Tile ${letter},`) });
const square = (r: number, c: number) => screen.getByRole('button', { name: new RegExp(`^Row ${r + 1}, column ${c + 1}(:|$)`) });
const rackTiles = () => screen.getAllByRole('button', { name: /^Tile / }).map(b => b.getAttribute('aria-label')![5]);

/** Press on `from`, move past the threshold, then release over `to`. */
function drag(from: Element, to: Element | null) {
  fireEvent.pointerDown(from, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 });
  pointAt = to;
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 80 });
  fireEvent.pointerUp(window, { pointerId: 1, clientX: 60, clientY: 80 });
  fireEvent.click(from); // browsers fire a click after the drag; it must be ignored
}

describe('scrabble drag and drop', () => {
  test('dragging a rack tile onto a square places it', async () => {
    await start();
    drag(rackTile('C'), square(7, 7));
    expect(square(7, 7)).toHaveAccessibleName('Row 8, column 8: C');
    expect(rackTiles()).toEqual(['A', 'T', 'X', 'Y', 'Z', 'W']);
  });

  test('a placed tile can be moved to another square, then dragged back to the rack', async () => {
    await start();
    drag(rackTile('A'), square(7, 7));
    drag(square(7, 7), square(7, 8));
    expect(square(7, 7)).toHaveAccessibleName('Row 8, column 8');
    expect(square(7, 8)).toHaveAccessibleName('Row 8, column 9: A');

    drag(square(7, 8), rackTile('X'));
    expect(square(7, 8)).toHaveAccessibleName('Row 8, column 9');
    expect(rackTiles()).toEqual(['C', 'T', 'A', 'X', 'Y', 'Z', 'W']);
  });

  test('rack tiles reorder by dragging', async () => {
    await start();
    drag(rackTile('W'), rackTile('C'));
    expect(rackTiles()).toEqual(['W', 'C', 'A', 'T', 'X', 'Y', 'Z']);
  });

  test('dropping somewhere that is not a target snaps the tile back', async () => {
    await start();
    drag(rackTile('C'), null);
    expect(rackTiles()).toEqual(['C', 'A', 'T', 'X', 'Y', 'Z', 'W']);
  });

  test('a tap without moving still selects, and tap-to-place still works', async () => {
    await start();
    const c = rackTile('C');
    fireEvent.pointerDown(c, { pointerId: 2, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 11, clientY: 11 });
    fireEvent.click(c);
    expect(rackTile('C')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(square(7, 7));
    expect(square(7, 7)).toHaveAccessibleName('Row 8, column 8: C');
  });
});
