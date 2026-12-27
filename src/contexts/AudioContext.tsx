import { createContext, useContext, type ReactNode } from 'react';
import { useAudioEngine } from '@/hooks/useAudioEngine';

export type AudioContextValue = ReturnType<typeof useAudioEngine>;

const NOOP_AUDIO: AudioContextValue = {
  isPlaying: false,
  currentTrack: null,
  play: async () => {},
  stop: () => {},
  toggle: async () => {},
  volume: 0.8,
  setVolume: () => {},
  sleepSetting: null,
  sleepDeadline: null,
  setSleepMinutes: () => {},
};

const AudioCtx = createContext<AudioContextValue>(NOOP_AUDIO);

export function AudioProvider({ children }: { children: ReactNode }) {
  const audio = useAudioEngine();
  return <AudioCtx.Provider value={audio}>{children}</AudioCtx.Provider>;
}

export function useAudio(): AudioContextValue {
  return useContext(AudioCtx);
}
