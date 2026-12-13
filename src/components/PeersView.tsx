import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  Edit3,
  HeartHandshake,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  Share2,
  Shield,
  Sparkles,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { PeerMember, PeerNudge, PeerNudgeKind } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';
import { addDays, formatShortDate } from '../engine/dateUtils';
import { computeCompositeMomentum, getDayIntensity } from '../engine/momentum';
import { getThemeMeta } from '../engine/themes';
import { buildShareableInviteUrl } from '../lib/inviteLinks';
import { CloudSyncSection } from './CloudSyncSection';
import { PartnerProfileModal } from './PartnerProfileModal';
import { PeerRingAvatar } from './PeerRingAvatar';
import { ProfilePhotoControl } from './ProfilePhotoControl';
import { ThemePicker } from './ThemePicker';

const KIND_LABELS: Record<PeerNudgeKind, string> = {
  ping: 'Quiet Pulse',
  celebrate: 'Celebrated',
  checkin: 'Note',
};

function toDayKey(iso: string): string {
  try {
    const d = new Date(iso);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  } catch {
    return '';
  }
}

function formatDayLabel(dayKey: string, todayISO: string): string {
  if (!dayKey) return '';
  if (dayKey === todayISO) return 'Today';
  if (dayKey === addDays(todayISO, -1)) return 'Yesterday';
  return formatShortDate(dayKey);
}

function formatMessageTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatListTime(iso: string, todayISO: string): string {
  const key = toDayKey(iso);
  if (key === todayISO) return formatMessageTime(iso);
  if (key === addDays(todayISO, -1)) return 'Yesterday';
  return formatShortDate(key);
}

function formatPresenceLine(peer: PeerMember): string {
  const tp = peer.todayPresence;
  if (!tp) return 'No check-in synced yet';
  if (tp.isRestDay) return 'Rest Shield today';
  if (tp.totalCount > 0) return `${tp.settledCount}/${tp.totalCount} settled today`;
  return 'Synced today';
}

function formatMessagePreview(msg: PeerNudge, userId: string): string {
  const isMine = msg.senderId === userId;
  const prefix = isMine ? 'You: ' : '';
  if (msg.note.trim()) {
    return `${prefix}${msg.note.trim()}`;
  }
  if (msg.kind === 'celebrate') {
    return isMine ? 'You celebrated momentum' : 'Celebrated your momentum';
  }
  if (msg.kind === 'ping') {
    return isMine ? 'You sent a quiet pulse' : 'Sent a quiet pulse';
  }
  return `${prefix}Checked in`;
}

export interface PeersViewProps {
  isKeyboardOpen?: boolean;
  isDockHidden?: boolean;
  onChatThreadActiveChange?: (active: boolean) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

export const PeersView: React.FC<PeersViewProps> = ({
  isKeyboardOpen = false,
  isDockHidden = false,
  onChatThreadActiveChange,
  onRegisterBackHandler,
}) => {
  const { configured, user, profile, updateDisplayName } = useAuth();
  const { state, todayISO, syncStatus, forceSyncNow } = useCadence();
  const {
    loading,
    error,
    acceptedPeers,
    incomingRequests,
    outgoingRequests,
    messages,
    unreadOfflineNudges,
    pulsedPeerId,
    pendingInvite,
    setActiveChatPeerId,
    confirmPendingInvite,
    dismissPendingInvite,
    refreshPeers,
    inviteByCode,
    acceptRequest,
    removeLink,
    nudgePeer,
    getCooldownRemainingSec,
    acknowledgePeerMessages,
  } = usePeers();

  const [showThemeBar, setShowThemeBar] = useState(false);
  const [showCircleSheet, setShowCircleSheet] = useState(false);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [inviteInput, setInviteInput] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [chatDraft, setChatDraft] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [profilePeerId, setProfilePeerId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const autoOpenedInviteRef = useRef(false);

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

  // Organize conversations: latest message per peer + unread count + sorted thread order
  const threadMetaByPeer = useMemo(() => {
    const map = new Map<
      string,
      { lastMessage: PeerNudge | null; unreadCount: number; thread: PeerNudge[] }
    >();
    if (!user?.id) return map;

    for (const peer of acceptedPeers) {
      map.set(peer.userId, { lastMessage: null, unreadCount: 0, thread: [] });
    }

    // messages arrives sorted newest-first
    for (const msg of messages) {
      const peerId = msg.senderId === user.id ? msg.recipientId : msg.senderId;
      const entry = map.get(peerId);
      if (!entry) continue;
      if (!entry.lastMessage) entry.lastMessage = msg;
      if (msg.recipientId === user.id && !msg.readAt) entry.unreadCount += 1;
      entry.thread.push(msg);
    }

    // Reverse each thread into chronological ascending order (oldest -> newest)
    for (const entry of map.values()) {
      entry.thread.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }

    return map;
  }, [acceptedPeers, messages, user?.id]);

  const sortedPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? acceptedPeers.filter((p) => p.displayName.toLowerCase().includes(q))
      : acceptedPeers;

    return filtered.slice().sort((a, b) => {
      const ma = threadMetaByPeer.get(a.userId);
      const mb = threadMetaByPeer.get(b.userId);
      const unreadDiff = (mb?.unreadCount || 0) - (ma?.unreadCount || 0);
      if (unreadDiff !== 0) return unreadDiff;
      const timeA = ma?.lastMessage?.createdAt || '';
      const timeB = mb?.lastMessage?.createdAt || '';
      if (timeA !== timeB) return timeB.localeCompare(timeA);
      return a.displayName.localeCompare(b.displayName);
    });
  }, [acceptedPeers, searchQuery, threadMetaByPeer]);

  // Keep selectedPeerId valid, and auto-select top conversation on desktop viewports
  useEffect(() => {
    if (selectedPeerId && !acceptedPeers.some((p) => p.userId === selectedPeerId)) {
      setSelectedPeerId(null);
      return;
    }
    if (
      !selectedPeerId &&
      sortedPeers.length > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 768
    ) {
      setSelectedPeerId(sortedPeers[0].userId);
    }
  }, [acceptedPeers, selectedPeerId, sortedPeers]);

  // Auto-open the Invite sheet when signed in with zero partners yet
  useEffect(() => {
    if (
      configured &&
      user &&
      !loading &&
      acceptedPeers.length === 0 &&
      !autoOpenedInviteRef.current
    ) {
      autoOpenedInviteRef.current = true;
      setShowCircleSheet(true);
    }
  }, [acceptedPeers.length, configured, loading, user]);

  const activePeer = useMemo(
    () => acceptedPeers.find((p) => p.userId === selectedPeerId) || null,
    [acceptedPeers, selectedPeerId]
  );

  // Track which peer thread is actively visible and clear its unread count
  const activeUnreadCount = activePeer
    ? threadMetaByPeer.get(activePeer.userId)?.unreadCount || 0
    : 0;

  useEffect(() => {
    setActiveChatPeerId(activePeer?.userId || null);
    return () => {
      setActiveChatPeerId(null);
    };
  }, [activePeer?.userId, setActiveChatPeerId]);

  useEffect(() => {
    if (activePeer?.userId && activeUnreadCount > 0) {
      acknowledgePeerMessages(activePeer.userId).catch(() => {});
    }
  }, [acknowledgePeerMessages, activePeer?.userId, activeUnreadCount]);

  const activeThread = useMemo(
    () => (activePeer ? threadMetaByPeer.get(activePeer.userId)?.thread || [] : []),
    [activePeer, threadMetaByPeer]
  );

  // Scroll chat to newest bubble whenever thread changes, grows, or keyboard opens
  useEffect(() => {
    if (!activePeer) return;
    const raf = window.requestAnimationFrame(() => {
      threadEndRef.current?.scrollIntoView({
        behavior: isKeyboardOpen ? 'auto' : 'smooth',
        block: 'end',
      });
    });
    let timer: number | null = null;
    if (isKeyboardOpen) {
      timer = window.setTimeout(() => {
        threadEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      }, 180);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [activePeer, activeThread.length, isKeyboardOpen]);

  useEffect(() => {
    onChatThreadActiveChange?.(Boolean(activePeer));
    return () => {
      onChatThreadActiveChange?.(false);
    };
  }, [activePeer, onChatThreadActiveChange]);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const handler = () => {
      if (profilePeerId) {
        setProfilePeerId(null);
        return true;
      }
      if (showCircleSheet) {
        setShowCircleSheet(false);
        return true;
      }
      if (showThemeBar) {
        setShowThemeBar(false);
        return true;
      }
      if (activePeer && typeof window !== 'undefined' && window.innerWidth < 768) {
        setSelectedPeerId(null);
        setConfirmRemoveId(null);
        return true;
      }
      return false;
    };
    onRegisterBackHandler(handler);
    return () => onRegisterBackHandler(null);
  }, [activePeer, onRegisterBackHandler, profilePeerId, showCircleSheet, showThemeBar]);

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
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      flashNotice(
        shareUrl ? 'Invite link copied to clipboard.' : 'Invite message copied to clipboard.'
      );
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
          ? 'Connected — you can now message each other!'
          : `Invite sent to ${clean}.`
      );
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Unable to send invite.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleSendQuickSignal = async (peer: PeerMember, kind: PeerNudgeKind, presetNote?: string) => {
    if (peer.todayPresence?.isRestDay) {
      flashNotice(`${peer.displayName} is resting today — signals are paused.`);
      return;
    }
    try {
      await nudgePeer(peer.userId, kind, presetNote);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Could not send signal.');
    }
  };

  const handleSendChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || !chatDraft.trim() || sendingMsg) return;
    const text = chatDraft.trim();
    setSendingMsg(true);
    setChatDraft('');
    try {
      await nudgePeer(activePeer.userId, 'checkin', text);
    } catch (err) {
      setChatDraft(text);
      flashNotice(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const pendingRequestTotal = incomingRequests.length + outgoingRequests.length;
  const signedInLayoutClass = isDockHidden
    ? isKeyboardOpen
      ? 'h-[var(--app-vh,100dvh)] pt-xs sm:pt-md pb-xs'
      : 'h-[var(--app-vh,100dvh)] md:h-[calc(var(--app-vh,100dvh)-96px)] md:min-h-[500px] pt-sm sm:pt-xl pb-[max(8px,env(safe-area-inset-bottom,8px))] md:pb-sm'
    : 'h-[calc(var(--app-vh,100dvh)-86px)] md:h-[calc(var(--app-vh,100dvh)-96px)] md:min-h-[500px] pt-md sm:pt-xl pb-sm';

  return (
    <div
      className={`w-full max-w-[920px] mx-auto px-sm sm:px-xl flex flex-col gap-md overflow-x-clip ${
        configured && user ? signedInLayoutClass : 'pt-md sm:pt-xl pb-[120px]'
      }`}
    >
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

      {/* Outer Header (hidden on < md when actively viewing a chat thread so chat fills mobile screen) */}
      <header
        className={`flex items-end justify-between gap-md flex-shrink-0 px-xs sm:px-0 ${
          activePeer ? 'hidden md:flex' : 'flex'
        }`}
      >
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
            <>
              <button
                type="button"
                onClick={() => setShowCircleSheet((v) => !v)}
                className={`inline-flex items-center gap-xs pl-1.5 pr-md py-1 rounded-full border font-label text-label-sm transition-colors ${
                  showCircleSheet
                    ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                    : 'bg-light-surface-well dark:bg-dark-surface-well border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName || 'Profile'}
                    className="w-5 h-5 rounded-full object-cover flex-shrink-0"
                  />
                ) : (
                  <UserPlus className="w-3.5 h-3.5 ml-1.5" />
                )}
                <span>Profile</span>
                {profile?.inviteCode && (
                  <span className="hidden sm:inline font-mono text-[10px] opacity-75">
                    · {profile.inviteCode}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  forceSyncNow().catch(() => {});
                  refreshPeers().catch(() => {});
                }}
                aria-label="Refresh peer messages"
                className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </>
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
            className="overflow-hidden flex-shrink-0"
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
                Sign in to message trusted accountability partners, send quiet pulses, and share
                your daily momentum ring — never your private habits or journal notes.
              </p>
            </div>
          </div>

          <CloudSyncSection onFlashNotice={flashNotice} />
        </section>
      ) : (
        <>
          {/* Collapsible Invite & Self Presence Drawer */}
          <AnimatePresence>
            {showCircleSheet && (
              <motion.section
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden flex-shrink-0"
              >
                <div className="p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-md">
                  <div className="flex items-start justify-between gap-md flex-wrap">
                    <div className="flex items-center gap-md min-w-0 flex-1 flex-wrap">
                      <ProfilePhotoControl onFlashNotice={flashNotice} size="md" />
                      <div className="flex flex-col gap-xs min-w-0 flex-1">
                        <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                          Your Shared Profile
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
                    </div>

                    <div className="flex items-center gap-xs">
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
                            : `${myIntensity.completed}/${myIntensity.total}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCircleSheet(false)}
                        aria-label="Close invite drawer"
                        className="w-7 h-7 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-sm">
                    {profile?.inviteCode && (
                      <div className="flex items-center justify-between gap-sm px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline">
                        <div className="flex items-center gap-sm min-w-0">
                          <span className="font-label text-[10px] uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                            Code
                          </span>
                          <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tracking-wide truncate">
                            {profile.inviteCode}
                          </span>
                        </div>
                        <div className="flex items-center gap-xs flex-shrink-0">
                          <button
                            type="button"
                            onClick={handleCopyInvite}
                            className="inline-flex items-center gap-1 px-sm py-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-ink-muted transition-colors"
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
                            className="inline-flex items-center gap-1 px-sm py-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-ink-muted transition-colors"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Share</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleInviteSubmit} className="flex items-center gap-xs">
                      <input
                        type="text"
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                        placeholder="Enter invite code (CAD-7K2M)"
                        disabled={inviteBusy}
                        maxLength={16}
                        className="flex-1 min-w-0 px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
                      />
                      <button
                        type="submit"
                        disabled={inviteBusy || inviteInput.trim().length < 4}
                        className="flex-shrink-0 inline-flex items-center gap-xs px-md py-sm rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50 transition-opacity"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{inviteBusy ? 'Adding…' : 'Connect'}</span>
                      </button>
                    </form>
                  </div>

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
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* Pending Invite Link Preview */}
          {pendingInvite && (
            <section className="p-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-primary/40 dark:border-dark-signal/40 flex items-center justify-between gap-md flex-wrap flex-shrink-0">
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

          {error && (
            <div className="px-lg py-sm rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-tertiary-40/40 dark:border-dark-caution/40 font-body text-body-sm text-tertiary-40 dark:text-dark-caution flex-shrink-0">
              {error}
            </div>
          )}

          {/* Main Chat Workspace */}
          <section className="flex-1 min-h-0 rounded-2xl bg-light-surface-card/95 dark:bg-dark-surface-card/95 border border-light-outline dark:border-dark-outline shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-[310px_1fr]">
            {/* Left Pane: Conversation List */}
            <aside
              className={`min-h-0 flex-col md:border-r border-light-outline dark:border-dark-outline ${
                activePeer ? 'hidden md:flex' : 'flex'
              }`}
            >
              <div className="px-lg py-md border-b border-light-outline dark:border-dark-outline flex flex-col gap-sm flex-shrink-0">
                <div className="flex items-center justify-between gap-sm">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                    Messages
                  </span>
                  <div className="flex items-center gap-xs">
                    {pendingRequestTotal > 0 && (
                      <span className="px-sm py-0.5 rounded-full bg-light-signal/15 dark:bg-dark-signal/20 text-light-primary dark:text-dark-signal font-label text-[10px]">
                        {pendingRequestTotal} request{pendingRequestTotal === 1 ? '' : 's'}
                      </span>
                    )}
                    <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                      {acceptedPeers.length}
                    </span>
                  </div>
                </div>

                {acceptedPeers.length >= 4 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-light-ink-muted dark:text-dark-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter partners..."
                      className="w-full pl-8 pr-md py-1.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
                    />
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto">
                {/* Chat Requests Section */}
                {pendingRequestTotal > 0 && (
                  <div className="p-sm border-b border-light-outline dark:border-dark-outline bg-light-surface-well/45 dark:bg-dark-surface-well/45 flex flex-col gap-xs">
                    <span className="px-sm font-label text-[10px] uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                      Partner Requests
                    </span>
                    {incomingRequests.map((req) => (
                      <div
                        key={req.linkId}
                        className="p-sm rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-sm"
                      >
                        <div className="min-w-0 flex flex-col">
                          <span className="font-title text-body-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {req.displayName}
                          </span>
                          <span className="font-body text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary">
                            Wants to connect
                          </span>
                        </div>
                        <div className="flex items-center gap-xs flex-shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              acceptRequest(req.linkId)
                                .then(() => {
                                  setSelectedPeerId(req.userId);
                                  flashNotice(`Connected with ${req.displayName}.`);
                                })
                                .catch((e) => flashNotice(e.message))
                            }
                            className="px-sm py-1 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[11px]"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              removeLink(req.linkId)
                                .then(() => flashNotice('Request declined.'))
                                .catch((e) => flashNotice(e.message))
                            }
                            aria-label={`Decline ${req.displayName}`}
                            className="p-1 rounded-full border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {outgoingRequests.map((req) => (
                      <div
                        key={req.linkId}
                        className="px-sm py-1.5 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-sm"
                      >
                        <div className="min-w-0 flex flex-col">
                          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">
                            {req.displayName}
                          </span>
                          <span className="font-mono text-[10px] text-light-ink-muted dark:text-dark-ink-muted">
                            Pending · {req.inviteCode}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            removeLink(req.linkId)
                              .then(() => flashNotice('Invite cancelled.'))
                              .catch((e) => flashNotice(e.message))
                          }
                          className="font-label text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {sortedPeers.length === 0 ? (
                  <div className="p-2xl text-center flex flex-col items-center gap-md">
                    <div className="w-11 h-11 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div className="flex flex-col gap-xs max-w-[240px]">
                      <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                        {acceptedPeers.length === 0 ? 'No chats yet' : 'No matches'}
                      </span>
                      <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                        {acceptedPeers.length === 0
                          ? 'Share your invite link or add a partner code above to start quiet check-ins.'
                          : 'Try a different partner name.'}
                      </p>
                    </div>
                    {acceptedPeers.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCircleSheet(true)}
                        className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add Partner</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline/60 dark:divide-dark-outline/60">
                    {sortedPeers.map((peer) => {
                      const meta = threadMetaByPeer.get(peer.userId);
                      const lastMsg = meta?.lastMessage || null;
                      const unread = meta?.unreadCount || 0;
                      const isSelected = activePeer?.userId === peer.userId;
                      const hasUnreadFromPeer = unreadOfflineNudges.some(
                        (n) => n.senderId === peer.userId
                      );

                      const previewText = lastMsg
                        ? formatMessagePreview(lastMsg, user.id)
                        : formatPresenceLine(peer);
                      const timeText = lastMsg
                        ? formatListTime(lastMsg.createdAt, todayISO)
                        : peer.todayPresence
                        ? `${peer.todayPresence.compositeScore.toFixed(0)}`
                        : '';

                      return (
                        <button
                          key={peer.linkId}
                          type="button"
                          onClick={() => {
                            setSelectedPeerId(peer.userId);
                            setConfirmRemoveId(null);
                            if (typeof window !== 'undefined' && window.innerWidth < 768) {
                              setShowThemeBar(false);
                              setShowCircleSheet(false);
                            }
                          }}
                          className={`w-full text-left px-md py-md flex items-center gap-md transition-colors ${
                            isSelected
                              ? 'bg-light-surface-well dark:bg-dark-surface-well'
                              : 'hover:bg-light-surface-well/50 dark:hover:bg-dark-surface-well/50'
                          } ${isManor && peer.todayPresence?.settledCount ? 'manor-settled' : ''}`}
                        >
                          <PeerRingAvatar
                            peer={peer}
                            size="md"
                            isManor={isManor}
                            isPulsing={pulsedPeerId === peer.userId}
                            showUnreadDot={hasUnreadFromPeer && !isSelected}
                          />

                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <div className="flex items-center justify-between gap-xs">
                              <span
                                className={`font-title text-title-sm truncate ${
                                  unread > 0
                                    ? 'text-light-on-surface dark:text-dark-on-surface font-semibold'
                                    : 'text-light-on-surface dark:text-dark-on-surface'
                                }`}
                              >
                                {peer.displayName}
                              </span>
                              <span className="font-mono text-[10px] text-light-ink-muted dark:text-dark-ink-muted flex-shrink-0 tabular-nums">
                                {timeText}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-xs">
                              <span
                                className={`font-body text-body-sm truncate ${
                                  unread > 0
                                    ? 'text-light-on-surface dark:text-dark-on-surface font-medium'
                                    : peer.todayPresence?.isRestDay && !lastMsg
                                    ? 'text-light-calm dark:text-dark-calm'
                                    : 'text-light-ink-secondary dark:text-dark-ink-secondary'
                                }`}
                              >
                                {previewText}
                              </span>

                              <div className="flex items-center gap-1 flex-shrink-0">
                                {unread > 0 && (
                                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-light-signal dark:bg-dark-signal text-white font-mono text-[10px] flex items-center justify-center tabular-nums">
                                    {unread}
                                  </span>
                                )}
                                {unread === 0 && peer.todayPresence && (
                                  <span className="font-mono text-[10px] text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                                    {peer.todayPresence.compositeScore.toFixed(0)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>

            {/* Right Pane: Active Chat Thread */}
            <div
              className={`min-h-0 flex-col bg-light-surface/40 dark:bg-dark-surface/40 ${
                activePeer ? 'flex' : 'hidden md:flex'
              }`}
            >
              {!activePeer ? (
                <div className="flex-1 flex flex-col items-center justify-center p-2xl text-center gap-sm">
                  <div className="w-12 h-12 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                    Select a partner conversation
                  </h2>
                  <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary max-w-xs">
                    Keep check-ins quiet and supportive. Send a quick note, a haptic pulse, or tap
                    their profile ring to inspect shared rituals.
                  </p>
                </div>
              ) : (
                <>
                  {/* Chat Thread Header */}
                  <div className="px-sm sm:px-lg py-sm sm:py-md border-b border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card flex items-center justify-between gap-sm flex-shrink-0">
                    <div className="flex items-center gap-xs sm:gap-sm min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPeerId(null);
                          setConfirmRemoveId(null);
                        }}
                        aria-label="Back to messages"
                        className="md:hidden w-8 h-8 rounded-full flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary hover:bg-light-surface-well dark:hover:bg-dark-surface-well flex-shrink-0"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setProfilePeerId(activePeer.userId)}
                        className="flex items-center gap-sm min-w-0 text-left group"
                      >
                        <PeerRingAvatar
                          peer={activePeer}
                          size="sm"
                          isManor={isManor}
                          isPulsing={pulsedPeerId === activePeer.userId}
                        />
                        <div className="min-w-0 flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate group-hover:underline">
                              {activePeer.displayName}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-light-ink-muted dark:text-dark-ink-muted flex-shrink-0" />
                          </div>
                          <div className="flex items-center gap-1.5 font-body text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary truncate">
                            {activePeer.todayPresence?.isRestDay ? (
                              <span className="inline-flex items-center gap-1 text-light-calm dark:text-dark-calm">
                                <Shield className="w-3 h-3" />
                                Rest Shield today
                              </span>
                            ) : (
                              <>
                                <span className="font-mono tabular-nums">
                                  {activePeer.todayPresence
                                    ? activePeer.todayPresence.compositeScore.toFixed(1)
                                    : '—'}
                                </span>
                                <span>·</span>
                                <span className="truncate">{formatPresenceLine(activePeer)}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    </div>

                    <div className="flex items-center gap-xs flex-shrink-0">
                      {/* Mini 7-day dot strip on wider viewports */}
                      <div
                        className="hidden sm:flex items-center gap-1 px-sm py-1 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline"
                        title="Last 7 days presence"
                      >
                        {last7Dates.map((dISO) => {
                          const day = activePeer.recentPresence.find((p) => p.dateISO === dISO);
                          let dotCls = 'bg-light-ink-muted/25 dark:bg-dark-ink-muted/30';
                          if (day?.isRestDay) {
                            dotCls = 'border border-light-calm dark:border-dark-calm bg-transparent';
                          } else if (
                            day &&
                            day.totalCount > 0 &&
                            day.settledCount >= day.totalCount
                          ) {
                            dotCls = 'bg-light-signal dark:bg-dark-signal';
                          } else if (day && (day.settledCount > 0 || day.compositeScore > 0)) {
                            dotCls = 'bg-light-signal/45 dark:bg-dark-signal/45';
                          }
                          return <span key={dISO} className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />;
                        })}
                      </div>

                      {confirmRemoveId === activePeer.linkId ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              removeLink(activePeer.linkId)
                                .then(() => {
                                  setConfirmRemoveId(null);
                                  setSelectedPeerId(null);
                                  flashNotice(`Removed ${activePeer.displayName}.`);
                                })
                                .catch((e) => flashNotice(e.message));
                            }}
                            className="px-sm py-1 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[11px]"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            aria-label="Cancel remove"
                            className="w-7 h-7 rounded-full border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-ink-secondary"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(activePeer.linkId)}
                          aria-label={`Remove ${activePeer.displayName}`}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-light-ink-muted dark:text-dark-ink-muted hover:text-light-primary dark:hover:text-dark-signal hover:bg-light-surface-well dark:hover:bg-dark-surface-well transition-colors"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Message Stream */}
                  <div className="flex-1 min-h-0 overflow-y-auto px-md sm:px-lg py-md flex flex-col gap-sm">
                    {activeThread.length === 0 ? (
                      <div className="my-auto py-xl flex flex-col items-center text-center gap-md">
                        <PeerRingAvatar peer={activePeer} size="md" isManor={isManor} />
                        <div className="flex flex-col gap-xs max-w-xs">
                          <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                            Start a quiet thread with {activePeer.displayName}
                          </span>
                          <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                            Send a gentle message or tap a tactile pulse to check in without noise.
                          </p>
                        </div>
                        {!activePeer.todayPresence?.isRestDay && (
                          <div className="flex items-center justify-center gap-xs flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleSendQuickSignal(activePeer, 'ping')}
                              className="inline-flex items-center gap-1.5 px-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-primary dark:hover:border-dark-signal transition-colors"
                            >
                              <Bell className="w-3.5 h-3.5 text-light-primary dark:text-dark-signal" />
                              <span>Quiet Pulse</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendQuickSignal(activePeer, 'celebrate')}
                              className="inline-flex items-center gap-1.5 px-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-primary dark:hover:border-dark-signal transition-colors"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-light-primary dark:text-dark-signal" />
                              <span>Celebrate</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSendQuickSignal(
                                  activePeer,
                                  'checkin',
                                  'Checking in — how is today flowing?'
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm hover:border-light-primary dark:hover:border-dark-signal transition-colors"
                            >
                              <span>“How is today flowing?”</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      activeThread.map((msg, idx) => {
                        const isMine = msg.senderId === user.id;
                        const dayKey = toDayKey(msg.createdAt);
                        const prevDayKey =
                          idx > 0 ? toDayKey(activeThread[idx - 1].createdAt) : '';
                        const showDayDivider = dayKey && dayKey !== prevDayKey;
                        const hasText = Boolean(msg.note.trim());

                        return (
                          <React.Fragment key={msg.id}>
                            {showDayDivider && (
                              <div className="flex items-center justify-center my-xs">
                                <span className="px-md py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-[10px] uppercase tracking-wider text-light-ink-muted dark:text-dark-ink-muted">
                                  {formatDayLabel(dayKey, todayISO)}
                                </span>
                              </div>
                            )}

                            <div
                              className={`flex flex-col max-w-[82%] sm:max-w-[74%] ${
                                isMine ? 'self-end items-end' : 'self-start items-start'
                              }`}
                            >
                              {!hasText ? (
                                <div
                                  className={`inline-flex items-center gap-1.5 px-md py-xs rounded-full border font-label text-label-sm ${
                                    isMine
                                      ? 'bg-light-signal/12 dark:bg-dark-signal/18 border-light-primary/30 dark:border-dark-signal/35 text-light-primary dark:text-dark-signal'
                                      : 'bg-light-surface-card dark:bg-dark-surface-card border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface'
                                  }`}
                                >
                                  {msg.kind === 'celebrate' ? (
                                    <Sparkles className="w-3.5 h-3.5 text-light-primary dark:text-dark-signal flex-shrink-0" />
                                  ) : (
                                    <Bell className="w-3.5 h-3.5 text-light-primary dark:text-dark-signal flex-shrink-0" />
                                  )}
                                  <span>
                                    {msg.kind === 'celebrate'
                                      ? isMine
                                        ? 'Celebrated momentum'
                                        : 'Celebrated your momentum'
                                      : isMine
                                      ? 'Sent a quiet pulse'
                                      : 'Sent a quiet pulse'}
                                  </span>
                                </div>
                              ) : (
                                <div
                                  className={`px-md py-sm rounded-2xl shadow-sm break-words ${
                                    isMine
                                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary rounded-br-sm'
                                      : 'bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface rounded-bl-sm'
                                  }`}
                                >
                                  {msg.kind !== 'checkin' && (
                                    <div
                                      className={`inline-flex items-center gap-1 font-label text-[10px] uppercase tracking-wider mb-0.5 ${
                                        isMine
                                          ? 'opacity-80'
                                          : 'text-light-primary dark:text-dark-signal'
                                      }`}
                                    >
                                      {msg.kind === 'celebrate' ? (
                                        <Sparkles className="w-3 h-3" />
                                      ) : (
                                        <Bell className="w-3 h-3" />
                                      )}
                                      <span>{KIND_LABELS[msg.kind]}</span>
                                    </div>
                                  )}
                                  <p className="font-body text-body-md leading-relaxed whitespace-pre-wrap">
                                    {msg.note}
                                  </p>
                                </div>
                              )}

                              <div className="flex items-center gap-1 mt-0.5 px-xs font-mono text-[10px] text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                                <span>{formatMessageTime(msg.createdAt)}</span>
                                {isMine &&
                                  (msg.readAt ? (
                                    <CheckCheck
                                      className="w-3 h-3 text-light-calm dark:text-dark-calm"
                                      aria-label="Seen"
                                    />
                                  ) : (
                                    <Check className="w-3 h-3" aria-label="Sent" />
                                  ))}
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      })
                    )}
                    <div ref={threadEndRef} />
                  </div>

                  {/* Sticky Chat Composer Bar */}
                  <div className="px-sm sm:px-lg py-sm border-t border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card flex-shrink-0">
                    {activePeer.todayPresence?.isRestDay ? (
                      <div className="flex items-center justify-center gap-xs py-xs text-light-calm dark:text-dark-calm font-body text-body-sm">
                        <Shield className="w-4 h-4 flex-shrink-0" />
                        <span>
                          {activePeer.displayName} activated a Rest Shield today — messages & pulses
                          are paused.
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-xs">
                        <div className="flex items-center justify-between gap-xs">
                          <div className="flex items-center gap-xs">
                            <button
                              type="button"
                              disabled={getCooldownRemainingSec(activePeer.userId) > 0}
                              onClick={() => handleSendQuickSignal(activePeer, 'ping')}
                              className="inline-flex items-center gap-1 px-sm py-1 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-[11px] transition-colors disabled:opacity-50"
                            >
                              <Bell className="w-3 h-3 text-light-primary dark:text-dark-signal" />
                              <span>Pulse</span>
                            </button>
                            <button
                              type="button"
                              disabled={getCooldownRemainingSec(activePeer.userId) > 0}
                              onClick={() => handleSendQuickSignal(activePeer, 'celebrate')}
                              className="inline-flex items-center gap-1 px-sm py-1 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-[11px] transition-colors disabled:opacity-50"
                            >
                              <Sparkles className="w-3 h-3 text-light-primary dark:text-dark-signal" />
                              <span>Celebrate</span>
                            </button>
                          </div>

                          {getCooldownRemainingSec(activePeer.userId) > 0 && (
                            <span className="font-mono text-[10px] text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                              Breather · {getCooldownRemainingSec(activePeer.userId)}s
                            </span>
                          )}
                        </div>

                        <form onSubmit={handleSendChatSubmit} className="flex items-center gap-xs">
                          <input
                            ref={chatInputRef}
                            type="text"
                            value={chatDraft}
                            onChange={(e) => setChatDraft(e.target.value)}
                            maxLength={140}
                            disabled={getCooldownRemainingSec(activePeer.userId) > 0}
                            placeholder={`Message ${
                              activePeer.displayName.trim().split(/\s+/)[0] || 'partner'
                            }…`}
                            className="flex-1 min-w-0 px-md py-sm rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal disabled:opacity-60"
                          />
                          {chatDraft.length > 100 && (
                            <span className="font-mono text-[10px] text-light-ink-muted tabular-nums flex-shrink-0">
                              {140 - chatDraft.length}
                            </span>
                          )}
                          <button
                            type="submit"
                            onMouseDown={(e) => e.preventDefault()}
                            disabled={
                              sendingMsg ||
                              !chatDraft.trim() ||
                              getCooldownRemainingSec(activePeer.userId) > 0
                            }
                            aria-label="Send message"
                            className="w-10 h-10 flex-shrink-0 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center disabled:opacity-45 transition-opacity"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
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
