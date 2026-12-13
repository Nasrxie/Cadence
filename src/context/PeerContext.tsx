import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  InvitePreview,
  LivePulseSignal,
  PeerLinkStatus,
  PeerMember,
  PeerNudge,
  PeerNudgeKind,
} from '../types/cadence';
import { useAuth } from './AuthContext';
import { useCadence } from './CadenceContext';
import { supabase } from '../lib/supabase';
import { generateUuid } from '../lib/syncEngine';
import { triggerPulseHaptic } from '../lib/haptics';
import { notifyIncomingPulse } from '../lib/notifications';
import { syncBackgroundPeerNames } from '../lib/backgroundPresence';
import {
  extractInviteCodeFromUrl,
  readPendingInviteCode,
  savePendingInviteCode,
} from '../lib/inviteLinks';
import {
  acceptPeerInvite,
  acknowledgeAllPeerNudges,
  acknowledgePeerNudge,
  connectPeerByInviteCode,
  DbNudgeRow,
  DbPresenceRow,
  fetchPeerCircle,
  lookupInviteCode,
  mapPresenceRow,
  removePeerConnection,
  sendPeerNudge,
} from '../lib/peersApi';

const PULSE_COOLDOWN_MS = 2 * 60 * 1000;
const MAX_PULSES_PER_WINDOW = 10;

export interface PendingInviteState {
  code: string;
  preview: InvitePreview | null;
  loading: boolean;
  error: string | null;
}

interface BroadcastPulsePayload {
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  kind: PeerNudgeKind;
  note?: string;
  sentAt: number;
}

interface PeerContextValue {
  loading: boolean;
  error: string | null;
  acceptedPeers: PeerMember[];
  incomingRequests: PeerMember[];
  outgoingRequests: PeerMember[];
  messages: PeerNudge[];
  incomingNudges: PeerNudge[];
  unreadOfflineNudges: PeerNudge[];
  unreadCount: number;
  livePulse: LivePulseSignal | null;
  pulsedPeerId: string | null;
  pendingInvite: PendingInviteState | null;
  setActiveChatPeerId: (peerId: string | null) => void;
  refreshPeers: () => Promise<void>;
  inviteByCode: (code: string) => Promise<PeerLinkStatus>;
  confirmPendingInvite: () => Promise<PeerLinkStatus | null>;
  dismissPendingInvite: () => void;
  acceptRequest: (linkId: string) => Promise<void>;
  removeLink: (linkId: string) => Promise<void>;
  nudgePeer: (recipientId: string, kind: PeerNudgeKind, note?: string) => Promise<void>;
  getCooldownRemainingSec: (recipientId: string) => number;
  acknowledgeNudge: (nudgeId: string) => Promise<void>;
  acknowledgePeerMessages: (peerId: string) => Promise<void>;
  acknowledgeAllUnread: () => Promise<void>;
  dismissLivePulse: () => void;
}

const PeerContext = createContext<PeerContextValue | null>(null);

function upsertPeerMessage(list: PeerNudge[], item: PeerNudge): PeerNudge[] {
  const idx = list.findIndex((m) => m.id === item.id);
  if (idx === -1) {
    return [item, ...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const existing = list[idx];
  const merged: PeerNudge = {
    ...existing,
    ...item,
    readAt: item.readAt || existing.readAt,
  };
  const next = list.slice();
  next[idx] = merged;
  return next;
}

export const PeerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { configured, user, profile } = useAuth();
  const { todayISO } = useCadence();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedPeers, setAcceptedPeers] = useState<PeerMember[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<PeerMember[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<PeerMember[]>([]);
  const [messages, setMessages] = useState<PeerNudge[]>([]);
  const [livePulse, setLivePulse] = useState<LivePulseSignal | null>(null);
  const [pulsedPeerId, setPulsedPeerId] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = extractInviteCodeFromUrl(window.location.href);
    if (fromUrl) {
      savePendingInviteCode(fromUrl);
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('invite');
        cleanUrl.searchParams.delete('code');
        if (/^\/invite\/[A-Za-z0-9-]+/i.test(cleanUrl.pathname)) {
          cleanUrl.pathname = '/';
        }
        window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      } catch {
        // Ignore history errors
      }
      return fromUrl;
    }
    return readPendingInviteCode();
  });
  const [pendingInvite, setPendingInvite] = useState<PendingInviteState | null>(null);
  const [cooldownTick, setCooldownTick] = useState(0);

  const broadcastChannelsRef = useRef<Map<string, RealtimeChannel>>(new Map());
  const seenPulseIdsRef = useRef<Set<string>>(new Set());
  const sentTimestampsByPeerRef = useRef<Record<string, number[]>>({});
  const livePulseTimerRef = useRef<number | null>(null);
  const activeChatPeerIdRef = useRef<string | null>(null);
  const acceptedPeersRef = useRef<PeerMember[]>([]);
  acceptedPeersRef.current = acceptedPeers;

  const setActiveChatPeerId = useCallback((peerId: string | null) => {
    activeChatPeerIdRef.current = peerId;
  }, []);

  // Listen for native deep-link invite URLs on Android Capacitor
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const capture = (rawUrl: string) => {
      const code = extractInviteCodeFromUrl(rawUrl);
      if (code) {
        savePendingInviteCode(code);
        setPendingInviteCode(code);
      }
    };

    const listener = CapacitorApp.addListener('appUrlOpen', ({ url }) => capture(url));
    CapacitorApp.getLaunchUrl()
      .then((res) => {
        if (res?.url) capture(res.url);
      })
      .catch(() => {});

    return () => {
      listener.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  // Resolve pending invite preview once signed in
  useEffect(() => {
    if (!pendingInviteCode) {
      setPendingInvite(null);
      return;
    }

    if (!configured || !user?.id) {
      setPendingInvite({
        code: pendingInviteCode,
        preview: null,
        loading: false,
        error: null,
      });
      return;
    }

    let cancelled = false;
    setPendingInvite({
      code: pendingInviteCode,
      preview: null,
      loading: true,
      error: null,
    });

    lookupInviteCode(pendingInviteCode)
      .then((preview) => {
        if (cancelled) return;
        if (!preview) {
          setPendingInvite({
            code: pendingInviteCode,
            preview: null,
            loading: false,
            error: 'No Cadence profile matches that invite link.',
          });
          return;
        }
        if (preview.id === user.id) {
          savePendingInviteCode(null);
          setPendingInviteCode(null);
          setPendingInvite(null);
          return;
        }
        setPendingInvite({
          code: pendingInviteCode,
          preview,
          loading: false,
          error: null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setPendingInvite({
          code: pendingInviteCode,
          preview: null,
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to verify invite link.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [configured, pendingInviteCode, user?.id]);

  const refreshPeers = useCallback(async () => {
    if (!configured || !user?.id) {
      setAcceptedPeers([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setMessages([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchPeerCircle(user.id, todayISO);
      setAcceptedPeers(snap.acceptedPeers);
      setIncomingRequests(snap.incomingRequests);
      setOutgoingRequests(snap.outgoingRequests);
      setMessages(snap.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load peers');
    } finally {
      setLoading(false);
    }
  }, [configured, todayISO, user?.id]);

  useEffect(() => {
    refreshPeers();
  }, [refreshPeers]);

  useEffect(() => {
    syncBackgroundPeerNames(acceptedPeers).catch(() => {});
  }, [acceptedPeers]);

  // Refresh when returning to the tab/app
  useEffect(() => {
    if (!configured || !user?.id) return;
    const onFocus = () => {
      refreshPeers().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [configured, refreshPeers, user?.id]);

  const triggerIncomingLivePulse = useCallback((signal: LivePulseSignal) => {
    if (seenPulseIdsRef.current.has(signal.id)) return;
    seenPulseIdsRef.current.add(signal.id);

    triggerPulseHaptic('receive').catch(() => {});
    notifyIncomingPulse(signal.senderName, signal.kind, signal.note).catch(() => {});
    setLivePulse(signal);
    setPulsedPeerId(signal.senderId);

    if (livePulseTimerRef.current) {
      window.clearTimeout(livePulseTimerRef.current);
    }
    livePulseTimerRef.current = window.setTimeout(() => {
      setLivePulse((cur) => (cur?.id === signal.id ? null : cur));
      setPulsedPeerId((cur) => (cur === signal.senderId ? null : cur));
    }, 4200);
  }, []);

  // Ephemeral Broadcast channels per accepted link for sub-200ms pulse delivery
  const acceptedLinkKey = useMemo(
    () =>
      acceptedPeers
        .map((p) => p.linkId)
        .sort()
        .join(','),
    [acceptedPeers]
  );

  useEffect(() => {
    if (!supabase || !configured || !user?.id || !acceptedLinkKey) {
      broadcastChannelsRef.current.clear();
      return;
    }

    const client = supabase;
    const linkIds = acceptedLinkKey.split(',').filter(Boolean);
    const activeChannels = new Map<string, RealtimeChannel>();

    for (const linkId of linkIds) {
      const ch = client
        .channel(`cadence:peer:${linkId}`, {
          config: {
            broadcast: { self: false, ack: false },
          },
        })
        .on('broadcast', { event: 'pulse' }, ({ payload }) => {
          const msg = payload as BroadcastPulsePayload | undefined;
          if (!msg || msg.recipientId !== user.id) return;
          const matchedPeer = acceptedPeersRef.current.find((p) => p.userId === msg.senderId);
          if (!matchedPeer) return;

          const isViewingSender = activeChatPeerIdRef.current === msg.senderId;
          const nowIso = new Date(msg.sentAt || Date.now()).toISOString();
          const senderName = matchedPeer.displayName || msg.senderName || 'Partner';

          setMessages((prev) =>
            upsertPeerMessage(prev, {
              id: msg.id,
              senderId: msg.senderId,
              recipientId: msg.recipientId,
              senderName,
              kind: msg.kind || 'ping',
              note: msg.note || '',
              readAt: isViewingSender ? new Date().toISOString() : null,
              createdAt: nowIso,
            })
          );

          triggerIncomingLivePulse({
            id: msg.id,
            senderId: msg.senderId,
            senderName,
            kind: msg.kind || 'ping',
            note: msg.note,
            receivedAt: Date.now(),
          });

          if (isViewingSender) {
            window.setTimeout(() => {
              acknowledgePeerNudge(msg.id).catch(() => {});
            }, 900);
          }
        })
        .subscribe();

      activeChannels.set(linkId, ch);
    }

    broadcastChannelsRef.current = activeChannels;

    return () => {
      for (const ch of activeChannels.values()) {
        client.removeChannel(ch).catch(() => {});
      }
      broadcastChannelsRef.current = new Map();
    };
  }, [acceptedLinkKey, configured, triggerIncomingLivePulse, user?.id]);

  // Postgres Changes subscription for peer_links, daily_presence (live header rings), and peer_nudges
  useEffect(() => {
    if (!supabase || !configured || !user?.id) return;
    const client = supabase;

    const channel = client
      .channel(`peer-db-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'peer_links' },
        () => {
          refreshPeers().catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_presence' },
        (payload) => {
          const row = (payload.new || payload.old) as DbPresenceRow | undefined;
          if (!row || row.user_id === user.id) return;
          if (!acceptedPeersRef.current.some((p) => p.userId === row.user_id)) return;

          const mapped = mapPresenceRow(row);
          setAcceptedPeers((prev) =>
            prev.map((peer) => {
              if (peer.userId !== row.user_id) return peer;
              const nextRecent = peer.recentPresence.filter((d) => d.dateISO !== mapped.dateISO);
              nextRecent.push(mapped);
              nextRecent.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
              return {
                ...peer,
                todayPresence: mapped.dateISO === todayISO ? mapped : peer.todayPresence,
                recentPresence: nextRecent.slice(-7),
              };
            })
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'peer_nudges',
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as DbNudgeRow | undefined;
          if (!row) return;

          const sender = acceptedPeersRef.current.find((p) => p.userId === row.sender_id);
          const senderName = sender?.displayName || 'Partner';
          const isViewingSender = activeChatPeerIdRef.current === row.sender_id;
          const alreadySeenViaBroadcast = seenPulseIdsRef.current.has(row.id);

          setMessages((prev) =>
            upsertPeerMessage(prev, {
              id: row.id,
              senderId: row.sender_id,
              recipientId: row.recipient_id,
              senderName,
              kind: row.kind,
              note: row.note || '',
              readAt: row.read_at || (isViewingSender ? new Date().toISOString() : null),
              createdAt: row.created_at,
            })
          );

          if (!alreadySeenViaBroadcast) {
            triggerIncomingLivePulse({
              id: row.id,
              senderId: row.sender_id,
              senderName,
              kind: row.kind,
              note: row.note || undefined,
              receivedAt: Date.now(),
            });
          }

          if (isViewingSender && !row.read_at) {
            acknowledgePeerNudge(row.id).catch(() => {});
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'peer_nudges',
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as DbNudgeRow | undefined;
          if (!row) return;
          setMessages((prev) =>
            prev.map((n) => (n.id === row.id ? { ...n, readAt: row.read_at } : n))
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'peer_nudges',
          filter: `sender_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as DbNudgeRow | undefined;
          if (!row) return;
          setMessages((prev) =>
            prev.map((n) => (n.id === row.id ? { ...n, readAt: row.read_at } : n))
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const row = payload.new as
            | {
                id?: string;
                display_name?: string;
                avatar_hue?: string;
                avatar_url?: string | null;
              }
            | undefined;
          if (!row?.id || row.id === user.id) return;

          const applyProfilePatch = (list: PeerMember[]) =>
            list.map((peer) =>
              peer.userId === row.id
                ? {
                    ...peer,
                    displayName: row.display_name?.trim() || peer.displayName,
                    avatarHue: row.avatar_hue || peer.avatarHue,
                    avatarUrl:
                      typeof row.avatar_url === 'string'
                        ? row.avatar_url.trim()
                        : peer.avatarUrl,
                  }
                : peer
            );

          setAcceptedPeers(applyProfilePatch);
          setIncomingRequests(applyProfilePatch);
          setOutgoingRequests(applyProfilePatch);
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel).catch(() => {});
    };
  }, [configured, refreshPeers, todayISO, triggerIncomingLivePulse, user?.id]);

  // Periodically refresh cooldown labels when active
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      const anyActive = Object.values(sentTimestampsByPeerRef.current).some((list) =>
        list.some((ts) => now - ts < PULSE_COOLDOWN_MS)
      );
      if (anyActive) setCooldownTick((t) => t + 1);
    }, 10000);
    return () => window.clearInterval(id);
  }, []);

  const inviteByCode = useCallback(
    async (code: string) => {
      const { status } = await connectPeerByInviteCode(code);
      await refreshPeers();
      return status;
    },
    [refreshPeers]
  );

  const confirmPendingInvite = useCallback(async () => {
    if (!pendingInvite?.code) return null;
    const status = await inviteByCode(pendingInvite.code);
    savePendingInviteCode(null);
    setPendingInviteCode(null);
    setPendingInvite(null);
    return status;
  }, [inviteByCode, pendingInvite?.code]);

  const dismissPendingInvite = useCallback(() => {
    savePendingInviteCode(null);
    setPendingInviteCode(null);
    setPendingInvite(null);
  }, []);

  const acceptRequest = useCallback(
    async (linkId: string) => {
      await acceptPeerInvite(linkId);
      await refreshPeers();
    },
    [refreshPeers]
  );

  const removeLink = useCallback(
    async (linkId: string) => {
      await removePeerConnection(linkId);
      await refreshPeers();
    },
    [refreshPeers]
  );

  const getCooldownRemainingSec = useCallback(
    (recipientId: string) => {
      void cooldownTick;
      const now = Date.now();
      const recent = (sentTimestampsByPeerRef.current[recipientId] || []).filter(
        (ts) => now - ts < PULSE_COOLDOWN_MS
      );
      if (recent.length < MAX_PULSES_PER_WINDOW) return 0;
      const oldest = Math.min(...recent);
      const remaining = Math.ceil((PULSE_COOLDOWN_MS - (now - oldest)) / 1000);
      return remaining > 0 ? remaining : 0;
    },
    [cooldownTick]
  );

  const nudgePeer = useCallback(
    async (recipientId: string, kind: PeerNudgeKind, note?: string) => {
      if (!user?.id) throw new Error('Sign in required');
      const peer = acceptedPeersRef.current.find((p) => p.userId === recipientId);
      if (!peer) throw new Error('Partner link not found');
      if (peer.todayPresence?.isRestDay) {
        throw new Error(`${peer.displayName} is resting today — pulses are paused.`);
      }

      const now = Date.now();
      const recent = (sentTimestampsByPeerRef.current[recipientId] || []).filter(
        (ts) => now - ts < PULSE_COOLDOWN_MS
      );
      if (recent.length >= MAX_PULSES_PER_WINDOW) {
        const oldest = Math.min(...recent);
        const mins = Math.max(1, Math.ceil((PULSE_COOLDOWN_MS - (now - oldest)) / 60000));
        throw new Error(`10 pulses sent — take a ${mins}m breather.`);
      }

      const nudgeId = generateUuid();
      const cleanNote = (note || '').trim().slice(0, 140);
      const sentAtIso = new Date(now).toISOString();
      sentTimestampsByPeerRef.current[recipientId] = [...recent, now];
      setCooldownTick((t) => t + 1);

      setMessages((prev) =>
        upsertPeerMessage(prev, {
          id: nudgeId,
          senderId: user.id,
          recipientId,
          senderName: 'You',
          kind,
          note: cleanNote,
          readAt: null,
          createdAt: sentAtIso,
        })
      );

      // 1. Immediate haptic + Ephemeral WebSocket Broadcast (~50-150ms)
      triggerPulseHaptic('send').catch(() => {});

      const channel = broadcastChannelsRef.current.get(peer.linkId);
      const payload: BroadcastPulsePayload = {
        id: nudgeId,
        senderId: user.id,
        senderName: profile?.displayName || 'Partner',
        recipientId,
        kind,
        note: cleanNote || undefined,
        sentAt: now,
      };

      if (channel) {
        channel
          .send({
            type: 'broadcast',
            event: 'pulse',
            payload,
          })
          .catch(() => {});
      }

      // 2. Async background Postgres INSERT for offline persistence
      sendPeerNudge({
        id: nudgeId,
        senderId: user.id,
        recipientId,
        kind,
        targetDate: todayISO,
        note: cleanNote,
      }).catch((err) => {
        // Roll back the failed slot & optimistic bubble if DB guard rejected it
        const cur = sentTimestampsByPeerRef.current[recipientId] || [];
        sentTimestampsByPeerRef.current[recipientId] = cur.filter((ts) => ts !== now);
        setMessages((prev) => prev.filter((m) => m.id !== nudgeId));
        setCooldownTick((t) => t + 1);
        setError(err instanceof Error ? err.message : 'Unable to save pulse');
      });
    },
    [profile?.displayName, todayISO, user?.id]
  );

  const incomingNudges = useMemo(
    () => (user?.id ? messages.filter((n) => n.recipientId === user.id) : []),
    [messages, user?.id]
  );

  const acknowledgeNudge = useCallback(async (nudgeId: string) => {
    const nowIso = new Date().toISOString();
    setMessages((prev) =>
      prev.map((n) => (n.id === nudgeId ? { ...n, readAt: n.readAt || nowIso } : n))
    );
    await acknowledgePeerNudge(nudgeId);
  }, []);

  const acknowledgePeerMessages = useCallback(
    async (peerId: string) => {
      if (!user?.id) return;
      const ids = messages
        .filter((m) => m.senderId === peerId && m.recipientId === user.id && !m.readAt)
        .map((m) => m.id);
      if (ids.length === 0) return;
      const nowIso = new Date().toISOString();
      setMessages((prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, readAt: n.readAt || nowIso } : n))
      );
      await acknowledgeAllPeerNudges(ids);
    },
    [messages, user?.id]
  );

  const unreadOfflineNudges = useMemo(
    () => incomingNudges.filter((n) => !n.readAt),
    [incomingNudges]
  );

  const acknowledgeAllUnread = useCallback(async () => {
    const ids = incomingNudges.filter((n) => !n.readAt).map((n) => n.id);
    if (ids.length === 0) return;
    const nowIso = new Date().toISOString();
    setMessages((prev) =>
      prev.map((n) => (ids.includes(n.id) ? { ...n, readAt: n.readAt || nowIso } : n))
    );
    await acknowledgeAllPeerNudges(ids);
  }, [incomingNudges]);

  const dismissLivePulse = useCallback(() => {
    setLivePulse(null);
    setPulsedPeerId(null);
  }, []);

  const unreadCount = incomingRequests.length + unreadOfflineNudges.length;

  const value = useMemo<PeerContextValue>(
    () => ({
      loading,
      error,
      acceptedPeers,
      incomingRequests,
      outgoingRequests,
      messages,
      incomingNudges,
      unreadOfflineNudges,
      unreadCount,
      livePulse,
      pulsedPeerId,
      pendingInvite,
      setActiveChatPeerId,
      refreshPeers,
      inviteByCode,
      confirmPendingInvite,
      dismissPendingInvite,
      acceptRequest,
      removeLink,
      nudgePeer,
      getCooldownRemainingSec,
      acknowledgeNudge,
      acknowledgePeerMessages,
      acknowledgeAllUnread,
      dismissLivePulse,
    }),
    [
      acceptRequest,
      acceptedPeers,
      acknowledgeAllUnread,
      acknowledgeNudge,
      acknowledgePeerMessages,
      confirmPendingInvite,
      dismissLivePulse,
      dismissPendingInvite,
      error,
      getCooldownRemainingSec,
      incomingNudges,
      incomingRequests,
      inviteByCode,
      livePulse,
      loading,
      messages,
      nudgePeer,
      outgoingRequests,
      pendingInvite,
      pulsedPeerId,
      refreshPeers,
      removeLink,
      setActiveChatPeerId,
      unreadCount,
      unreadOfflineNudges,
    ]
  );

  return <PeerContext.Provider value={value}>{children}</PeerContext.Provider>;
};

export function usePeers(): PeerContextValue {
  const ctx = useContext(PeerContext);
  if (!ctx) throw new Error('usePeers must be used within PeerProvider');
  return ctx;
}
