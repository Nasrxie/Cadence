import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Check,
  Copy,
  Edit3,
  HeartHandshake,
  RefreshCw,
  Send,
  Share2,
  Shield,
  Sparkles,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { PeerMember, PeerNudgeKind } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';
import { addDays, formatShortDate } from '../engine/dateUtils';
import { computeCompositeMomentum, getDayIntensity } from '../engine/momentum';
import { getThemeMeta } from '../engine/themes';
import { buildShareableInviteUrl } from '../lib/inviteLinks';
import { CloudSyncSection } from './CloudSyncSection';
import { PartnerProfileModal } from './PartnerProfileModal';
import { ThemePicker } from './ThemePicker';

const NUDGE_LABELS: Record<PeerNudgeKind, string> = {
  ping: 'Quiet Nudge',
  celebrate: 'Celebrated Momentum',
  checkin: 'Checked In',
};

function formatSignalTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export const PeersView: React.FC = () => {
  const { configured, user, profile, updateDisplayName } = useAuth();
  const { state, todayISO, syncStatus, forceSyncNow } = useCadence();
  const {
    loading,
    error,
    acceptedPeers,
    incomingRequests,
    outgoingRequests,
    incomingNudges,
    pendingInvite,
    confirmPendingInvite,
    dismissPendingInvite,
    refreshPeers,
    inviteByCode,
    acceptRequest,
    removeLink,
    nudgePeer,
    getCooldownRemainingSec,
    acknowledgeNudge,
  } = usePeers();

  const [showThemeBar, setShowThemeBar] = useState(false);
  const [inviteInput, setInviteInput] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [composerPeerId, setComposerPeerId] = useState<string | null>(null);
  const [composerKind, setComposerKind] = useState<PeerNudgeKind>('ping');
  const [composerNote, setComposerNote] = useState('');
  const [sendingNudge, setSendingNudge] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [profilePeerId, setProfilePeerId] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits]
  );
  const myComposite = useMemo(
    () => computeCompositeMomentum(activeHabits, state.logs, todayISO, todayISO),
    [activeHabits, state.logs, todayISO]
  );
  const myIntensity = useMemo(
    () => getDayIntensity(activeHabits, state.logs, todayISO, todayISO),
    [activeHabits, state.logs, todayISO]
  );

  const last7Dates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(todayISO, i - 6)),
    [todayISO]
  );

  const themeMeta = getThemeMeta(state.theme);
  const isManor = state.theme === 'manor';

  const handleCopyInvite = async () => {
    if (!profile?.inviteCode) return;
    const shareUrl = buildShareableInviteUrl(profile.inviteCode);
    const copyPayload = shareUrl || profile.inviteCode;
    try {
      await navigator.clipboard.writeText(copyPayload);
      setCopied(true);
      flashNotice(shareUrl ? 'Invite link copied.' : `Copied ${profile.inviteCode}`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      flashNotice(`Invite code: ${profile.inviteCode}`);
    }
  };

  const handleShareInvite = async () => {
    if (!profile?.inviteCode) return;
    const shareUrl = buildShareableInviteUrl(profile.inviteCode);
    const shareText = shareUrl
      ? `Join me on Cadence for quiet habit accountability: ${shareUrl}`
      : `Join me on Cadence for quiet habit accountability. Invite code: ${profile.inviteCode}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Cadence Accountability Invite',
          text: `Join me on Cadence for quiet habit accountability (${profile.inviteCode}).`,
          ...(shareUrl ? { url: shareUrl } : {}),
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      flashNotice(shareUrl ? 'Invite link copied to clipboard.' : 'Invite message copied to clipboard.');
    } catch {
      flashNotice(`Code: ${profile.inviteCode}`);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSavingName(true);
    const { error: err } = await updateDisplayName(nameDraft);
    setSavingName(false);
    if (err) {
      flashNotice(err);
    } else {
      setEditingName(false);
      flashNotice('Display name updated.');
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inviteInput.trim().toUpperCase();
    if (!clean) return;
    setInviteBusy(true);
    try {
      const status = await inviteByCode(clean);
      setInviteInput('');
      flashNotice(
        status === 'accepted'
          ? 'Connected — you both had pending invites!'
          : `Invite sent to ${clean}.`
      );
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Unable to send invite.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleQuickTapPulse = async (peer: PeerMember, kind: PeerNudgeKind) => {
    if (peer.todayPresence?.isRestDay) {
      flashNotice(`${peer.displayName} is resting today — pulses are paused.`);
      return;
    }
    try {
      await nudgePeer(peer.userId, kind);
      flashNotice(
        kind === 'celebrate'
          ? `Celebrated ${peer.displayName}'s momentum.`
          : `Quiet pulse sent to ${peer.displayName}.`
      );
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Could not send pulse.');
    }
  };

  const handleOpenNudgeComposer = (peer: PeerMember, kind: PeerNudgeKind) => {
    if (composerPeerId === peer.userId && composerKind === kind) {
      setComposerPeerId(null);
      return;
    }
    setComposerPeerId(peer.userId);
    setComposerKind(kind);
    setComposerNote('');
  };

  const handleSendNudge = async (peer: PeerMember) => {
    setSendingNudge(true);
    try {
      await nudgePeer(peer.userId, composerKind, composerNote);
      setComposerPeerId(null);
      setComposerNote('');
      flashNotice(`Sent ${NUDGE_LABELS[composerKind].toLowerCase()} to ${peer.displayName}.`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Could not send signal.');
    } finally {
      setSendingNudge(false);
    }
  };

  return (
    <div className="w-full max-w-[760px] mx-auto px-lg sm:px-xl pt-xl pb-[120px] flex flex-col gap-xl overflow-x-clip">
      <AnimatePresence>
        {notice && (
          <div className="fixed inset-x-md top-[max(14px,env(safe-area-inset-top,14px))] z-[60] flex justify-center pointer-events-none">
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="pointer-events-auto max-w-[440px] w-fit px-lg py-xs rounded-2xl bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface font-label text-label-sm shadow-md text-center leading-snug"
            >
              {notice}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="flex items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
            Accountability Circle
          </span>
          <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface">
            Peers
          </h1>
        </div>
        <div className="flex items-center gap-xs sm:gap-sm">
          {configured && user && (
            <button
              type="button"
              onClick={() => {
                forceSyncNow().catch(() => {});
                refreshPeers().catch(() => {});
              }}
              aria-label="Refresh peer status"
              className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowThemeBar((v) => !v)}
            className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm"
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/20"
              style={{ backgroundColor: themeMeta.signalHex }}
            />
            <span>{themeMeta.shortName}</span>
          </button>
        </div>
      </header>

      <AnimatePresence>
        {showThemeBar && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="p-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Choose Surface Palette
              </span>
              <ThemePicker onSelect={() => setShowThemeBar(false)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!configured || !user ? (
        <section className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-lg">
          <div className="flex items-start gap-md">
            <div className="w-10 h-10 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center text-light-primary dark:text-dark-signal flex-shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div className="flex flex-col gap-xs">
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Quiet Accountability, Zero Noise
              </h2>
              <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary leading-relaxed">
                Sign in to sync your daily presence and link with trusted partners via invite code.
                Partners only see your composite momentum score, settled count, and rest shield status
                — never your private ritual names or journal entries.
              </p>
            </div>
          </div>

          <CloudSyncSection onFlashNotice={flashNotice} />
        </section>
      ) : (
        <>
          {/* Your Presence & Invite Card */}
          <section className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-md">
            <div className="flex items-start justify-between gap-md flex-wrap">
              <div className="flex flex-col gap-xs min-w-0 flex-1">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                  Your Shared Presence
                </span>
                {editingName ? (
                  <form onSubmit={handleSaveName} className="flex items-center gap-xs pt-xs">
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      placeholder="Your name..."
                      maxLength={32}
                      className="px-md py-xs rounded-DEFAULT bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
                    />
                    <button
                      type="submit"
                      disabled={savingName || !nameDraft.trim()}
                      className="px-md py-xs rounded-DEFAULT bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      className="p-xs text-light-ink-secondary dark:text-dark-ink-secondary"
                      aria-label="Cancel rename"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-xs">
                    <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                      {profile?.displayName || user.email || 'Cadence Member'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(profile?.displayName || '');
                        setEditingName(true);
                      }}
                      aria-label="Edit display name"
                      className="text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex items-center gap-sm font-mono text-mono-sm tabular-nums">
                <span className="text-light-primary dark:text-dark-signal">
                  {myComposite.score.toFixed(1)}
                </span>
                <span className="text-light-ink-muted dark:text-dark-ink-muted">·</span>
                <span className="text-light-ink-secondary dark:text-dark-ink-secondary">
                  {activeHabits.length === 0
                    ? 'No rituals'
                    : myIntensity.allRest
                    ? 'Rest Shield'
                    : `${myIntensity.completed}/${myIntensity.total} settled`}
                </span>
              </div>
            </div>

            {profile?.inviteCode && (
              <div className="flex items-center justify-between gap-sm flex-wrap px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline">
                <div className="flex items-center gap-sm">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                    Your Invite Code
                  </span>
                  <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tracking-wide">
                    {profile.inviteCode}
                  </span>
                </div>
                <div className="flex items-center gap-xs">
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-ink-muted transition-colors"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-light-calm dark:text-dark-calm" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareInvite}
                    className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-ink-muted transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </div>
              </div>
            )}

            {syncStatus !== 'synced' && (
              <div className="flex items-center justify-between text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                <span>Cloud sync status: {syncStatus}</span>
                <button
                  type="button"
                  onClick={() => forceSyncNow().catch(() => {})}
                  className="font-label text-label-sm text-light-primary dark:text-dark-signal hover:underline"
                >
                  Push presence now
                </button>
              </div>
            )}
          </section>

          {/* Pending Invite Link Preview */}
          {pendingInvite && (
            <section className="p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-primary/40 dark:border-dark-signal/40 flex items-center justify-between gap-md flex-wrap">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                  Invite Link · {pendingInvite.code}
                </span>
                <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                  {pendingInvite.loading
                    ? 'Checking invite…'
                    : pendingInvite.error
                    ? pendingInvite.error
                    : `Connect with ${pendingInvite.preview?.displayName}?`}
                </span>
              </div>
              <div className="flex items-center gap-xs">
                {pendingInvite.preview && (
                  <button
                    type="button"
                    onClick={() =>
                      confirmPendingInvite()
                        .then((st) =>
                          flashNotice(
                            st === 'accepted'
                              ? `Connected with ${pendingInvite.preview?.displayName}.`
                              : `Invite sent to ${pendingInvite.preview?.displayName}.`
                          )
                        )
                        .catch((e) => flashNotice(e.message))
                    }
                    className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                  >
                    Connect
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissPendingInvite}
                  className="px-md py-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary"
                >
                  Dismiss
                </button>
              </div>
            </section>
          )}

          {/* Connect with a Partner */}
          <section className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-sm">
            <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
              Connect with a Partner
            </h2>
            <form onSubmit={handleInviteSubmit} className="flex items-center gap-sm">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                placeholder="Enter invite code (e.g. CAD-7K2M)"
                disabled={inviteBusy}
                maxLength={16}
                className="flex-1 min-w-0 px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
              />
              <button
                type="submit"
                disabled={inviteBusy || inviteInput.trim().length < 4}
                className="flex-shrink-0 inline-flex items-center gap-xs px-lg py-sm rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md disabled:opacity-50 transition-opacity"
              >
                <UserPlus className="w-4 h-4" />
                <span>{inviteBusy ? 'Sending…' : 'Invite'}</span>
              </button>
            </form>
          </section>

          {error && (
            <div className="px-lg py-md rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-tertiary-40/40 dark:border-dark-caution/40 font-body text-body-sm text-tertiary-40 dark:text-dark-caution">
              {error}
            </div>
          )}

          {/* Pending Requests */}
          {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
            <section className="flex flex-col gap-md">
              <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Pending Invites
              </h2>
              <div className="flex flex-col gap-sm">
                {incomingRequests.map((req) => (
                  <article
                    key={req.linkId}
                    className="p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-md flex-wrap"
                  >
                    <div className="flex flex-col">
                      <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                        {req.displayName}
                      </span>
                      <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                        Wants to share daily accountability
                      </span>
                    </div>
                    <div className="flex items-center gap-xs">
                      <button
                        type="button"
                        onClick={() =>
                          acceptRequest(req.linkId)
                            .then(() => flashNotice(`Connected with ${req.displayName}.`))
                            .catch((e) => flashNotice(e.message))
                        }
                        className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          removeLink(req.linkId)
                            .then(() => flashNotice('Invite declined.'))
                            .catch((e) => flashNotice(e.message))
                        }
                        className="px-md py-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary"
                      >
                        Decline
                      </button>
                    </div>
                  </article>
                ))}

                {outgoingRequests.map((req) => (
                  <article
                    key={req.linkId}
                    className="p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-md"
                  >
                    <div className="flex flex-col">
                      <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                        {req.displayName}
                      </span>
                      <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                        Invite pending · {req.inviteCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        removeLink(req.linkId)
                          .then(() => flashNotice('Invite cancelled.'))
                          .catch((e) => flashNotice(e.message))
                      }
                      className="px-md py-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface"
                    >
                      Cancel
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Recent Incoming Signals / Nudges */}
          {incomingNudges.length > 0 && (
            <section className="flex flex-col gap-md">
              <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Signals Received
              </h2>
              <div className="flex flex-col gap-sm">
                {incomingNudges.slice(0, 6).map((nudge) => {
                  const isUnread = !nudge.readAt;
                  return (
                    <article
                      key={nudge.id}
                      className={`p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border flex items-start justify-between gap-md ${
                        isUnread
                          ? 'border-light-primary dark:border-dark-signal'
                          : 'border-light-outline dark:border-dark-outline opacity-80'
                      }`}
                    >
                      <div className="flex flex-col gap-xs min-w-0">
                        <div className="flex items-center gap-sm flex-wrap">
                          <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                            {nudge.senderName}
                          </span>
                          <span className="px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-label text-label-sm text-light-primary dark:text-dark-signal">
                            {NUDGE_LABELS[nudge.kind]}
                          </span>
                          <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted">
                            {formatSignalTime(nudge.createdAt)}
                          </span>
                        </div>
                        {nudge.note && (
                          <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                            “{nudge.note}”
                          </p>
                        )}
                      </div>
                      {isUnread && (
                        <button
                          type="button"
                          onClick={() => acknowledgeNudge(nudge.id).catch(() => {})}
                          aria-label="Acknowledge signal"
                          className="flex-shrink-0 inline-flex items-center gap-xs px-sm py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-ink-muted"
                        >
                          <Check className="w-3.5 h-3.5 text-light-calm dark:text-dark-calm" />
                          <span>Seen</span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Accepted Accountability Partners */}
          <section className="flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Accountability Partners
              </h2>
              <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
                {acceptedPeers.length} linked
              </span>
            </div>

            {acceptedPeers.length === 0 ? (
              <div className="p-2xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-center flex flex-col items-center gap-sm">
                <p className="font-body text-body-md text-light-ink-secondary dark:text-dark-ink-secondary max-w-sm">
                  No accountability partners linked yet. Share your invite code above or enter a
                  partner’s code to begin.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-md">
                {acceptedPeers.map((peer) => {
                  const tp = peer.todayPresence;
                  const activeToday = Boolean(
                    tp && (tp.isRestDay || tp.settledCount > 0 || tp.compositeScore > 0)
                  );
                  const isComposing = composerPeerId === peer.userId;

                  return (
                    <article
                      key={peer.linkId}
                      className={`p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border transition-colors flex flex-col gap-md ${
                        activeToday && isManor
                          ? 'manor-settled border-light-outline dark:border-dark-outline'
                          : 'border-light-outline dark:border-dark-outline'
                      }`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setProfilePeerId(peer.userId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setProfilePeerId(peer.userId);
                          }
                        }}
                        className="flex items-start justify-between gap-md cursor-pointer group"
                      >
                        <div className="flex items-center gap-md min-w-0">
                          <div className="w-10 h-10 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline group-hover:border-light-ink-muted flex items-center justify-center font-display text-headline-md text-light-primary dark:text-dark-signal flex-shrink-0 transition-colors">
                            {peer.displayName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex flex-col gap-0.5">
                            <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate group-hover:underline">
                              {peer.displayName}
                            </h3>
                            <div className="flex items-center gap-xs font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                              {tp ? (
                                tp.isRestDay ? (
                                  <span className="inline-flex items-center gap-xs text-light-calm dark:text-dark-calm">
                                    <Shield className="w-3.5 h-3.5" />
                                    Rest Shield today
                                  </span>
                                ) : tp.totalCount > 0 ? (
                                  <span>
                                    {tp.settledCount}/{tp.totalCount} settled today
                                  </span>
                                ) : (
                                  <span>Synced today</span>
                                )
                              ) : (
                                <span>No check-in synced yet today</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end flex-shrink-0">
                          <span className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums leading-none">
                            {tp ? tp.compositeScore.toFixed(1) : '—'}
                          </span>
                          {tp && (
                            <span
                              className={`font-mono text-mono-sm tabular-nums mt-xs ${
                                tp.compositeDelta >= 0
                                  ? 'text-light-calm dark:text-dark-calm'
                                  : 'text-tertiary-40 dark:text-dark-caution'
                              }`}
                            >
                              {tp.compositeDelta >= 0 ? '+' : ''}
                              {tp.compositeDelta.toFixed(1)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 7-Day Presence Ribbon */}
                      <div className="flex items-center justify-between gap-sm pt-xs border-t border-light-outline dark:border-dark-outline">
                        <div className="flex items-center gap-xs" aria-label="7-day peer presence">
                          {last7Dates.map((dISO) => {
                            const day = peer.recentPresence.find((p) => p.dateISO === dISO);
                            let dotCls = 'bg-light-surface-well dark:bg-dark-surface-well';
                            if (day?.isRestDay) {
                              dotCls = 'border border-light-calm dark:border-dark-calm bg-transparent';
                            } else if (day && day.totalCount > 0 && day.settledCount >= day.totalCount) {
                              dotCls = 'bg-light-signal dark:bg-dark-signal';
                            } else if (day && (day.settledCount > 0 || day.compositeScore > 0)) {
                              dotCls = 'bg-light-signal/45 dark:bg-dark-signal/45';
                            }
                            return (
                              <span
                                key={dISO}
                                title={`${formatShortDate(dISO)}${
                                  day ? `: ${day.compositeScore.toFixed(1)}` : ''
                                }`}
                                className={`w-2.5 h-2.5 rounded-full ${dotCls}`}
                              />
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-xs flex-wrap justify-end">
                          {tp?.isRestDay ? (
                            <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full border border-light-calm/35 dark:border-dark-calm/35 text-light-calm dark:text-dark-calm font-label text-label-sm">
                              <Shield className="w-3 h-3" />
                              <span>Resting</span>
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={getCooldownRemainingSec(peer.userId) > 0}
                                onClick={() => handleQuickTapPulse(peer, 'ping')}
                                className="inline-flex items-center gap-xs px-sm py-xs rounded-full border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-sm transition-colors disabled:opacity-50"
                              >
                                <Bell className="w-3 h-3" />
                                <span>
                                  {getCooldownRemainingSec(peer.userId) > 0 ? 'Sent' : 'Pulse'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={getCooldownRemainingSec(peer.userId) > 0}
                                onClick={() => handleQuickTapPulse(peer, 'celebrate')}
                                className="inline-flex items-center gap-xs px-sm py-xs rounded-full border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-sm transition-colors disabled:opacity-50"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Celebrate</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenNudgeComposer(peer, 'checkin')}
                                className={`inline-flex items-center gap-xs px-sm py-xs rounded-full border font-label text-label-sm transition-colors ${
                                  isComposing
                                    ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                                    : 'border-light-outline dark:border-dark-outline text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface'
                                }`}
                              >
                                <Send className="w-3 h-3" />
                                <span>Note</span>
                              </button>
                            </>
                          )}

                          {confirmRemoveId === peer.linkId ? (
                            <button
                              type="button"
                              onClick={() => {
                                removeLink(peer.linkId)
                                  .then(() => {
                                    setConfirmRemoveId(null);
                                    flashNotice(`Removed ${peer.displayName}.`);
                                  })
                                  .catch((e) => flashNotice(e.message));
                              }}
                              className="px-sm py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(peer.linkId)}
                              aria-label={`Remove ${peer.displayName}`}
                              className="p-xs rounded-full text-light-ink-muted dark:text-dark-ink-muted hover:text-light-primary dark:hover:text-dark-signal transition-colors"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <AnimatePresence>
                        {isComposing && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                          >
                            <div className="pt-xs flex items-center gap-xs">
                              <input
                                type="text"
                                value={composerNote}
                                onChange={(e) => setComposerNote(e.target.value)}
                                maxLength={140}
                                placeholder={`Optional note for ${NUDGE_LABELS[composerKind].toLowerCase()}...`}
                                className="flex-1 min-w-0 px-md py-xs rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
                              />
                              <button
                                type="button"
                                disabled={sendingNudge}
                                onClick={() => handleSendNudge(peer)}
                                className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" />
                                <span>{sendingNudge ? 'Sending…' : 'Send'}</span>
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
      <PartnerProfileModal
        open={Boolean(profilePeerId)}
        initialPeerId={profilePeerId}
        onClose={() => setProfilePeerId(null)}
        onFlashNotice={flashNotice}
      />
    </div>
  );
};
