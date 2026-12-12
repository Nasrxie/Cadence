import {
  InvitePreview,
  PartnerPublicFeed,
  PeerLinkStatus,
  PeerMember,
  PeerNudge,
  PeerNudgeKind,
  PeerPresenceDay,
} from '../types/cadence';
import { addDays } from '../engine/dateUtils';
import { supabase } from './supabase';

interface DbPeerLinkRow {
  id: string;
  requester_id: string;
  recipient_id: string;
  status: PeerLinkStatus;
  created_at: string;
}

interface DbProfileRow {
  id: string;
  display_name: string;
  invite_code: string;
  avatar_hue: string;
  avatar_url?: string | null;
}

export interface DbPresenceRow {
  user_id: string;
  date_iso: string;
  composite_score: number;
  composite_delta: number;
  is_rest_day: boolean;
  settled_count?: number | null;
  total_count?: number | null;
  updated_at: string;
}

export interface DbNudgeRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  kind: PeerNudgeKind;
  note: string;
  read_at: string | null;
  created_at: string;
}

export interface PeerCircleSnapshot {
  acceptedPeers: PeerMember[];
  incomingRequests: PeerMember[];
  outgoingRequests: PeerMember[];
  messages: PeerNudge[];
  incomingNudges: PeerNudge[];
  unreadCount: number;
}

export function mapPresenceRow(row: DbPresenceRow): PeerPresenceDay {
  return {
    dateISO: row.date_iso,
    compositeScore: Number(row.composite_score ?? 0),
    compositeDelta: Number(row.composite_delta ?? 0),
    isRestDay: Boolean(row.is_rest_day),
    settledCount: Number(row.settled_count ?? 0),
    totalCount: Number(row.total_count ?? 0),
    updatedAt: row.updated_at,
  };
}

export async function fetchPeerCircle(
  userId: string,
  todayISO: string
): Promise<PeerCircleSnapshot> {
  if (!supabase) {
    return {
      acceptedPeers: [],
      incomingRequests: [],
      outgoingRequests: [],
      messages: [],
      incomingNudges: [],
      unreadCount: 0,
    };
  }

  const { data: linksData, error: linksErr } = await supabase
    .from('peer_links')
    .select('id, requester_id, recipient_id, status, created_at')
    .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false });

  if (linksErr) throw linksErr;

  const links = (linksData || []) as DbPeerLinkRow[];
  const peerIds = Array.from(
    new Set(links.map((l) => (l.requester_id === userId ? l.recipient_id : l.requester_id)))
  );

  const acceptedPeerIds = links
    .filter((l) => l.status === 'accepted')
    .map((l) => (l.requester_id === userId ? l.recipient_id : l.requester_id));

  const windowStart = addDays(todayISO, -6);

  const [profilesRes, presenceRes, nudgesRes] = await Promise.all([
    peerIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, display_name, invite_code, avatar_hue, avatar_url')
          .in('id', peerIds)
      : Promise.resolve({ data: [], error: null }),
    acceptedPeerIds.length > 0
      ? supabase
          .from('daily_presence')
          .select(
            'user_id, date_iso, composite_score, composite_delta, is_rest_day, settled_count, total_count, updated_at'
          )
          .in('user_id', acceptedPeerIds)
          .gte('date_iso', windowStart)
          .order('date_iso', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('peer_nudges')
      .select('id, sender_id, recipient_id, kind, note, read_at, created_at')
      .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(150),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (presenceRes.error) throw presenceRes.error;
  if (nudgesRes.error) throw nudgesRes.error;

  const profileMap = new Map<string, DbProfileRow>();
  for (const row of (profilesRes.data || []) as DbProfileRow[]) {
    profileMap.set(row.id, row);
  }

  const presenceByUser = new Map<string, PeerPresenceDay[]>();
  for (const row of (presenceRes.data || []) as DbPresenceRow[]) {
    const list = presenceByUser.get(row.user_id) || [];
    list.push(mapPresenceRow(row));
    presenceByUser.set(row.user_id, list);
  }

  const acceptedPeers: PeerMember[] = [];
  const incomingRequests: PeerMember[] = [];
  const outgoingRequests: PeerMember[] = [];

  for (const link of links) {
    const isIncoming = link.recipient_id === userId;
    const peerId = isIncoming ? link.requester_id : link.recipient_id;
    const prof = profileMap.get(peerId);
    const recent = presenceByUser.get(peerId) || [];
    const todayPresence = recent.find((d) => d.dateISO === todayISO) || null;

    const member: PeerMember = {
      linkId: link.id,
      userId: peerId,
      displayName: prof?.display_name?.trim() || 'Cadence Member',
      inviteCode: prof?.invite_code || '',
      avatarHue: prof?.avatar_hue || 'terracotta',
      avatarUrl: prof?.avatar_url?.trim() || '',
      status: link.status,
      direction: isIncoming ? 'incoming' : 'outgoing',
      createdAt: link.created_at,
      todayPresence,
      recentPresence: recent,
    };

    if (link.status === 'accepted') {
      acceptedPeers.push(member);
    } else if (isIncoming) {
      incomingRequests.push(member);
    } else {
      outgoingRequests.push(member);
    }
  }

  const messages: PeerNudge[] = ((nudgesRes.data || []) as DbNudgeRow[]).map((n) => ({
    id: n.id,
    senderId: n.sender_id,
    recipientId: n.recipient_id,
    senderName:
      n.sender_id === userId
        ? 'You'
        : profileMap.get(n.sender_id)?.display_name?.trim() || 'Partner',
    kind: n.kind,
    note: n.note || '',
    readAt: n.read_at,
    createdAt: n.created_at,
  }));

  const incomingNudges = messages.filter((n) => n.recipientId === userId);
  const unreadNudges = incomingNudges.filter((n) => !n.readAt).length;
  const unreadCount = incomingRequests.length + unreadNudges;

  return {
    acceptedPeers,
    incomingRequests,
    outgoingRequests,
    messages,
    incomingNudges,
    unreadCount,
  };
}

export async function lookupInviteCode(code: string): Promise<InvitePreview | null> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.rpc('lookup_invite_code', {
    code: code.trim(),
  });
  if (error) throw new Error(error.message || 'Unable to verify invite code');
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  const typed = row as DbProfileRow;
  return {
    id: typed.id,
    displayName: typed.display_name?.trim() || 'Cadence Member',
    inviteCode: typed.invite_code,
    avatarHue: typed.avatar_hue || 'terracotta',
    avatarUrl: typed.avatar_url?.trim() || '',
  };
}

export async function connectPeerByInviteCode(
  inviteCode: string
): Promise<{ status: PeerLinkStatus }> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.rpc('connect_peer_by_code', {
    invite_code_input: inviteCode.trim(),
  });
  if (error) throw new Error(error.message || 'Unable to connect with invite code');
  const row = data as DbPeerLinkRow | null;
  return { status: row?.status || 'pending' };
}

export async function acceptPeerInvite(linkId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase
    .from('peer_links')
    .update({ status: 'accepted' })
    .eq('id', linkId);
  if (error) throw new Error(error.message);
}

export async function removePeerConnection(linkId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.from('peer_links').delete().eq('id', linkId);
  if (error) throw new Error(error.message);
}

export async function sendPeerNudge(params: {
  id: string;
  senderId: string;
  recipientId: string;
  kind: PeerNudgeKind;
  targetDate: string;
  note?: string;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured');
  const cleanNote = (params.note || '').trim().slice(0, 140);
  const { error } = await supabase.from('peer_nudges').insert({
    id: params.id,
    sender_id: params.senderId,
    recipient_id: params.recipientId,
    kind: params.kind,
    target_date: params.targetDate,
    note: cleanNote,
  });
  if (error) throw new Error(error.message);
}

export async function acknowledgePeerNudge(nudgeId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase
    .from('peer_nudges')
    .update({ read_at: new Date().toISOString() })
    .eq('id', nudgeId);
  if (error) throw new Error(error.message);
}

export async function acknowledgeAllPeerNudges(nudgeIds: string[]): Promise<void> {
  if (!supabase || nudgeIds.length === 0) return;
  const { error } = await supabase
    .from('peer_nudges')
    .update({ read_at: new Date().toISOString() })
    .in('id', nudgeIds);
  if (error) throw new Error(error.message);
}

export async function fetchPartnerPublicFeed(
  partnerId: string,
  targetDate: string
): Promise<PartnerPublicFeed> {
  if (!supabase) return { habits: [], notes: [] };
  const { data, error } = await supabase.rpc('get_partner_public_feed', {
    partner_id: partnerId,
    target_date: targetDate,
  });
  if (error) throw new Error(error.message || 'Unable to load partner profile');
  const parsed = (data || {}) as Partial<PartnerPublicFeed>;
  return {
    habits: Array.isArray(parsed.habits) ? parsed.habits : [],
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
  };
}
