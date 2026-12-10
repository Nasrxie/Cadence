import { Capacitor } from '@capacitor/core';

const PENDING_INVITE_KEY = 'cadence_pending_invite_v1';
const INVITE_CODE_PATTERN = /^CAD-[A-Z0-9]{2,12}$/i;

export function normalizeInviteCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  return INVITE_CODE_PATTERN.test(cleaned) ? cleaned : null;
}

export function extractInviteCodeFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl, 'https://cadence.local');
    const queryCode =
      parsed.searchParams.get('invite') || parsed.searchParams.get('code');
    const fromQuery = normalizeInviteCode(queryCode);
    if (fromQuery) return fromQuery;

    // Supports /invite/CAD-849 or com.cadence.app://invite/CAD-849
    const combinedPath = `${parsed.host === 'invite' ? '/invite' : ''}${parsed.pathname}`;
    const match = combinedPath.match(/\/invite\/([A-Za-z0-9-]+)/i);
    if (match?.[1]) {
      return normalizeInviteCode(match[1]);
    }
    return null;
  } catch {
    return null;
  }
}

export function savePendingInviteCode(code: string | null): void {
  try {
    if (!window.sessionStorage) return;
    if (!code) {
      window.sessionStorage.removeItem(PENDING_INVITE_KEY);
    } else {
      window.sessionStorage.setItem(PENDING_INVITE_KEY, code);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readPendingInviteCode(): string | null {
  try {
    const raw = window.sessionStorage?.getItem(PENDING_INVITE_KEY);
    return normalizeInviteCode(raw);
  } catch {
    return null;
  }
}

export function buildShareableInviteUrl(inviteCode: string): string | null {
  const configuredOrigin = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (configuredOrigin) {
    return `${configuredOrigin.replace(/\/$/, '')}/?invite=${encodeURIComponent(inviteCode)}`;
  }

  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) {
    return null;
  }

  const origin = window.location.origin;
  if (!origin || !origin.startsWith('http')) return null;
  return `${origin}/?invite=${encodeURIComponent(inviteCode)}`;
}
