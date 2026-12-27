import { useMemo, useState } from 'react';
import { Clock, Search, X } from 'lucide-react';
import {
  ALL_EMOJIS,
  EMOJI_CATEGORIES,
  getRecentEmojis,
  recordRecentEmoji,
  searchEmojis,
  type EmojiCategoryId,
} from '@/data/emojis';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose?: () => void;
  placeholder?: string;
}

type TabId = 'recent' | EmojiCategoryId;

export function EmojiPicker({
  onSelect,
  onClose,
  placeholder = 'Search emojis…',
}: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>(() => getRecentEmojis());
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    getRecentEmojis().length > 0 ? 'recent' : 'smileys',
  );

  const trimmed = query.trim();

  const visibleEmojis = useMemo(() => {
    if (trimmed) return searchEmojis(trimmed);
    if (activeTab === 'recent') {
      const byChar = new Map(ALL_EMOJIS.map(e => [e.emoji, e]));
      return recent.map(ch => byChar.get(ch) ?? { emoji: ch, name: ch, keywords: '', category: 'smileys' as const });
    }
    return ALL_EMOJIS.filter(e => e.category === activeTab);
  }, [trimmed, activeTab, recent]);

  const handlePick = (emoji: string) => {
    setRecent(recordRecentEmoji(emoji));
    onSelect(emoji);
  };

  return (
    <div className="bg-card rounded-xl border border-white/10 p-2.5 space-y-2" role="dialog" aria-label="Emoji picker">
      {/* Search bar */}
      <div className="flex items-center gap-2 bg-surface rounded-lg px-3 py-1.5">
        <Search size={14} className="text-text-muted flex-shrink-0" aria-hidden />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label="Search emojis"
          enterKeyHint="search"
          autoFocus
          className="flex-1 bg-transparent text-base text-text placeholder-text-muted outline-none min-w-0"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear emoji search"
            className="text-text-muted hover:text-text p-0.5"
          >
            <X size={14} />
          </button>
        )}
        {onClose && !query && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emoji picker"
            className="text-text-muted hover:text-text p-0.5"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Category tabs (hidden while searching) */}
      {!trimmed && (
        <div className="flex items-center gap-0.5 overflow-x-auto scrollbar-none pb-0.5" role="tablist" aria-label="Emoji categories">
          {recent.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'recent'}
              aria-label="Recently used"
              title="Recently used"
              onClick={() => setActiveTab('recent')}
              className={`px-2 py-1 rounded-lg flex items-center justify-center transition-colors flex-shrink-0 ${
                activeTab === 'recent' ? 'bg-accent/20 text-accent' : 'text-text-muted hover:bg-white/5'
              }`}
            >
              <Clock size={15} />
            </button>
          )}
          {EMOJI_CATEGORIES.map(cat => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeTab === cat.id}
              aria-label={cat.label}
              title={cat.label}
              onClick={() => setActiveTab(cat.id)}
              className={`px-2 py-1 rounded-lg text-base leading-none transition-colors flex-shrink-0 ${
                activeTab === cat.id ? 'bg-accent/20 ring-1 ring-accent/40' : 'opacity-65 hover:opacity-100 hover:bg-white/5'
              }`}
            >
              {cat.icon}
            </button>
          ))}
        </div>
      )}

      {/* Emoji grid */}
      <div className="max-h-48 overflow-y-auto">
        {visibleEmojis.length === 0 ? (
          <p className="text-center text-text-muted text-xs py-6">
            No emojis match &ldquo;{trimmed}&rdquo;
          </p>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {visibleEmojis.map(entry => (
              <button
                key={entry.emoji}
                type="button"
                onClick={() => handlePick(entry.emoji)}
                title={entry.name}
                aria-label={entry.name}
                className="text-xl p-1.5 rounded-lg hover:bg-card-hover active:scale-90 transition-all flex items-center justify-center"
              >
                {entry.emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
