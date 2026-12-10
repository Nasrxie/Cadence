import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActiveTimerState,
  CadenceState,
  CircadianWindow,
  DayLog,
  Habit,
  JournalEntry,
  PhaseFilter,
  ThemeMode,
} from '../types/cadence';
import { getLocalTodayISO } from '../engine/dateUtils';
import { createEmptyLog } from '../engine/momentum';
import { createSeedData, STARTER_HABITS } from '../engine/seedData';
import { CADENCE_THEMES, getThemeMeta, normalizeTheme } from '../engine/themes';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { useAuth } from './AuthContext';
import {
  CloudSnapshot,
  fetchCloudSnapshot,
  generateUuid,
  isUntouchedSeedState,
  migrateStateIdsToUuid,
  pushFullStateToCloud,
  readPendingSync,
  syncStateDiffToCloud,
  writePendingSync,
} from '../lib/syncEngine';
import {
  clearOngoingRitualNotification,
  notifyOngoingRitualPaused,
  notifyOngoingRitualStart,
  syncHabitReminders,
} from '../lib/notifications';

const STORAGE_KEY = 'cadence_pwa_v1_state';
const SYNCED_USER_KEY = 'cadence_synced_user_v1';

function safeGetStorage(key: string): string | null {
  try {
    return window.localStorage ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (window.localStorage) window.localStorage.setItem(key, value);
  } catch {
    // Storage quota or private mode fallback
  }
}

function playCalmChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(396, ctx.currentTime + 1.2);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 1.45);
  } catch {
    // Ignore audio context block
  }
}

function loadInitialState(todayISO: string): CadenceState {
  const raw = safeGetStorage(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as CadenceState;
      if (parsed && Array.isArray(parsed.habits) && parsed.logs) {
        const hasAnyLogs = Object.keys(parsed.logs).length > 0;
        const defaultJournal =
          parsed.journal !== undefined
            ? parsed.journal
            : parsed.habits.length === 0 && !hasAnyLogs
            ? {}
            : createSeedData(todayISO).journal;
        return {
          ...parsed,
          theme: normalizeTheme(parsed.theme),
          selectedDate: parsed.selectedDate || todayISO,
          wireframeMode: Boolean(parsed.wireframeMode),
          journal: defaultJournal,
        };
      }
    } catch {
      // Fallback to seed data
    }
  }
  const seed = createSeedData(todayISO);
  safeSetStorage(STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

export interface HabitDraftInput {
  name: string;
  cue: string;
  archetype: Habit['archetype'];
  window: CircadianWindow;
  target: number;
  step?: number;
  unit: string;
  gracePerWeek: number;
  isPublic?: boolean;
  reminderTime?: string;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error';

export interface SyncConflictInfo {
  localHabitsCount: number;
  cloudHabitsCount: number;
  cloudSnapshot: CloudSnapshot;
}

interface CadenceContextValue {
  state: CadenceState;
  todayISO: string;
  activeTimer: ActiveTimerState;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  syncConflict: SyncConflictInfo | null;
  resolveSyncConflict: (choice: 'use_cloud' | 'merge_local') => Promise<void>;
  forceSyncNow: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  cycleTheme: () => void;
  toggleTheme: () => void;
  toggleManorVocab: () => void;
  setSelectedDate: (iso: string) => void;
  setPhaseFilter: (phase: PhaseFilter) => void;
  toggleHideSettled: () => void;
  setExpandedHabitId: (id: string | null) => void;
  toggleWireframeMode: () => void;
  getDayLog: (dateISO: string, habitId: string) => DayLog;
  updateLog: (dateISO: string, habitId: string, updater: (prev: DayLog, habit?: Habit) => DayLog) => void;
  saveJournalEntry: (dateISO: string, patch: Partial<JournalEntry>) => void;
  deleteJournalEntry: (dateISO: string) => void;
  toggleRestDay: (dateISO: string, habitId: string) => void;
  toggleGlobalRestDay: (dateISO: string) => void;
  simulateDayState: (mode: 'midday' | 'complete' | 'fresh' | 'empty') => void;
  resetSeedData: () => void;
  clearSeedData: () => void;
  loadStarterPack: () => void;
  saveHabit: (draft: HabitDraftInput, existingId?: string) => void;
  updateHabitWindow: (habitId: string, window: CircadianWindow) => void;
  toggleArchiveHabit: (habitId: string) => void;
  toggleHabitPublic: (habitId: string) => void;
  deleteHabit: (habitId: string) => void;
  startTimer: (habit: Habit) => void;
  pauseResumeTimer: () => void;
  extendTimer: (minutes: number) => void;
  finishTimer: (habitId?: string) => void;
  cancelTimer: () => void;
}

const CadenceContext = createContext<CadenceContextValue | null>(null);

export const CadenceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, configured: supabaseConfigured } = useAuth();
  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const [state, setState] = useState<CadenceState>(() => loadInitialState(todayISO));
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState>({
    habitId: null,
    remainingSec: 0,
    totalSec: 0,
    running: false,
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncConflict, setSyncConflict] = useState<SyncConflictInfo | null>(null);

  const timerDateRef = useRef<string>(todayISO);
  const timerEndsAtRef = useRef<number | null>(null);
  const stateRef = useRef<CadenceState>(state);
  const lastSyncedStateRef = useRef<CadenceState | null>(null);
  const hydratingRef = useRef<boolean>(false);
  const activeUidRef = useRef<string | null>(null);

  stateRef.current = state;

  // Sync theme attribute, dark class on <html>, and meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    const meta = getThemeMeta(state.theme);
    root.setAttribute('data-theme', meta.id);
    if (meta.isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', meta.surfaceHex);
    }
    if (Capacitor.isNativePlatform()) {
      StatusBar.setBackgroundColor({ color: meta.surfaceHex }).catch(() => {});
      StatusBar.setStyle({
        style: meta.isDark ? Style.Dark : Style.Light,
      }).catch(() => {});
    }
  }, [state.theme]);

  // Persist state
  useEffect(() => {
    safeSetStorage(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  // Sync scheduled daily habit reminders whenever habits change
  useEffect(() => {
    syncHabitReminders(state.habits).catch(() => {});
  }, [state.habits]);

  const applyCloudSnapshotToState = useCallback(
    (snapshot: CloudSnapshot) => {
      hydratingRef.current = true;
      setState((prev) => {
        const nextState: CadenceState = {
          theme: snapshot.settings ? snapshot.settings.theme : prev.theme,
          manorVocab: snapshot.settings ? snapshot.settings.manorVocab : prev.manorVocab,
          selectedDate: todayISO,
          phaseFilter: snapshot.settings ? snapshot.settings.phaseFilter : prev.phaseFilter,
          hideSettled: snapshot.settings ? snapshot.settings.hideSettled : prev.hideSettled,
          expandedHabitId: null,
          wireframeMode: prev.wireframeMode,
          habits: snapshot.habits,
          logs: snapshot.logs,
          journal: snapshot.journal,
        };
        lastSyncedStateRef.current = nextState;
        return nextState;
      });
      window.setTimeout(() => {
        hydratingRef.current = false;
      }, 0);
    },
    [todayISO]
  );

  // Initial cloud hydration when user signs in
  useEffect(() => {
    const uid = user?.id ?? null;
    if (!supabaseConfigured || !uid) {
      activeUidRef.current = null;
      lastSyncedStateRef.current = null;
      setSyncConflict(null);
      setSyncError(null);
      setSyncStatus('local');
      return;
    }

    if (activeUidRef.current === uid) return;
    activeUidRef.current = uid;
    let cancelled = false;

    const hydrate = async () => {
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const cloud = await fetchCloudSnapshot(uid);
        if (cancelled) return;

        const currentLocal = stateRef.current;
        const prevSyncedUid = safeGetStorage(SYNCED_USER_KEY);
        const pending = readPendingSync();

        if (!cloud.hasData) {
          const hasLocalContent =
            currentLocal.habits.length > 0 || Object.keys(currentLocal.journal).length > 0;
          if (hasLocalContent) {
            const migrated = await pushFullStateToCloud(uid, currentLocal, todayISO);
            if (cancelled) return;
            hydratingRef.current = true;
            setState(migrated);
            lastSyncedStateRef.current = migrated;
            window.setTimeout(() => {
              hydratingRef.current = false;
            }, 0);
          } else {
            lastSyncedStateRef.current = currentLocal;
          }
          safeSetStorage(SYNCED_USER_KEY, uid);
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
          return;
        }

        if (prevSyncedUid === uid) {
          if (pending.dirtyAll) {
            const pushed = await pushFullStateToCloud(uid, currentLocal, todayISO);
            if (cancelled) return;
            hydratingRef.current = true;
            setState(pushed);
            lastSyncedStateRef.current = pushed;
            window.setTimeout(() => {
              hydratingRef.current = false;
            }, 0);
          } else {
            applyCloudSnapshotToState(cloud);
          }
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
          return;
        }

        const localEmpty =
          currentLocal.habits.length === 0 && Object.keys(currentLocal.journal).length === 0;
        if (localEmpty || isUntouchedSeedState(currentLocal)) {
          applyCloudSnapshotToState(cloud);
          safeSetStorage(SYNCED_USER_KEY, uid);
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
          return;
        }

        setSyncConflict({
          localHabitsCount: currentLocal.habits.length,
          cloudHabitsCount: cloud.habits.length,
          cloudSnapshot: cloud,
        });
        setSyncStatus('conflict');
      } catch (err) {
        if (cancelled) return;
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        setSyncStatus(offline ? 'offline' : 'error');
        setSyncError(err instanceof Error ? err.message : 'Unable to sync with cloud');
      }
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [applyCloudSnapshotToState, supabaseConfigured, todayISO, user?.id]);

  // Background cloud mirroring on local state edits
  useEffect(() => {
    const uid = user?.id;
    if (!supabaseConfigured || !uid || hydratingRef.current || syncConflict) return;

    const { state: uuidSafeState, migrated } = migrateStateIdsToUuid(state);
    if (migrated) {
      setState(uuidSafeState);
      return;
    }

    if (!lastSyncedStateRef.current) return;
    if (lastSyncedStateRef.current === state) return;

    const existingPending = readPendingSync();
    if (!existingPending.dirtyAll) {
      writePendingSync({ ...existingPending, dirtyAll: true });
    }

    const timeoutId = window.setTimeout(async () => {
      const baseline = lastSyncedStateRef.current;
      if (!baseline || hydratingRef.current || syncConflict) return;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await syncStateDiffToCloud(uid, baseline, stateRef.current, todayISO);
        lastSyncedStateRef.current = stateRef.current;
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
      } catch (err) {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        setSyncStatus(offline ? 'offline' : 'error');
        setSyncError(err instanceof Error ? err.message : 'Sync paused');
      }
    }, 280);

    return () => window.clearTimeout(timeoutId);
  }, [state, supabaseConfigured, syncConflict, todayISO, user?.id]);

  const forceSyncNow = useCallback(async () => {
    const uid = user?.id;
    if (!supabaseConfigured || !uid || syncConflict) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const pushed = await pushFullStateToCloud(uid, stateRef.current, todayISO);
      hydratingRef.current = true;
      setState(pushed);
      lastSyncedStateRef.current = pushed;
      window.setTimeout(() => {
        hydratingRef.current = false;
      }, 0);
      safeSetStorage(SYNCED_USER_KEY, uid);
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus('synced');
    } catch (err) {
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setSyncStatus(offline ? 'offline' : 'error');
      setSyncError(err instanceof Error ? err.message : 'Sync failed');
    }
  }, [supabaseConfigured, syncConflict, todayISO, user?.id]);

  // Auto-flush pending edits when connection returns
  useEffect(() => {
    const handleOnline = () => {
      if (user?.id && readPendingSync().dirtyAll) {
        forceSyncNow().catch(() => {});
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [forceSyncNow, user?.id]);

  const resolveSyncConflict = useCallback(
    async (choice: 'use_cloud' | 'merge_local') => {
      const uid = user?.id;
      if (!uid || !syncConflict) return;

      if (choice === 'use_cloud') {
        applyCloudSnapshotToState(syncConflict.cloudSnapshot);
        safeSetStorage(SYNCED_USER_KEY, uid);
        setSyncConflict(null);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        return;
      }

      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const { state: localMigrated } = migrateStateIdsToUuid(stateRef.current);
        const cloud = syncConflict.cloudSnapshot;

        const cloudHabitsByName = new Map(
          cloud.habits.map((h) => [h.name.trim().toLowerCase(), h.id])
        );
        const localIdRemap: Record<string, string> = {};
        const mergedHabits = [...cloud.habits];

        for (const h of localMigrated.habits) {
          const existingById = mergedHabits.find((ch) => ch.id === h.id);
          const existingByNameId = cloudHabitsByName.get(h.name.trim().toLowerCase());
          if (existingById) {
            localIdRemap[h.id] = existingById.id;
          } else if (existingByNameId) {
            localIdRemap[h.id] = existingByNameId;
          } else {
            localIdRemap[h.id] = h.id;
            mergedHabits.push(h);
          }
        }

        const mergedLogs: CadenceState['logs'] = {};
        for (const [d, dayMap] of Object.entries(cloud.logs)) {
          mergedLogs[d] = { ...dayMap };
        }
        for (const [d, dayMap] of Object.entries(localMigrated.logs)) {
          if (!mergedLogs[d]) mergedLogs[d] = {};
          for (const [hid, log] of Object.entries(dayMap)) {
            const targetHid = localIdRemap[hid] || hid;
            mergedLogs[d][targetHid] = log;
          }
        }

        const mergedState: CadenceState = {
          ...localMigrated,
          theme: cloud.settings ? cloud.settings.theme : localMigrated.theme,
          manorVocab: cloud.settings ? cloud.settings.manorVocab : localMigrated.manorVocab,
          phaseFilter: cloud.settings ? cloud.settings.phaseFilter : localMigrated.phaseFilter,
          hideSettled: cloud.settings ? cloud.settings.hideSettled : localMigrated.hideSettled,
          habits: mergedHabits,
          logs: mergedLogs,
          journal: { ...cloud.journal, ...localMigrated.journal },
        };

        const pushed = await pushFullStateToCloud(uid, mergedState, todayISO);
        hydratingRef.current = true;
        setState(pushed);
        lastSyncedStateRef.current = pushed;
        window.setTimeout(() => {
          hydratingRef.current = false;
        }, 0);
        safeSetStorage(SYNCED_USER_KEY, uid);
        setSyncConflict(null);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Merge failed');
      }
    },
    [applyCloudSnapshotToState, syncConflict, todayISO, user?.id]
  );

  const updateLog = useCallback(
    (dateISO: string, habitId: string, updater: (prev: DayLog, habit?: Habit) => DayLog) => {
      setState((prev) => {
        const habit = prev.habits.find((h) => h.id === habitId);
        const dayLogs = prev.logs[dateISO] || {};
        const existing = dayLogs[habitId] || createEmptyLog(habit);
        const nextLog = updater(existing, habit);
        return {
          ...prev,
          logs: {
            ...prev.logs,
            [dateISO]: {
              ...dayLogs,
              [habitId]: nextLog,
            },
          },
        };
      });
    },
    []
  );

  // Live Ambient Timer interval (timestamp-based so backgrounding never drifts)
  useEffect(() => {
    if (!activeTimer.habitId || !activeTimer.running) return;
    if (!timerEndsAtRef.current) {
      timerEndsAtRef.current = Date.now() + activeTimer.remainingSec * 1000;
    }

    const syncTick = () => {
      const endsAt = timerEndsAtRef.current;
      if (!endsAt) return;
      const nextRemaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));

      setActiveTimer((prev) => {
        if (!prev.running || !prev.habitId) return prev;
        if (nextRemaining <= 0) {
          const finishedHabitId = prev.habitId;
          const targetDate = timerDateRef.current;
          timerEndsAtRef.current = null;
          playCalmChime();
          clearOngoingRitualNotification().catch(() => {});
          setTimeout(() => {
            updateLog(targetDate, finishedHabitId, (log, habit) => ({
              ...log,
              completed: true,
              rest: false,
              value: habit ? habit.target : Math.round(prev.totalSec / 60),
            }));
          }, 0);
          return {
            habitId: null,
            remainingSec: 0,
            totalSec: 0,
            running: false,
          };
        }
        if (prev.remainingSec === nextRemaining) return prev;
        return {
          ...prev,
          remainingSec: nextRemaining,
        };
      });
    };

    const id = window.setInterval(syncTick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncTick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeTimer.habitId, activeTimer.running, activeTimer.remainingSec, updateLog]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({
      ...prev,
      theme: normalizeTheme(theme),
    }));
  }, []);

  const cycleTheme = useCallback(() => {
    setState((prev) => {
      const idx = CADENCE_THEMES.findIndex((t) => t.id === prev.theme);
      const next = CADENCE_THEMES[(idx + 1) % CADENCE_THEMES.length];
      return {
        ...prev,
        theme: next.id,
      };
    });
  }, []);

  const toggleTheme = useCallback(() => {
    cycleTheme();
  }, [cycleTheme]);

  const toggleManorVocab = useCallback(() => {
    setState((prev) => ({
      ...prev,
      manorVocab: prev.manorVocab === false,
    }));
  }, []);

  const saveJournalEntry = useCallback((entryKey: string, patch: Partial<JournalEntry>) => {
    setState((prev) => {
      const fallbackDate = patch.date || (/^\d{4}-\d{2}-\d{2}$/.test(entryKey) ? entryKey : todayISO);
      const existing: JournalEntry = prev.journal[entryKey] || {
        id: entryKey,
        date: fallbackDate,
        title: '',
        mood: 'Grounded',
        body: '',
        updatedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        journal: {
          ...prev.journal,
          [entryKey]: {
            ...existing,
            ...patch,
            id: entryKey,
            date: patch.date || existing.date || fallbackDate,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  }, [todayISO]);

  const deleteJournalEntry = useCallback((entryKey: string) => {
    setState((prev) => {
      const nextJournal = { ...prev.journal };
      delete nextJournal[entryKey];
      return {
        ...prev,
        journal: nextJournal,
      };
    });
  }, []);

  const setSelectedDate = useCallback((iso: string) => {
    setState((prev) => ({ ...prev, selectedDate: iso, expandedHabitId: null }));
  }, []);

  const setPhaseFilter = useCallback((phaseFilter: PhaseFilter) => {
    setState((prev) => ({ ...prev, phaseFilter }));
  }, []);

  const toggleHideSettled = useCallback(() => {
    setState((prev) => ({ ...prev, hideSettled: !prev.hideSettled }));
  }, []);

  const setExpandedHabitId = useCallback((id: string | null) => {
    setState((prev) => ({
      ...prev,
      expandedHabitId: prev.expandedHabitId === id ? null : id,
    }));
  }, []);

  const toggleWireframeMode = useCallback(() => {
    setState((prev) => ({ ...prev, wireframeMode: !prev.wireframeMode }));
  }, []);

  const getDayLog = useCallback(
    (dateISO: string, habitId: string): DayLog => {
      const habit = state.habits.find((h) => h.id === habitId);
      return state.logs[dateISO]?.[habitId] || createEmptyLog(habit);
    },
    [state.habits, state.logs]
  );

  const toggleRestDay = useCallback(
    (dateISO: string, habitId: string) => {
      updateLog(dateISO, habitId, (prev) => {
        const nextRest = !prev.rest;
        return {
          ...prev,
          rest: nextRest,
          completed: nextRest ? false : prev.completed,
        };
      });
    },
    [updateLog]
  );

  const toggleGlobalRestDay = useCallback((dateISO: string) => {
    setState((prev) => {
      const active = prev.habits.filter((h) => !h.archived);
      const dayLogs = { ...(prev.logs[dateISO] || {}) };
      const allAlreadyRest =
        active.length > 0 && active.every((h) => dayLogs[h.id]?.rest === true);

      for (const h of active) {
        const existing = dayLogs[h.id] || createEmptyLog(h);
        dayLogs[h.id] = {
          ...existing,
          rest: !allAlreadyRest,
          completed: !allAlreadyRest ? false : existing.completed,
        };
      }

      return {
        ...prev,
        logs: {
          ...prev.logs,
          [dateISO]: dayLogs,
        },
      };
    });
  }, []);

  const clearSeedData = useCallback(() => {
    setActiveTimer({
      habitId: null,
      remainingSec: 0,
      totalSec: 0,
      running: false,
    });
    setState((prev) => {
      const next: CadenceState = {
        theme: prev.theme,
        manorVocab: prev.manorVocab,
        selectedDate: todayISO,
        phaseFilter: 'All',
        hideSettled: false,
        expandedHabitId: null,
        wireframeMode: prev.wireframeMode,
        habits: [],
        logs: {},
        journal: {},
      };
      safeSetStorage(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, [todayISO]);

  const simulateDayState = useCallback(
    (mode: 'midday' | 'complete' | 'fresh' | 'empty') => {
      if (mode === 'empty') {
        clearSeedData();
        return;
      }

      if (mode === 'midday') {
        setActiveTimer({
          habitId: null,
          remainingSec: 0,
          totalSec: 0,
          running: false,
        });
        setState((prev) => {
          const freshSeed = createSeedData(todayISO);
          return {
            ...freshSeed,
            theme: prev.theme,
            wireframeMode: prev.wireframeMode,
          };
        });
        return;
      }

      setState((prev) => {
        const base = prev.habits.length ? prev : createSeedData(todayISO);
        const dayLogs = { ...(base.logs[todayISO] || {}) };
        for (const h of base.habits) {
          const existing = dayLogs[h.id] || createEmptyLog(h);
          if (mode === 'complete') {
            dayLogs[h.id] = {
              ...existing,
              completed: true,
              rest: false,
              slipped: false,
              intact: h.archetype === 'restraint' ? true : existing.intact,
              value: h.target,
              friction: 'Flow',
            };
          } else {
            dayLogs[h.id] = {
              ...existing,
              completed: false,
              rest: false,
              slipped: false,
              intact: h.archetype === 'restraint',
              value: 0,
              friction: null,
            };
          }
        }
        return {
          ...base,
          theme: prev.theme,
          wireframeMode: prev.wireframeMode,
          selectedDate: todayISO,
          logs: {
            ...base.logs,
            [todayISO]: dayLogs,
          },
        };
      });
    },
    [clearSeedData, todayISO]
  );

  const resetSeedData = useCallback(() => {
    setActiveTimer({
      habitId: null,
      remainingSec: 0,
      totalSec: 0,
      running: false,
    });
    setState((prev) => {
      const next: CadenceState = {
        ...createSeedData(todayISO),
        theme: prev.theme,
        manorVocab: prev.manorVocab,
        wireframeMode: prev.wireframeMode,
      };
      safeSetStorage(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, [todayISO]);

  const loadStarterPack = useCallback(() => {
    setState((prev) => ({
      ...prev,
      selectedDate: todayISO,
      phaseFilter: 'All',
      hideSettled: false,
      expandedHabitId: null,
      habits: STARTER_HABITS.map((h) => ({
        ...h,
        baseMomentum: 62.0,
        bestVelocity: 62.0,
        createdAt: todayISO,
      })),
    }));
  }, [todayISO]);

  const saveHabit = useCallback(
    (draft: HabitDraftInput, existingId?: string) => {
      setState((prev) => {
        if (existingId) {
          return {
            ...prev,
            habits: prev.habits.map((h) =>
              h.id === existingId
                ? {
                    ...h,
                    name: draft.name.trim() || h.name,
                    cue: draft.cue.trim() || 'Daily intention',
                    archetype: draft.archetype,
                    window: draft.window,
                    target: draft.target,
                    step: draft.step,
                    unit: draft.unit,
                    gracePerWeek: draft.gracePerWeek,
                    isPublic: draft.isPublic ?? h.isPublic,
                    reminderTime: draft.reminderTime || undefined,
                  }
                : h
            ),
          };
        }

        const newHabit: Habit = {
          id: generateUuid(),
          name: draft.name.trim() || 'New Ritual',
          cue: draft.cue.trim() || 'Daily cadence',
          archetype: draft.archetype,
          window: draft.window,
          target: draft.target,
          step:
            draft.archetype === 'quantified'
              ? draft.step || Math.max(1, Number((draft.target / 5).toFixed(2)))
              : 1,
          unit: draft.unit,
          baseMomentum: 62.0,
          bestVelocity: 62.0,
          gracePerWeek: draft.gracePerWeek,
          isPublic: Boolean(draft.isPublic),
          reminderTime: draft.reminderTime || undefined,
          createdAt: todayISO,
        };

        return {
          ...prev,
          habits: [...prev.habits, newHabit],
        };
      });
    },
    [todayISO]
  );

  const updateHabitWindow = useCallback((habitId: string, window: CircadianWindow) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, window } : h)),
    }));
  }, []);

  const toggleArchiveHabit = useCallback((habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) =>
        h.id === habitId ? { ...h, archived: !h.archived } : h
      ),
    }));
  }, []);

  const toggleHabitPublic = useCallback((habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) =>
        h.id === habitId ? { ...h, isPublic: !h.isPublic } : h
      ),
    }));
  }, []);

  const deleteHabit = useCallback((habitId: string) => {
    setState((prev) => {
      const nextLogs: CadenceState['logs'] = {};
      for (const [dateKey, dayMap] of Object.entries(prev.logs)) {
        if (!dayMap[habitId]) {
          nextLogs[dateKey] = dayMap;
        } else {
          const { [habitId]: _, ...restDay } = dayMap;
          if (Object.keys(restDay).length > 0) {
            nextLogs[dateKey] = restDay;
          }
        }
      }
      return {
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
        logs: nextLogs,
        expandedHabitId: prev.expandedHabitId === habitId ? null : prev.expandedHabitId,
      };
    });
  }, []);

  const startTimer = useCallback(
    (habit: Habit) => {
      const totalSec = Math.max(60, Math.round(habit.target * 60));
      const endsAt = Date.now() + totalSec * 1000;
      timerDateRef.current = state.selectedDate || todayISO;
      timerEndsAtRef.current = endsAt;
      notifyOngoingRitualStart(habit.name, endsAt).catch(() => {});
      setActiveTimer({
        habitId: habit.id,
        totalSec,
        remainingSec: totalSec,
        running: true,
      });
    },
    [state.selectedDate, todayISO]
  );

  const pauseResumeTimer = useCallback(() => {
    setActiveTimer((prev) => {
      if (!prev.habitId) return prev;
      const habit = stateRef.current.habits.find((h) => h.id === prev.habitId);
      const habitName = habit?.name || 'Ritual';
      if (prev.running) {
        const remaining = timerEndsAtRef.current
          ? Math.max(1, Math.ceil((timerEndsAtRef.current - Date.now()) / 1000))
          : prev.remainingSec;
        timerEndsAtRef.current = null;
        notifyOngoingRitualPaused(habitName, remaining).catch(() => {});
        return { ...prev, running: false, remainingSec: remaining };
      } else {
        const endsAt = Date.now() + prev.remainingSec * 1000;
        timerEndsAtRef.current = endsAt;
        notifyOngoingRitualStart(habitName, endsAt).catch(() => {});
        return { ...prev, running: true };
      }
    });
  }, []);

  const extendTimer = useCallback((minutes: number) => {
    const deltaSec = minutes * 60;
    setActiveTimer((prev) => {
      const nextRemaining = prev.remainingSec + deltaSec;
      if (prev.running && prev.habitId) {
        const endsAt = Date.now() + nextRemaining * 1000;
        timerEndsAtRef.current = endsAt;
        const habit = stateRef.current.habits.find((h) => h.id === prev.habitId);
        notifyOngoingRitualStart(habit?.name || 'Ritual', endsAt).catch(() => {});
      }
      return {
        ...prev,
        totalSec: prev.totalSec + deltaSec,
        remainingSec: nextRemaining,
      };
    });
  }, []);

  const finishTimer = useCallback(
    (habitId?: string) => {
      const targetId = habitId || activeTimer.habitId;
      if (!targetId) return;
      const targetDate = timerDateRef.current || state.selectedDate || todayISO;
      const elapsedMin = Math.max(
        1,
        Math.round((activeTimer.totalSec - activeTimer.remainingSec) / 60)
      );
      timerEndsAtRef.current = null;
      playCalmChime();
      clearOngoingRitualNotification().catch(() => {});
      updateLog(targetDate, targetId, (log, habit) => ({
        ...log,
        completed: true,
        rest: false,
        value: habit ? Math.max(habit.target, elapsedMin) : elapsedMin,
      }));
      setActiveTimer({
        habitId: null,
        remainingSec: 0,
        totalSec: 0,
        running: false,
      });
    },
    [activeTimer.habitId, activeTimer.remainingSec, activeTimer.totalSec, state.selectedDate, todayISO, updateLog]
  );

  const cancelTimer = useCallback(() => {
    timerEndsAtRef.current = null;
    clearOngoingRitualNotification().catch(() => {});
    setActiveTimer({
      habitId: null,
      remainingSec: 0,
      totalSec: 0,
      running: false,
    });
  }, []);

  const value: CadenceContextValue = {
    state,
    todayISO,
    activeTimer,
    syncStatus,
    lastSyncedAt,
    syncError,
    syncConflict,
    resolveSyncConflict,
    forceSyncNow,
    setTheme,
    cycleTheme,
    toggleTheme,
    toggleManorVocab,
    setSelectedDate,
    setPhaseFilter,
    toggleHideSettled,
    setExpandedHabitId,
    toggleWireframeMode,
    getDayLog,
    updateLog,
    saveJournalEntry,
    deleteJournalEntry,
    toggleRestDay,
    toggleGlobalRestDay,
    simulateDayState,
    resetSeedData,
    clearSeedData,
    loadStarterPack,
    saveHabit,
    updateHabitWindow,
    toggleArchiveHabit,
    toggleHabitPublic,
    deleteHabit,
    startTimer,
    pauseResumeTimer,
    extendTimer,
    finishTimer,
    cancelTimer,
  };

  return <CadenceContext.Provider value={value}>{children}</CadenceContext.Provider>;
};

export function useCadence(): CadenceContextValue {
  const ctx = useContext(CadenceContext);
  if (!ctx) throw new Error('useCadence must be used within CadenceProvider');
  return ctx;
}
