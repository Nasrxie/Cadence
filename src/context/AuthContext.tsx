import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Session, User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface UserProfile {
  id: string;
  displayName: string;
  inviteCode: string;
  avatarHue: string;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  sendEmailOtp: (email: string) => Promise<{ error: string | null }>;
  verifyEmailOtp: (email: string, token: string) => Promise<{ error: string | null }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  updateDisplayName: (displayName: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface DbProfileRow {
  id: string;
  display_name: string;
  invite_code: string;
  avatar_hue: string;
}

function mapProfile(row: DbProfileRow): UserProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    inviteCode: row.invite_code,
    avatarHue: row.avatar_hue,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, invite_code, avatar_hue')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      setProfile(mapProfile(data as DbProfileRow));
      return;
    }

    // Retry briefly in case the auth trigger is still committing on brand-new signup
    await new Promise((r) => window.setTimeout(r, 400));
    const retry = await supabase
      .from('profiles')
      .select('id, display_name, invite_code, avatar_hue')
      .eq('id', userId)
      .maybeSingle();

    if (!retry.error && retry.data) {
      setProfile(mapProfile(retry.data as DbProfileRow));
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        if (data.session?.user) {
          loadProfile(data.session.user.id).catch(() => {});
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user) {
        loadProfile(nextSession.user.id).catch(() => {});
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const sendEmailOtp = useCallback(async (email: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const cleanEmail = email.trim();
    if (!cleanEmail) return { error: 'Please enter your email address.' };

    const redirectUrl = Capacitor.isNativePlatform()
      ? import.meta.env.VITE_AUTH_REDIRECT_URL?.trim() || undefined
      : window.location.origin;

    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: redirectUrl ? { emailRedirectTo: redirectUrl } : undefined,
    });
    return { error: error ? error.message : null };
  }, []);

  const verifyEmailOtp = useCallback(async (email: string, token: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const cleanEmail = email.trim();
    const cleanToken = token.trim();
    if (!cleanEmail || !cleanToken) {
      return { error: 'Enter both your email and the verification code.' };
    }
    const { error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'email',
    });
    return { error: error ? error.message : null };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    return { error: error ? error.message : null };
  }, []);

  const updateDisplayName = useCallback(
    async (displayName: string) => {
      if (!supabase || !session?.user) {
        return { error: 'You must be signed in.' };
      }
      const trimmed = displayName.trim();
      if (!trimmed) return { error: 'Display name cannot be empty.' };

      const { data, error } = await supabase
        .from('profiles')
        .update({ display_name: trimmed })
        .eq('id', session.user.id)
        .select('id, display_name, invite_code, avatar_hue')
        .single();

      if (error) return { error: error.message };
      if (data) setProfile(mapProfile(data as DbProfileRow));
      return { error: null };
    },
    [session?.user]
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  }, [loadProfile, session?.user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      updateDisplayName,
      signOut,
      refreshProfile,
    }),
    [
      loading,
      session,
      profile,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      updateDisplayName,
      signOut,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
