import { createContext, useContext, type ReactNode } from 'react';
import { useAudioEngine } from '@/hooks/useAudioEngine';

export type AudioContextValue = ReturnType<typeof useAudioEngine>;

const AudioCtx = createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: ReactNode }) {
  const audio = useAudioEngine();
  return <AudioCtx.Provider value={audio}>{children}</AudioCtx.Provider>;
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioCtx);
  if (!ctx) throw new Error('useAudio must be used within AudioProvider');
  return ctx;
}
