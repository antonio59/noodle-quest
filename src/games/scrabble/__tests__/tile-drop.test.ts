import { describe, expect, test } from 'vitest';
import { applyTileDrop, type TileLayout } from '../tileDrop';

const empty = () => Array.from({ length: 15 }, () => Array<string | null>(15).fill(null));

function layout(over: Partial<TileLayout> = {}): TileLayout {
  return { board: empty(), rack: ['C', 'A', 'T'], placed: new Set(), ...over };
}

const NONE = new Set<string>();

describe('applyTileDrop', () => {
  test('rack tile onto an empty square places it', () => {
    const next = applyTileDrop(layout(), NONE, { kind: 'rack', index: 1 }, { kind: 'cell', r: 7, c: 7 })!;
    expect(next.board[7][7]).toBe('A');
    expect(next.rack).toEqual(['C', 'T']);
    expect([...next.placed]).toEqual(['7,7']);
  });

  test('never drops onto an occupied or locked square', () => {
    const board = empty();
    board[7][7] = 'Q';
    const locked = new Set(['7,7']);
    expect(applyTileDrop(layout({ board }), locked, { kind: 'rack', index: 0 }, { kind: 'cell', r: 7, c: 7 })).toBeNull();
    expect(applyTileDrop(layout(), NONE, { kind: 'rack', index: 0 }, { kind: 'cell', r: 15, c: 0 })).toBeNull();
  });

  test("a tile placed this turn can be moved to another square", () => {
    const board = empty();
    board[7][7] = 'A';
    const start = layout({ board, rack: ['C', 'T'], placed: new Set(['7,7']) });
    const next = applyTileDrop(start, NONE, { kind: 'board', r: 7, c: 7 }, { kind: 'cell', r: 7, c: 8 })!;
    expect(next.board[7][7]).toBeNull();
    expect(next.board[7][8]).toBe('A');
    expect([...next.placed]).toEqual(['7,8']);
    expect(next.rack).toEqual(['C', 'T']);
  });

  test('locked tiles from earlier turns cannot be picked up', () => {
    const board = empty();
    board[7][7] = 'Q';
    const next = applyTileDrop(layout({ board }), new Set(['7,7']), { kind: 'board', r: 7, c: 7 }, { kind: 'cell', r: 8, c: 8 });
    expect(next).toBeNull();
  });

  test('a placed tile dragged to the rack goes back at that spot', () => {
    const board = empty();
    board[7][7] = 'A';
    const start = layout({ board, rack: ['C', 'T'], placed: new Set(['7,7']) });
    const next = applyTileDrop(start, NONE, { kind: 'board', r: 7, c: 7 }, { kind: 'rack', index: 1 })!;
    expect(next.board[7][7]).toBeNull();
    expect(next.rack).toEqual(['C', 'A', 'T']);
    expect(next.placed.size).toBe(0);
  });

  test('dropping on the rack itself (no slot) appends', () => {
    const board = empty();
    board[3][3] = 'A';
    const start = layout({ board, rack: ['C', 'T'], placed: new Set(['3,3']) });
    expect(applyTileDrop(start, NONE, { kind: 'board', r: 3, c: 3 }, { kind: 'rack', index: null })!.rack).toEqual(['C', 'T', 'A']);
  });

  test('rack tiles can be reordered: the tile takes the slot it lands on', () => {
    const start = layout({ rack: ['C', 'A', 'T', 'S'] });
    expect(applyTileDrop(start, NONE, { kind: 'rack', index: 0 }, { kind: 'rack', index: 2 })!.rack).toEqual(['A', 'T', 'C', 'S']);
    expect(applyTileDrop(start, NONE, { kind: 'rack', index: 3 }, { kind: 'rack', index: 0 })!.rack).toEqual(['S', 'C', 'A', 'T']);
    expect(applyTileDrop(start, NONE, { kind: 'rack', index: 1 }, { kind: 'rack', index: null })!.rack).toEqual(['C', 'T', 'S', 'A']);
  });

  test('dropping a tile where it started changes nothing', () => {
    const start = layout();
    expect(applyTileDrop(start, NONE, { kind: 'rack', index: 1 }, { kind: 'rack', index: 1 })).toBeNull();
    const board = empty();
    board[7][7] = 'A';
    const placed = layout({ board, placed: new Set(['7,7']) });
    expect(applyTileDrop(placed, NONE, { kind: 'board', r: 7, c: 7 }, { kind: 'cell', r: 7, c: 7 })).toBeNull();
  });

  test('does not mutate the input layout', () => {
    const start = layout();
    applyTileDrop(start, NONE, { kind: 'rack', index: 0 }, { kind: 'cell', r: 7, c: 7 });
    expect(start.rack).toEqual(['C', 'A', 'T']);
    expect(start.board[7][7]).toBeNull();
    expect(start.placed.size).toBe(0);
  });
});
