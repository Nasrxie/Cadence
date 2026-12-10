import {
  CadenceState,
  CircadianWindow,
  DayLog,
  Habit,
  JournalEntry,
  LogsByDate,
  PhaseFilter,
  ThemeMode,
} from '../types/cadence';
import { computeCompositeMomentum, getDayIntensity } from '../engine/momentum';
import { normalizeTheme } from '../engine/themes';
import { STARTER_HABITS } from '../engine/seedData';
import { supabase } from './supabase';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_ID_MAP_KEY = 'cadence_uuid_id_map_v1';
const PENDING_SYNC_KEY = 'cadence_pending_sync_v1';

export interface PendingDeletions {
  habitIds: string[];
  journalIds: string[];
  dirtyAll?: boolean;
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function isUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_REGEX.test(value));
}

function readLegacyIdMap(): Record<string, string> {
  try {
    const raw = window.localStorage?.getItem(LEGACY_ID_MAP_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLegacyIdMap(map: Record<string, string>): void {
  try {
    window.localStorage?.setItem(LEGACY_ID_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage error
  }
}

export function readPendingSync(): PendingDeletions {
  try {
    const raw = window.localStorage?.getItem(PENDING_SYNC_KEY);
    if (!raw) return { habitIds: [], journalIds: [] };
    const parsed = JSON.parse(raw) as PendingDeletions;
    return {
      habitIds: Array.isArray(parsed.habitIds) ? parsed.habitIds : [],
      journalIds: Array.isArray(parsed.journalIds) ? parsed.journalIds : [],
      dirtyAll: Boolean(parsed.dirtyAll),
    };
  } catch {
    return { habitIds: [], journalIds: [] };
  }
}

export function writePendingSync(pending: PendingDeletions): void {
  try {
    window.localStorage?.setItem(PENDING_SYNC_KEY, JSON.stringify(pending));
  } catch {
    // Ignore storage error
  }
}

/**
 * Ensures every habit ID (and its corresponding keys in logs / expandedHabitId)
 * is a valid UUID so Postgres `uuid` columns accept it without collisions.
 */
export function migrateStateIdsToUuid(state: CadenceState): {
  state: CadenceState;
  migrated: boolean;
} {
  const idMap = readLegacyIdMap();
  let migrated = false;
  const localRemap: Record<string, string> = {};

  const habits = state.habits.map((h) => {
    if (isUuid(h.id)) {
      localRemap[h.id] = h.id;
      return h;
    }
    migrated = true;
    const mapped = isUuid(idMap[h.id]) ? idMap[h.id] : generateUuid();
    idMap[h.id] = mapped;
    localRemap[h.id] = mapped;
    return { ...h, id: mapped };
  });

  const logs: LogsByDate = {};
  for (const [dateISO, dayMap] of Object.entries(state.logs)) {
    const nextDay: Record<string, DayLog> = {};
    for (const [habitId, log] of Object.entries(dayMap)) {
      const targetId = localRemap[habitId] || (isUuid(habitId) ? habitId : idMap[habitId]);
      if (targetId) {
        if (targetId !== habitId) migrated = true;
        nextDay[targetId] = log;
      }
    }
    if (Object.keys(nextDay).length > 0) {
      logs[dateISO] = nextDay;
    }
  }

  if (migrated) {
    writeLegacyIdMap(idMap);
  }

  const expandedHabitId =
    state.expandedHabitId && localRemap[state.expandedHabitId]
      ? localRemap[state.expandedHabitId]
      : state.expandedHabitId;

  if (!migrated) {
    return { state, migrated: false };
  }

  return {
    migrated: true,
    state: {
      ...state,
      expandedHabitId,
      habits,
      logs,
    },
  };
}

/**
 * Checks whether local state still matches the untouched starter seed pack
 * (so we don't mistakenly treat demo data as custom user habits on sign-in).
 */
export function isUntouchedSeedState(state: CadenceState): boolean {
  if (state.habits.length === 0) return true;
  const starterIds = new Set(STARTER_HABITS.map((h) => h.id));
  const starterNames = new Set(STARTER_HABITS.map((h) => h.name));
  const allMatchStarter =
    state.habits.length === STARTER_HABITS.length &&
    state.habits.every((h) => starterIds.has(h.id) || starterNames.has(h.name));
  const journalKeys = Object.keys(state.journal || {});
  const hasCustomJournal = journalKeys.some((k) => !k.startsWith('seed-'));
  return allMatchStarter && !hasCustomJournal;
}

interface DbHabitRow {
  id: string;
  user_id: string;
  name: string;
  cue: string;
  archetype: Habit['archetype'];
  circadian_window: CircadianWindow;
  target: number;
  step: number | null;
  unit: string;
  base_momentum: number;
  best_velocity: number;
  grace_per_week: number;
  archived: boolean;
  is_public: boolean;
  reminder_time: string | null;
  created_date: string | null;
}

interface DbHabitLogRow {
  user_id: string;
  habit_id: string;
  date_iso: string;
  value: number;
  completed: boolean;
  rest: boolean;
  intact: boolean | null;
  slipped: boolean;
  trigger: DayLog['trigger'];
  friction: DayLog['friction'];
  note: string;
  note_public: boolean;
}

interface DbJournalRow {
  user_id: string;
  id: string;
  date_iso: string;
  title: string;
  mood: JournalEntry['mood'];
  energy: number | null;
  prompt: string | null;
  body: string;
  carry_forward: string | null;
  is_public: boolean;
  updated_at: string;
}

interface DbSettingsRow {
  user_id: string;
  theme: ThemeMode;
  manor_vocab: boolean;
  phase_filter: PhaseFilter;
  hide_settled: boolean;
}

export interface CloudSnapshot {
  habits: Habit[];
  logs: LogsByDate;
  journal: Record<string, JournalEntry>;
  settings: {
    theme: ThemeMode;
    manorVocab: boolean;
    phaseFilter: PhaseFilter;
    hideSettled: boolean;
  } | null;
  hasData: boolean;
}

export async function fetchCloudSnapshot(userId: string): Promise<CloudSnapshot> {
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }

  const [habitsRes, logsRes, journalRes, settingsRes] = await Promise.all([
    supabase
      .from('habits')
      .select(
        'id, user_id, name, cue, archetype, circadian_window, target, step, unit, base_momentum, best_velocity, grace_per_week, archived, is_public, reminder_time, created_date'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: true }),
    supabase
      .from('habit_logs')
      .select(
        'user_id, habit_id, date_iso, value, completed, rest, intact, slipped, trigger, friction, note, note_public'
      )
      .eq('user_id', userId),
    supabase
      .from('journal_entries')
      .select(
        'user_id, id, date_iso, title, mood, energy, prompt, body, carry_forward, is_public, updated_at'
      )
      .eq('user_id', userId),
    supabase
      .from('user_settings')
      .select('user_id, theme, manor_vocab, phase_filter, hide_settled')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  if (habitsRes.error) throw habitsRes.error;
  if (logsRes.error) throw logsRes.error;
  if (journalRes.error) throw journalRes.error;
  if (settingsRes.error) throw settingsRes.error;

  const habits: Habit[] = ((habitsRes.data || []) as DbHabitRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    cue: row.cue,
    archetype: row.archetype,
    window: row.circadian_window,
    target: Number(row.target),
    step: row.step ?? undefined,
    unit: row.unit,
    baseMomentum: Number(row.base_momentum),
    bestVelocity: Number(row.best_velocity),
    gracePerWeek: row.grace_per_week,
    archived: row.archived,
    isPublic: Boolean(row.is_public),
    reminderTime: row.reminder_time ?? undefined,
    createdAt: row.created_date ?? undefined,
  }));

  const logs: LogsByDate = {};
  for (const row of (logsRes.data || []) as DbHabitLogRow[]) {
    if (!logs[row.date_iso]) logs[row.date_iso] = {};
    logs[row.date_iso][row.habit_id] = {
      value: Number(row.value),
      completed: row.completed,
      rest: row.rest,
      intact: row.intact ?? undefined,
      slipped: row.slipped,
      trigger: row.trigger ?? null,
      friction: row.friction ?? null,
      note: row.note ?? '',
      notePublic: Boolean(row.note_public),
    };
  }

  const journal: Record<string, JournalEntry> = {};
  for (const row of (journalRes.data || []) as DbJournalRow[]) {
    journal[row.id] = {
      id: row.id,
      date: row.date_iso,
      title: row.title,
      mood: row.mood,
      energy: (row.energy as JournalEntry['energy']) ?? undefined,
      prompt: row.prompt ?? undefined,
      body: row.body,
      carryForward: row.carry_forward ?? undefined,
      isPublic: Boolean(row.is_public),
      updatedAt: row.updated_at,
    };
  }

  const sRow = settingsRes.data as DbSettingsRow | null;
  const settings = sRow
    ? {
        theme: normalizeTheme(sRow.theme),
        manorVocab: sRow.manor_vocab,
        phaseFilter: sRow.phase_filter,
        hideSettled: sRow.hide_settled,
      }
    : null;

  const hasData = habits.length > 0 || Object.keys(journal).length > 0;
  return { habits, logs, journal, settings, hasData };
}

function toDbHabit(userId: string, h: Habit): DbHabitRow {
  return {
    id: h.id,
    user_id: userId,
    name: h.name,
    cue: h.cue,
    archetype: h.archetype,
    circadian_window: h.window,
    target: h.target,
    step: h.step ?? null,
    unit: h.unit ?? '',
    base_momentum: h.baseMomentum,
    best_velocity: h.bestVelocity,
    grace_per_week: h.gracePerWeek,
    archived: Boolean(h.archived),
    is_public: Boolean(h.isPublic),
    reminder_time: h.reminderTime || null,
    created_date: h.createdAt && /^\d{4}-\d{2}-\d{2}$/.test(h.createdAt) ? h.createdAt : null,
  };
}

function toDbLog(userId: string, dateISO: string, habitId: string, log: DayLog): DbHabitLogRow {
  return {
    user_id: userId,
    habit_id: habitId,
    date_iso: dateISO,
    value: log.value,
    completed: log.completed,
    rest: log.rest,
    intact: log.intact ?? null,
    slipped: Boolean(log.slipped),
    trigger: log.trigger ?? null,
    friction: log.friction ?? null,
    note: log.note ?? '',
    note_public: Boolean(log.notePublic),
  };
}

function toDbJournal(userId: string, entryKey: string, entry: JournalEntry): DbJournalRow {
  return {
    user_id: userId,
    id: entryKey,
    date_iso: entry.date,
    title: entry.title ?? '',
    mood: entry.mood,
    energy: entry.energy ?? null,
    prompt: entry.prompt ?? null,
    body: entry.body ?? '',
    carry_forward: entry.carryForward ?? null,
    is_public: Boolean(entry.isPublic),
    updated_at: entry.updatedAt || new Date().toISOString(),
  };
}

async function upsertInChunks(
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  chunkSize = 200
): Promise<void> {
  if (!supabase || rows.length === 0) return;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (error) throw error;
  }
}

export async function syncDailyPresence(
  userId: string,
  state: CadenceState,
  dateISO: string,
  todayISO: string
): Promise<void> {
  if (!supabase) return;
  const active = state.habits.filter((h) => !h.archived);
  const composite = computeCompositeMomentum(active, state.logs, dateISO, todayISO);
  const intensity = getDayIntensity(active, state.logs, dateISO, todayISO);

  const { error } = await supabase.from('daily_presence').upsert(
    {
      user_id: userId,
      date_iso: dateISO,
      composite_score: composite.score,
      composite_delta: composite.delta,
      is_rest_day: active.length > 0 && intensity.allRest,
      settled_count: intensity.completed,
      total_count: intensity.total,
    },
    { onConflict: 'user_id,date_iso' }
  );
  if (error) throw error;
}

export async function pushFullStateToCloud(
  userId: string,
  rawState: CadenceState,
  todayISO: string
): Promise<CadenceState> {
  if (!supabase) return rawState;
  const { state } = migrateStateIdsToUuid(rawState);

  const habitRows = state.habits.map((h) => toDbHabit(userId, h));
  const validHabitIds = new Set(state.habits.map((h) => h.id));

  const logRows: DbHabitLogRow[] = [];
  for (const [dateISO, dayMap] of Object.entries(state.logs)) {
    for (const [habitId, log] of Object.entries(dayMap)) {
      if (validHabitIds.has(habitId)) {
        logRows.push(toDbLog(userId, dateISO, habitId, log));
      }
    }
  }

  const journalRows = Object.entries(state.journal).map(([k, entry]) =>
    toDbJournal(userId, k, entry)
  );

  await upsertInChunks('habits', habitRows as unknown as Record<string, unknown>[], 'id');
  await upsertInChunks(
    'habit_logs',
    logRows as unknown as Record<string, unknown>[],
    'user_id,habit_id,date_iso'
  );
  await upsertInChunks(
    'journal_entries',
    journalRows as unknown as Record<string, unknown>[],
    'user_id,id'
  );

  const { error: settingsErr } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      theme: normalizeTheme(state.theme),
      manor_vocab: state.manorVocab !== false,
      phase_filter: state.phaseFilter,
      hide_settled: state.hideSettled,
    },
    { onConflict: 'user_id' }
  );
  if (settingsErr) throw settingsErr;

  await syncDailyPresence(userId, state, todayISO, todayISO);
  writePendingSync({ habitIds: [], journalIds: [], dirtyAll: false });
  return state;
}

export async function syncStateDiffToCloud(
  userId: string,
  prevState: CadenceState,
  nextState: CadenceState,
  todayISO: string
): Promise<void> {
  if (!supabase) return;

  const prevHabitsById = new Map(prevState.habits.map((h) => [h.id, h]));
  const nextHabitsById = new Map(nextState.habits.map((h) => [h.id, h]));

  const changedHabits = nextState.habits.filter((h) => {
    if (!isUuid(h.id)) return false;
    const prev = prevHabitsById.get(h.id);
    return !prev || JSON.stringify(prev) !== JSON.stringify(h);
  });

  const deletedHabitIds = prevState.habits
    .filter((h) => isUuid(h.id) && !nextHabitsById.has(h.id))
    .map((h) => h.id);

  const changedLogs: DbHabitLogRow[] = [];
  const affectedDates = new Set<string>();

  for (const [dateISO, dayMap] of Object.entries(nextState.logs)) {
    const prevDay = prevState.logs[dateISO] || {};
    for (const [habitId, log] of Object.entries(dayMap)) {
      if (!nextHabitsById.has(habitId) || !isUuid(habitId)) continue;
      if (!prevDay[habitId] || JSON.stringify(prevDay[habitId]) !== JSON.stringify(log)) {
        changedLogs.push(toDbLog(userId, dateISO, habitId, log));
        affectedDates.add(dateISO);
      }
    }
  }

  const changedJournals: DbJournalRow[] = [];
  for (const [key, entry] of Object.entries(nextState.journal)) {
    const prevEntry = prevState.journal[key];
    if (!prevEntry || JSON.stringify(prevEntry) !== JSON.stringify(entry)) {
      changedJournals.push(toDbJournal(userId, key, entry));
    }
  }

  const deletedJournalIds = Object.keys(prevState.journal).filter(
    (k) => !(k in nextState.journal)
  );

  const settingsChanged =
    prevState.theme !== nextState.theme ||
    prevState.manorVocab !== nextState.manorVocab ||
    prevState.phaseFilter !== nextState.phaseFilter ||
    prevState.hideSettled !== nextState.hideSettled;

  const pending = readPendingSync();

  try {
    if (pending.dirtyAll) {
      await pushFullStateToCloud(userId, nextState, todayISO);
    }

    const allDeletedHabits = Array.from(new Set([...pending.habitIds, ...deletedHabitIds]));
    if (allDeletedHabits.length > 0) {
      const { error } = await supabase
        .from('habits')
        .delete()
        .eq('user_id', userId)
        .in('id', allDeletedHabits);
      if (error) throw error;
    }

    const allDeletedJournals = Array.from(new Set([...pending.journalIds, ...deletedJournalIds]));
    if (allDeletedJournals.length > 0) {
      const { error } = await supabase
        .from('journal_entries')
        .delete()
        .eq('user_id', userId)
        .in('id', allDeletedJournals);
      if (error) throw error;
    }

    if (changedHabits.length > 0) {
      await upsertInChunks(
        'habits',
        changedHabits.map((h) => toDbHabit(userId, h)) as unknown as Record<string, unknown>[],
        'id'
      );
    }

    if (changedLogs.length > 0) {
      await upsertInChunks(
        'habit_logs',
        changedLogs as unknown as Record<string, unknown>[],
        'user_id,habit_id,date_iso'
      );
    }

    if (changedJournals.length > 0) {
      await upsertInChunks(
        'journal_entries',
        changedJournals as unknown as Record<string, unknown>[],
        'user_id,id'
      );
    }

    if (settingsChanged) {
      const { error } = await supabase.from('user_settings').upsert(
        {
          user_id: userId,
          theme: normalizeTheme(nextState.theme),
          manor_vocab: nextState.manorVocab !== false,
          phase_filter: nextState.phaseFilter,
          hide_settled: nextState.hideSettled,
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;
    }

    if (changedLogs.length > 0 || changedHabits.length > 0 || deletedHabitIds.length > 0) {
      affectedDates.add(todayISO);
      for (const d of affectedDates) {
        if (d <= todayISO) {
          await syncDailyPresence(userId, nextState, d, todayISO);
        }
      }
    }

    writePendingSync({ habitIds: [], journalIds: [], dirtyAll: false });
  } catch (err) {
    writePendingSync({
      habitIds: Array.from(new Set([...pending.habitIds, ...deletedHabitIds])),
      journalIds: Array.from(new Set([...pending.journalIds, ...deletedJournalIds])),
      dirtyAll: true,
    });
    throw err;
  }
}
