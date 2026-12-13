import { Capacitor, registerPlugin } from '@capacitor/core';
import { Session } from '@supabase/supabase-js';
import { PeerMember } from '../types/cadence';
import { supabaseKey, supabaseUrl } from './supabase';

export interface BackgroundStatus {
  enabled: boolean;
  serviceRunning: boolean;
  ignoringBatteryOptimizations: boolean;
}

interface CadenceBackgroundNativePlugin {
  configure(options: {
    enabled?: boolean;
    appInForeground?: boolean;
    clearSession?: boolean;
    supabaseUrl?: string;
    supabaseKey?: string;
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
    userId?: string;
  }): Promise<BackgroundStatus>;
  setEnabled(options: { enabled: boolean }): Promise<BackgroundStatus>;
  setAppForeground(options: { foreground: boolean }): Promise<void>;
  cachePeerNames(options: {
    peers: Record<string, string>;
    avatars?: Record<string, string>;
  }): Promise<void>;
  getStatus(): Promise<BackgroundStatus>;
  requestBatteryExemption(): Promise<BackgroundStatus>;
}

const CadenceBackground = registerPlugin<CadenceBackgroundNativePlugin>('CadenceBackground');

export function isBackgroundPresenceSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function syncBackgroundSession(
  session: Session | null,
  appInForeground = true
): Promise<void> {
  if (!isBackgroundPresenceSupported()) return;

  try {
    if (!session?.user || !session.access_token || !supabaseUrl || !supabaseKey) {
      await CadenceBackground.configure({ clearSession: true, appInForeground });
      return;
    }

    await CadenceBackground.configure({
      appInForeground,
      supabaseUrl,
      supabaseKey,
      accessToken: session.access_token,
      refreshToken: session.refresh_token || '',
      expiresAt: session.expires_at || 0,
      userId: session.user.id,
    });
  } catch {
    // Ignore bridge failures on unsupported WebViews
  }
}

export async function setBackgroundForegroundState(foreground: boolean): Promise<void> {
  if (!isBackgroundPresenceSupported()) return;
  try {
    await CadenceBackground.setAppForeground({ foreground });
  } catch {
    // Ignore
  }
}

export async function syncBackgroundPeerNames(peers: PeerMember[]): Promise<void> {
  if (!isBackgroundPresenceSupported() || peers.length === 0) return;
  const map: Record<string, string> = {};
  const avatars: Record<string, string> = {};
  for (const p of peers) {
    if (p.userId && p.displayName) {
      map[p.userId] = p.displayName;
      if (p.avatarUrl) {
        avatars[p.userId] = p.avatarUrl;
      }
    }
  }
  try {
    await CadenceBackground.cachePeerNames({ peers: map, avatars });
  } catch {
    // Ignore
  }
}

export async function getBackgroundPresenceStatus(): Promise<BackgroundStatus | null> {
  if (!isBackgroundPresenceSupported()) return null;
  try {
    return await CadenceBackground.getStatus();
  } catch {
    return null;
  }
}

export async function setBackgroundPresenceEnabled(
  enabled: boolean
): Promise<BackgroundStatus | null> {
  if (!isBackgroundPresenceSupported()) return null;
  try {
    return await CadenceBackground.setEnabled({ enabled });
  } catch {
    return null;
  }
}

export async function requestBackgroundBatteryExemption(): Promise<BackgroundStatus | null> {
  if (!isBackgroundPresenceSupported()) return null;
  try {
    return await CadenceBackground.requestBatteryExemption();
  } catch {
    return null;
  }
}
