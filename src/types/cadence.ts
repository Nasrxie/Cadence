export type Archetype = 'ritual' | 'quantified' | 'timed' | 'restraint';

export type CircadianWindow = 'Morning' | 'Midday' | 'Evening' | 'Anytime';

export type PhaseFilter = 'All' | CircadianWindow;

export type FrictionLevel = 'Flow' | 'Steady' | 'Heavy';

export type SlipTrigger = 'Stress' | 'Social' | 'Fatigue' | 'Autopilot';

export type ThemeMode = 'alabaster' | 'linen' | 'parchment' | 'obsidian' | 'slate' | 'manor';

export type AppView = 'today' | 'dynamics' | 'rituals' | 'journal' | 'peers';

export type PeerLinkStatus = 'pending' | 'accepted';

export type PeerNudgeKind = 'ping' | 'celebrate' | 'checkin';

export interface PeerPresenceDay {
  dateISO: string;
  compositeScore: number;
  compositeDelta: number;
  isRestDay: boolean;
  settledCount: number;
  totalCount: number;
  updatedAt: string;
}

export interface PeerMember {
  linkId: string;
  userId: string;
  displayName: string;
  inviteCode: string;
  avatarHue: string;
  avatarUrl?: string;
  status: PeerLinkStatus;
  direction: 'incoming' | 'outgoing';
  createdAt: string;
  todayPresence: PeerPresenceDay | null;
  recentPresence: PeerPresenceDay[];
}

export interface PeerNudge {
  id: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  kind: PeerNudgeKind;
  note: string;
  readAt: string | null;
  createdAt: string;
}

export interface LivePulseSignal {
  id: string;
  senderId: string;
  senderName: string;
  kind: PeerNudgeKind;
  note?: string;
  receivedAt: number;
}

export interface InvitePreview {
  id: string;
  displayName: string;
  inviteCode: string;
  avatarHue: string;
  avatarUrl?: string;
}

export interface PartnerPublicHabit {
  id: string;
  name: string;
  cue: string;
  archetype: Archetype;
  window: CircadianWindow;
  target: number;
  unit: string;
  value: number;
  completed: boolean;
  rest: boolean;
  intact?: boolean | null;
  slipped: boolean;
  friction?: FrictionLevel | null;
  note: string;
  updatedAt: string;
}

export interface PartnerPublicNote {
  id: string;
  date: string;
  title: string;
  mood: JournalMood;
  body: string;
  updatedAt: string;
}

export interface PartnerPublicFeed {
  habits: PartnerPublicHabit[];
  notes: PartnerPublicNote[];
}

export type JournalMood = 'Grounded' | 'Clear' | 'Quiet' | 'Restless' | 'Tired';

export interface JournalEntry {
  id?: string;
  date: string;
  title?: string;
  mood: JournalMood;
  energy?: 1 | 2 | 3 | 4 | 5;
  prompt?: string;
  body: string;
  carryForward?: string;
  isPublic?: boolean;
  updatedAt: string;
}

export type TimeframeOption = '14D' | '30D' | '90D' | 'All';

export interface Habit {
  id: string;
  name: string;
  cue: string;
  archetype: Archetype;
  window: CircadianWindow;
  target: number;
  step?: number;
  unit: string;
  baseMomentum: number;
  bestVelocity: number;
  gracePerWeek: number;
  archived?: boolean;
  isPublic?: boolean;
  reminderTime?: string;
  createdAt?: string;
}

export interface DayLog {
  value: number;
  completed: boolean;
  rest: boolean;
  intact?: boolean;
  slipped?: boolean;
  trigger?: SlipTrigger | null;
  friction?: FrictionLevel | null;
  note: string;
  notePublic?: boolean;
}

export type LogsByDate = Record<string, Record<string, DayLog>>;

export interface CadenceState {
  theme: ThemeMode;
  manorVocab?: boolean;
  selectedDate: string;
  phaseFilter: PhaseFilter;
  hideSettled: boolean;
  expandedHabitId: string | null;
  wireframeMode: boolean;
  habits: Habit[];
  logs: LogsByDate;
  journal: Record<string, JournalEntry>;
}

export interface ActiveTimerState {
  habitId: string | null;
  remainingSec: number;
  totalSec: number;
  running: boolean;
  completedToday?: boolean;
}

export interface CompositeMomentum {
  score: number;
  delta: number;
}

export interface DayIntensity {
  ratio: number;
  completed: number;
  total: number;
  allRest: boolean;
  overflow: boolean;
}

export interface VelocityPoint {
  date: string;
  momentum: number;
  completed: number;
  total: number;
  ratio: number;
  allRest: boolean;
  overflow: boolean;
  avgFriction: FrictionLevel;
}

export interface BehavioralInsights {
  anchor: {
    anchorName: string;
    partnerName: string;
    liftMinutesOrPct: string;
    hasData: boolean;
  };
  recovery: {
    pauseDays: number;
    reboundDays: number;
    hasPause: boolean;
  };
  restraintPattern: {
    topTrigger: SlipTrigger | null;
    count: number;
  };
}
