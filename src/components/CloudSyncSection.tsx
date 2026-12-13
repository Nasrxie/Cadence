import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, Copy, Check, LogOut, RefreshCw, AlertTriangle, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import {
  BackgroundStatus,
  getBackgroundPresenceStatus,
  isBackgroundPresenceSupported,
  requestBackgroundBatteryExemption,
  setBackgroundPresenceEnabled,
} from '../lib/backgroundPresence';
import { ProfilePhotoControl } from './ProfilePhotoControl';

interface CloudSyncSectionProps {
  onFlashNotice: (msg: string) => void;
}

export const CloudSyncSection: React.FC<CloudSyncSectionProps> = ({ onFlashNotice }) => {
  const {
    configured,
    loading,
    user,
    profile,
    authCallbackError,
    sendEmailOtp,
    verifyEmailOtp,
    signInWithGoogle,
    signOut,
  } = useAuth();
  const { syncStatus, syncError, syncConflict, resolveSyncConflict, forceSyncNow } = useCadence();

  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [bgStatus, setBgStatus] = useState<BackgroundStatus | null>(null);
  const [bgBusy, setBgBusy] = useState(false);

  const bgSupported = isBackgroundPresenceSupported();

  useEffect(() => {
    if (!bgSupported || !user) {
      setBgStatus(null);
      return;
    }
    getBackgroundPresenceStatus()
      .then((res) => {
        if (res) setBgStatus(res);
      })
      .catch(() => {});
  }, [bgSupported, user]);

  if (!configured) {
    return (
      <div className="p-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
        <div className="flex items-center gap-xs text-light-ink-secondary dark:text-dark-ink-secondary">
          <CloudOff className="w-3.5 h-3.5" />
          <span className="font-label text-label-sm uppercase">Local-Only Mode</span>
        </div>
        <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
          Supabase env vars not set in this build. Data is saved safely in local storage.
        </p>
      </div>
    );
  }

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthMsg(null);
    const { error } = await sendEmailOtp(email);
    setBusy(false);
    if (error) {
      setAuthMsg(error);
    } else {
      setOtpSent(true);
      setAuthMsg('Magic link & code sent. Check your email.');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthMsg(null);
    const { error } = await verifyEmailOtp(email, otpCode);
    setBusy(false);
    if (error) {
      setAuthMsg(error);
    } else {
      setOtpSent(false);
      setOtpCode('');
      onFlashNotice('Signed in & syncing cadence.');
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    setAuthMsg(null);
    const { error } = await signInWithGoogle();
    setBusy(false);
    if (error) setAuthMsg(error);
  };

  const handleCopyInvite = async () => {
    if (!profile?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(profile.inviteCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onFlashNotice(`Code: ${profile.inviteCode}`);
    }
  };

  const statusMeta: Record<typeof syncStatus, { label: string; tone: string }> = {
    local: { label: 'Local', tone: 'text-light-ink-secondary dark:text-dark-ink-secondary' },
    syncing: { label: 'Syncing…', tone: 'text-light-primary dark:text-dark-signal' },
    synced: { label: 'Synced', tone: 'text-light-calm dark:text-dark-calm' },
    offline: { label: 'Offline · queued', tone: 'text-tertiary-40 dark:text-dark-caution' },
    conflict: { label: 'Needs choice', tone: 'text-tertiary-40 dark:text-dark-caution' },
    error: { label: 'Sync paused', tone: 'text-tertiary-40 dark:text-dark-caution' },
  };

  if (loading) {
    return (
      <div className="p-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
        Checking session…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="p-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-col gap-sm">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary flex items-center gap-xs">
            <Cloud className="w-3.5 h-3.5" />
            Cloud Mirroring
          </span>
          <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted">
            Local
          </span>
        </div>

        <form onSubmit={handleSendOtp} className="flex flex-col gap-xs">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            disabled={busy}
            className="w-full px-sm py-xs rounded-DEFAULT bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
          />
          <button
            type="submit"
            disabled={busy || !email.trim()}
            className="w-full px-md py-xs rounded-DEFAULT bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50 transition-opacity"
          >
            {otpSent ? 'Resend Link / Code' : 'Sign in with Email'}
          </button>
        </form>

        {otpSent && (
          <form onSubmit={handleVerifyOtp} className="flex items-center gap-xs pt-xs">
            <input
              type="text"
              inputMode="numeric"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="6-digit code"
              disabled={busy}
              className="flex-1 min-w-0 px-sm py-xs rounded-DEFAULT bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary"
            />
            <button
              type="submit"
              disabled={busy || otpCode.trim().length < 6}
              className="px-sm py-xs rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card font-label text-label-sm disabled:opacity-50"
            >
              Verify
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="w-full px-md py-xs rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-ink-muted transition-colors disabled:opacity-50"
        >
          Continue with Google
        </button>

        {(authMsg || authCallbackError) && (
          <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary leading-snug">
            {authCallbackError || authMsg}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="p-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-col gap-sm">
      <div className="flex items-center justify-between gap-xs">
        <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary flex items-center gap-xs">
          <Cloud className="w-3.5 h-3.5" />
          Cloud Sync
        </span>
        <span className={`font-mono text-mono-sm ${statusMeta[syncStatus].tone}`}>
          {statusMeta[syncStatus].label}
        </span>
      </div>

      <div className="flex items-center justify-between gap-sm">
        <div className="flex items-center gap-sm min-w-0">
          <ProfilePhotoControl onFlashNotice={onFlashNotice} size="sm" showTextActions={false} />
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">
              {profile?.displayName || user.email}
            </span>
            {user.email && profile?.displayName && (
              <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary truncate">
                {user.email}
              </span>
            )}
          </div>
        </div>
      </div>

      {profile?.inviteCode && (
        <div className="flex items-center justify-between px-sm py-xs rounded-DEFAULT bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline">
          <div className="flex flex-col">
            <span className="font-label text-[10px] uppercase tracking-wider text-light-ink-muted dark:text-dark-ink-muted">
              Invite Code
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
              {profile.inviteCode}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyInvite}
            aria-label="Copy invite code"
            className="p-xs rounded-DEFAULT hover:bg-light-surface-well dark:hover:bg-dark-surface-well text-light-ink-secondary dark:text-dark-ink-secondary"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-light-calm dark:text-dark-calm" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      {syncConflict && (
        <div className="p-sm rounded-DEFAULT bg-light-surface-card dark:bg-dark-surface-card border border-tertiary-40/50 dark:border-dark-caution/50 flex flex-col gap-xs">
          <div className="flex items-center gap-xs text-tertiary-40 dark:text-dark-caution font-label text-label-sm">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Local & Cloud Both Have Data</span>
          </div>
          <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
            Local ({syncConflict.localHabitsCount}) vs Cloud ({syncConflict.cloudHabitsCount}) rituals.
          </p>
          <div className="flex flex-col gap-xs">
            <button
              type="button"
              onClick={() => resolveSyncConflict('merge_local')}
              className="w-full px-sm py-xs rounded-DEFAULT bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
            >
              Merge Local Into Cloud
            </button>
            <button
              type="button"
              onClick={() => resolveSyncConflict('use_cloud')}
              className="w-full px-sm py-xs rounded-DEFAULT border border-light-outline dark:border-dark-outline font-label text-label-sm"
            >
              Use Cloud Data
            </button>
          </div>
        </div>
      )}

      {bgSupported && bgStatus && (
        <div className="p-sm rounded-DEFAULT bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
          <div className="flex items-center justify-between gap-sm">
            <div className="flex items-center gap-xs min-w-0">
              <Radio
                className={`w-3.5 h-3.5 flex-shrink-0 ${
                  bgStatus.enabled
                    ? 'text-light-calm dark:text-dark-calm'
                    : 'text-light-ink-muted dark:text-dark-ink-muted'
                }`}
              />
              <div className="flex flex-col min-w-0">
                <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  Background Presence
                </span>
                <span className="font-body text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary leading-tight">
                  {bgStatus.enabled
                    ? 'Minimal quiet service keeps pulses live when closed'
                    : 'Paused when app is closed'}
                </span>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={bgStatus.enabled}
              disabled={bgBusy}
              onClick={async () => {
                setBgBusy(true);
                const next = await setBackgroundPresenceEnabled(!bgStatus.enabled);
                setBgBusy(false);
                if (next) {
                  setBgStatus(next);
                  onFlashNotice(
                    next.enabled
                      ? 'Minimal background presence enabled.'
                      : 'Background presence paused.'
                  );
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors p-0.5 flex-shrink-0 ${
                bgStatus.enabled
                  ? 'bg-light-calm dark:bg-dark-calm'
                  : 'bg-light-outline dark:bg-dark-outline'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  bgStatus.enabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {!bgStatus.ignoringBatteryOptimizations && (
            <button
              type="button"
              onClick={async () => {
                const updated = await requestBackgroundBatteryExemption();
                if (updated) setBgStatus(updated);
              }}
              className="text-left font-label text-[11px] text-light-primary dark:text-dark-signal hover:underline"
            >
              Allow unrestricted battery for instant closed-app pulses →
            </button>
          )}
        </div>
      )}

      {syncError && (
        <p className="font-body text-body-sm text-tertiary-40 dark:text-dark-caution break-words">
          {syncError}
        </p>
      )}

      <div className="flex items-center gap-xs pt-xs">
        <button
          type="button"
          onClick={() => forceSyncNow()}
          disabled={syncStatus === 'syncing' || Boolean(syncConflict)}
          className="flex-1 inline-flex items-center justify-center gap-xs px-sm py-xs rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card font-label text-label-sm disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
          <span>Sync</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            await signOut();
            onFlashNotice('Signed out. Local cache preserved.');
          }}
          className="inline-flex items-center justify-center gap-xs px-sm py-xs rounded-DEFAULT border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-sm"
        >
          <LogOut className="w-3 h-3" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
};
