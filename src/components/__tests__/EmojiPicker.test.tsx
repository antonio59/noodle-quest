import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmojiPicker } from '../EmojiPicker';
import { searchEmojis } from '@/data/emojis';

describe('EmojiPicker', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('searches emojis by name and keywords', () => {
    const noodles = searchEmojis('noodle');
    expect(noodles.some(e => e.emoji === '🍜')).toBe(true);

    const laughs = searchEmojis('lol');
    expect(laughs.some(e => e.emoji === '😂')).toBe(true);
  });

  test('filters the grid as the user types and invokes onSelect', () => {
    const onSelect = vi.fn();
    render(<EmojiPicker onSelect={onSelect} />);

    const input = screen.getByLabelText('Search emojis');
    fireEvent.change(input, { target: { value: 'unicorn' } });

    const btn = screen.getByRole('button', { name: 'unicorn' });
    fireEvent.click(btn);
    expect(onSelect).toHaveBeenCalledWith('🦄');

    // Recorded into recents for next open
    expect(JSON.parse(localStorage.getItem('nq_recent_emojis') || '[]')).toContain('🦄');
  });

  test('shows an empty message when no emojis match', () => {
    render(<EmojiPicker onSelect={() => {}} />);
    fireEvent.change(screen.getByLabelText('Search emojis'), {
      target: { value: 'zzzznotanemoji' },
    });
    expect(screen.getByText(/No emojis match/i)).toBeInTheDocument();
  });

  test('switches categories via category tabs', () => {
    render(<EmojiPicker onSelect={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Food & Drink' }));
    expect(screen.getByRole('button', { name: 'pizza' })).toBeInTheDocument();
  });
});
