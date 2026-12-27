import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Player } from '@/types';

export interface UpdatePrefsArgs {
  kidMode?: boolean;
  theme?: 'dark' | 'light';
  guardianName?: string;
  guardianPin?: string;
}

interface AuthCtx {
  player: Player | null;
  login: (name: string, pin: string) => Promise<string | null>;
  /** Returns { pending: true } when the signup needs owner approval. */
  signup: (name: string, pin: string, avatar?: string, inviteCode?: string) => Promise<{ error?: string; pending?: boolean }>;
  logout: () => void;
  updateAvatar: (emoji: string) => Promise<string | null>;
  updateName: (name: string) => Promise<string | null>;
  updatePrefs: (prefs: UpdatePrefsArgs) => Promise<string | null>;
}

const Ctx = createContext<AuthCtx>(null!);

const STORAGE_KEY = 'nq_session_v2';
const LEGACY_STORAGE_KEY = 'nq_session';

async function callConvex(kind: 'mutation' | 'query', path: string, args: Record<string, unknown>) {
  const res = await fetch(`${import.meta.env.VITE_CONVEX_URL}/api/${kind}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Convex-Client': 'npm-1.33.1' },
    body: JSON.stringify({ path, format: 'convex_encoded_json', args: [args] }),
  });
  return res.json();
}

function applyTheme(theme: 'dark' | 'light' | undefined) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [player, setPlayer] = useState<Player | null>(() => {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return stored?.sessionToken ? stored : null;
    } catch { return null; }
  });

  // Live-verify the stored session and sync server-side changes (e.g. admin
  // toggling Kid mode, PIN reset revoking sessions, or profile edits on
  // another device). Stays `undefined` while loading/offline so we never kick
  // out offline players; only `null` means the server rejected the session.
  const serverSession = useQuery(
    api.auth.getSessionPlayer,
    player?.sessionToken ? { sessionToken: player.sessionToken } : 'skip',
  );

  useEffect(() => {
    if (!player?.sessionToken || serverSession === undefined) return;
    if (serverSession === null) {
      setPlayer(null);
      return;
    }
    const serverTheme = serverSession.theme === 'light' ? 'light' : 'dark';
    if (
      player.name !== serverSession.name ||
      player.avatar !== serverSession.avatar ||
      !!player.kidMode !== !!serverSession.kidMode ||
      (player.theme ?? 'dark') !== serverTheme
    ) {
      setPlayer(prev => prev ? {
        ...prev,
        name: serverSession.name,
        avatar: serverSession.avatar,
        kidMode: !!serverSession.kidMode,
        theme: serverTheme,
      } : null);
    }
  }, [serverSession, player]);

  useEffect(() => {
    if (player) localStorage.setItem(STORAGE_KEY, JSON.stringify(player));
    else localStorage.removeItem(STORAGE_KEY);
    applyTheme(player?.theme);
  }, [player]);

  // Guest / logged-out: keep dark (landing brand).
  useEffect(() => {
    if (!player) applyTheme('dark');
  }, [player]);

  const login = async (name: string, pin: string): Promise<string | null> => {
    try {
      const data = await callConvex('mutation', 'auth:logIn', { name, pin });
      if (data.status === 'error') return data.errorMessage;
      if (data.value?.error) return data.value.error;
      const p: Player = {
        playerId: data.value.playerId,
        name: data.value.name,
        avatar: data.value.avatar,
        sessionToken: data.value.sessionToken,
        kidMode: !!data.value.kidMode,
        theme: data.value.theme === 'light' ? 'light' : 'dark',
      };
      setPlayer(p);
      return null;
    } catch {
      return 'Connection error. Check your internet.';
    }
  };

  const signup = async (name: string, pin: string, avatar?: string, inviteCode?: string): Promise<{ error?: string; pending?: boolean }> => {
    if (name.length < 2) return { error: 'Name needs at least 2 characters!' };
    if (!/^\d{6}$/.test(pin)) return { error: 'Passcode must be 6 digits' };
    try {
      const data = await callConvex('mutation', 'auth:signUp', { name: name.trim(), pin, avatar, inviteCode });
      if (data.status === 'error') return { error: data.errorMessage };
      if (data.value?.error) return { error: data.value.error };
      if (data.value?.pending) return { pending: true };
      const p: Player = {
        playerId: data.value.playerId,
        name: name.trim(),
        avatar: data.value.avatar,
        sessionToken: data.value.sessionToken,
        kidMode: false,
        theme: 'dark',
      };
      setPlayer(p);
      return {};
    } catch {
      return { error: 'Connection error. Check your internet.' };
    }
  };

  const logout = () => {
    const token = player?.sessionToken;
    setPlayer(null);
    if (token) {
      callConvex('mutation', 'auth:logOut', { sessionToken: token }).catch(() => {});
    }
  };

  const updateAvatar = async (emoji: string): Promise<string | null> => {
    if (!player) return 'Not signed in.';
    const prevAvatar = player.avatar;
    setPlayer(prev => prev ? { ...prev, avatar: emoji } : null);
    try {
      const data = await callConvex('mutation', 'auth:updateAvatar', { sessionToken: player.sessionToken, avatar: emoji });
      if (data.status === 'error' || data.value?.error) {
        setPlayer(prev => prev ? { ...prev, avatar: prevAvatar } : null);
        return data.value?.error || data.errorMessage || 'Failed to update avatar';
      }
      return null;
    } catch {
      setPlayer(prev => prev ? { ...prev, avatar: prevAvatar } : null);
      return 'Connection error. Check your internet.';
    }
  };

  const updateName = async (name: string): Promise<string | null> => {
    const trimmed = name.trim();
    if (trimmed.length < 2) return 'Name needs at least 2 characters!';
    if (player) {
      try {
        const data = await callConvex('mutation', 'auth:updateName', { sessionToken: player.sessionToken, name: trimmed });
        if (data.status === 'error' || data.value?.error) {
          return data.value?.error || data.errorMessage || 'Failed to update name';
        }
        setPlayer(prev => prev ? { ...prev, name: trimmed } : null);
        return null;
      } catch {
        return 'Connection error. Check your internet.';
      }
    }
    return null;
  };

  const updatePrefs = async (prefs: UpdatePrefsArgs): Promise<string | null> => {
    if (!player) return 'Not signed in.';
    const prevKidMode = player.kidMode;
    const prevTheme = player.theme;
    // Don't optimistically unlock kid mode before the server verifies the guardian PIN.
    const isUnlockingKidMode = !!player.kidMode && prefs.kidMode === false;
    if (!isUnlockingKidMode) {
      setPlayer(prev => prev ? {
        ...prev,
        ...(prefs.kidMode !== undefined ? { kidMode: prefs.kidMode } : {}),
        ...(prefs.theme !== undefined ? { theme: prefs.theme } : {}),
      } : null);
    }
    try {
      const data = await callConvex('mutation', 'auth:updatePrefs', {
        sessionToken: player.sessionToken,
        ...prefs,
      });
      if (data.status === 'error' || data.value?.error) {
        if (!isUnlockingKidMode) {
          setPlayer(prev => prev ? { ...prev, kidMode: prevKidMode, theme: prevTheme } : null);
        }
        return data.value?.error || data.errorMessage || 'Failed to save preferences';
      }
      if (isUnlockingKidMode) {
        setPlayer(prev => prev ? { ...prev, kidMode: false } : null);
      }
      return null;
    } catch {
      if (!isUnlockingKidMode) {
        setPlayer(prev => prev ? { ...prev, kidMode: prevKidMode, theme: prevTheme } : null);
      }
      return 'Connection error. Check your internet.';
    }
  };

  return (
    <Ctx.Provider value={{ player, login, signup, logout, updateAvatar, updateName, updatePrefs }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
