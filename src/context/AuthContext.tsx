import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { EmailOtpType, Session, User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { deleteUserAvatarFiles, uploadUserAvatar } from '../lib/avatarUpload';
import { syncBackgroundSession } from '../lib/backgroundPresence';

const NATIVE_AUTH_CALLBACK = 'com.cadence.app://auth-callback';

export interface UserProfile {
  id: string;
  displayName: string;
  inviteCode: string;
  avatarHue: string;
  avatarUrl: string;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  authCallbackError: string | null;
  sendEmailOtp: (email: string) => Promise<{ error: string | null }>;
  verifyEmailOtp: (email: string, token: string) => Promise<{ error: string | null }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  updateDisplayName: (displayName: string) => Promise<{ error: string | null }>;
  updateAvatar: (file: File) => Promise<{ error: string | null }>;
  removeAvatar: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface DbProfileRow {
  id: string;
  display_name: string;
  invite_code: string;
  avatar_hue: string;
  avatar_url?: string | null;
}

function mapProfile(row: DbProfileRow): UserProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    inviteCode: row.invite_code,
    avatarHue: row.avatar_hue,
    avatarUrl: row.avatar_url?.trim() || '',
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authCallbackError, setAuthCallbackError] = useState<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, invite_code, avatar_hue, avatar_url')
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
      .select('id, display_name, invite_code, avatar_hue, avatar_url')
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

  useEffect(() => {
    syncBackgroundSession(session, typeof document === 'undefined' || document.visibilityState === 'visible').catch(
      () => {}
    );
  }, [session]);

  useEffect(() => {
    if (!supabase || !Capacitor.isNativePlatform()) return;
    const client = supabase;
    let active = true;
    const handledUrls = new Set<string>();

    const handleAuthCallbackUrl = async (rawUrl: string) => {
      if (!rawUrl || !rawUrl.startsWith(NATIVE_AUTH_CALLBACK) || handledUrls.has(rawUrl)) {
        return;
      }
      handledUrls.add(rawUrl);

      try {
        await Browser.close();
      } catch {
        // Browser may not have been opened (e.g. clicked magic link from email app)
      }

      try {
        const parsed = new URL(rawUrl);
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));

        const errMsg =
          parsed.searchParams.get('error_description') ||
          parsed.searchParams.get('error') ||
          hashParams.get('error_description') ||
          hashParams.get('error');

        if (errMsg) {
          if (active) setAuthCallbackError(errMsg);
          return;
        }

        const code = parsed.searchParams.get('code');
        if (code) {
          const { error } = await client.auth.exchangeCodeForSession(code);
          if (error && active) setAuthCallbackError(error.message);
          else if (active) setAuthCallbackError(null);
          return;
        }

        const tokenHash = parsed.searchParams.get('token_hash');
        if (tokenHash) {
          const otpType = (parsed.searchParams.get('type') as EmailOtpType) || 'email';
          const { error } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          });
          if (error && active) setAuthCallbackError(error.message);
          else if (active) setAuthCallbackError(null);
          return;
        }

        const accessToken =
          hashParams.get('access_token') || parsed.searchParams.get('access_token');
        const refreshToken =
          hashParams.get('refresh_token') || parsed.searchParams.get('refresh_token');

        if (accessToken && refreshToken) {
          const { error } = await client.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error && active) setAuthCallbackError(error.message);
          else if (active) setAuthCallbackError(null);
        }
      } catch (err) {
        if (active) {
          setAuthCallbackError(
            err instanceof Error ? err.message : 'Unable to complete mobile sign-in.'
          );
        }
      }
    };

    const listenerPromise = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      handleAuthCallbackUrl(url);
    });

    CapacitorApp.getLaunchUrl()
      .then((launch) => {
        if (launch?.url) {
          handleAuthCallbackUrl(launch.url);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      listenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  }, []);

  const sendEmailOtp = useCallback(async (email: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const cleanEmail = email.trim();
    if (!cleanEmail) return { error: 'Please enter your email address.' };
    setAuthCallbackError(null);

    const redirectUrl = Capacitor.isNativePlatform()
      ? NATIVE_AUTH_CALLBACK
      : window.location.origin;

    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        emailRedirectTo: redirectUrl,
      },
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
    setAuthCallbackError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'email',
    });
    return { error: error ? error.message : null };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    setAuthCallbackError(null);

    if (Capacitor.isNativePlatform()) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: NATIVE_AUTH_CALLBACK,
          skipBrowserRedirect: true,
        },
      });
      if (error) return { error: error.message };
      if (data?.url) {
        await Browser.open({ url: data.url });
      }
      return { error: null };
    }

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
        .select('id, display_name, invite_code, avatar_hue, avatar_url')
        .single();

      if (error) return { error: error.message };
      if (data) setProfile(mapProfile(data as DbProfileRow));
      return { error: null };
    },
    [session?.user]
  );

  const updateAvatar = useCallback(
    async (file: File) => {
      if (!supabase || !session?.user) {
        return { error: 'You must be signed in.' };
      }
      try {
        const publicUrl = await uploadUserAvatar(session.user.id, file);
        const { data, error } = await supabase
          .from('profiles')
          .update({ avatar_url: publicUrl })
          .eq('id', session.user.id)
          .select('id, display_name, invite_code, avatar_hue, avatar_url')
          .single();

        if (error) return { error: error.message };
        if (data) setProfile(mapProfile(data as DbProfileRow));
        return { error: null };
      } catch (err) {
        return {
          error: err instanceof Error ? err.message : 'Unable to upload profile picture.',
        };
      }
    },
    [session?.user]
  );

  const removeAvatar = useCallback(async () => {
    if (!supabase || !session?.user) {
      return { error: 'You must be signed in.' };
    }
    try {
      await deleteUserAvatarFiles(session.user.id);
      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: '' })
        .eq('id', session.user.id)
        .select('id, display_name, invite_code, avatar_hue, avatar_url')
        .single();

      if (error) return { error: error.message };
      if (data) setProfile(mapProfile(data as DbProfileRow));
      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Unable to remove profile picture.',
      };
    }
  }, [session?.user]);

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
      authCallbackError,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      updateDisplayName,
      updateAvatar,
      removeAvatar,
      signOut,
      refreshProfile,
    }),
    [
      authCallbackError,
      loading,
      session,
      profile,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      updateDisplayName,
      updateAvatar,
      removeAvatar,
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
