import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { PeerMember, PeerNudge, PeerNudgeKind } from '../types/cadence';
import { useAuth } from './AuthContext';
import { useCadence } from './CadenceContext';
import { supabase } from '../lib/supabase';
import {
  acceptPeerInvite,
  acknowledgePeerNudge,
  connectPeerByInviteCode,
  fetchPeerCircle,
  removePeerConnection,
  sendPeerNudge,
} from '../lib/peersApi';

interface PeerContextValue {
  loading: boolean;
  error: string | null;
  acceptedPeers: PeerMember[];
  incomingRequests: PeerMember[];
  outgoingRequests: PeerMember[];
  incomingNudges: PeerNudge[];
  unreadCount: number;
  refreshPeers: () => Promise<void>;
  inviteByCode: (code: string) => Promise<'pending' | 'accepted'>;
  acceptRequest: (linkId: string) => Promise<void>;
  removeLink: (linkId: string) => Promise<void>;
  nudgePeer: (recipientId: string, kind: PeerNudgeKind, note?: string) => Promise<void>;
  acknowledgeNudge: (nudgeId: string) => Promise<void>;
}

const PeerContext = createContext<PeerContextValue | null>(null);

export const PeerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { configured, user } = useAuth();
  const { todayISO } = useCadence();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedPeers, setAcceptedPeers] = useState<PeerMember[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<PeerMember[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<PeerMember[]>([]);
  const [incomingNudges, setIncomingNudges] = useState<PeerNudge[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshPeers = useCallback(async () => {
    if (!configured || !user?.id) {
      setAcceptedPeers([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setIncomingNudges([]);
      setUnreadCount(0);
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
      setIncomingNudges(snap.incomingNudges);
      setUnreadCount(snap.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load peers');
    } finally {
      setLoading(false);
    }
  }, [configured, todayISO, user?.id]);

  useEffect(() => {
    refreshPeers();
  }, [refreshPeers]);

  // Refresh when returning to the tab/app
  useEffect(() => {
    if (!configured || !user?.id) return;
    const onFocus = () => {
      refreshPeers().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [configured, refreshPeers, user?.id]);

  // Live subscription when Realtime is active
  useEffect(() => {
    if (!supabase || !configured || !user?.id) return;
    const client = supabase;
    const channel = client
      .channel(`peer-circle-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'peer_links' },
        () => {
          refreshPeers().catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'peer_nudges' },
        () => {
          refreshPeers().catch(() => {});
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel).catch(() => {});
    };
  }, [configured, refreshPeers, user?.id]);

  const inviteByCode = useCallback(
    async (code: string) => {
      const { status } = await connectPeerByInviteCode(code);
      await refreshPeers();
      return status;
    },
    [refreshPeers]
  );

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

  const nudgePeer = useCallback(
    async (recipientId: string, kind: PeerNudgeKind, note?: string) => {
      if (!user?.id) throw new Error('Sign in required');
      await sendPeerNudge(user.id, recipientId, kind, note);
    },
    [user?.id]
  );

  const acknowledgeNudge = useCallback(
    async (nudgeId: string) => {
      await acknowledgePeerNudge(nudgeId);
      setIncomingNudges((prev) =>
        prev.map((n) => (n.id === nudgeId ? { ...n, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    },
    []
  );

  const value = useMemo<PeerContextValue>(
    () => ({
      loading,
      error,
      acceptedPeers,
      incomingRequests,
      outgoingRequests,
      incomingNudges,
      unreadCount,
      refreshPeers,
      inviteByCode,
      acceptRequest,
      removeLink,
      nudgePeer,
      acknowledgeNudge,
    }),
    [
      acceptedPeers,
      acceptRequest,
      acknowledgeNudge,
      error,
      incomingNudges,
      incomingRequests,
      inviteByCode,
      loading,
      nudgePeer,
      outgoingRequests,
      refreshPeers,
      removeLink,
      unreadCount,
    ]
  );

  return <PeerContext.Provider value={value}>{children}</PeerContext.Provider>;
};

export function usePeers(): PeerContextValue {
  const ctx = useContext(PeerContext);
  if (!ctx) throw new Error('usePeers must be used within PeerProvider');
  return ctx;
}
