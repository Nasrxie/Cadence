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

const STORAGE_KEY = 'cadence_pwa_v1_state';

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
}

interface CadenceContextValue {
  state: CadenceState;
  todayISO: string;
  activeTimer: ActiveTimerState;
  setTheme: (theme: ThemeMode) => void;
  cycleTheme: () => void;
  toggleTheme: () => void;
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
  deleteHabit: (habitId: string) => void;
  startTimer: (habit: Habit) => void;
  pauseResumeTimer: () => void;
  extendTimer: (minutes: number) => void;
  finishTimer: (habitId?: string) => void;
  cancelTimer: () => void;
}

const CadenceContext = createContext<CadenceContextValue | null>(null);

export const CadenceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const [state, setState] = useState<CadenceState>(() => loadInitialState(todayISO));
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState>({
    habitId: null,
    remainingSec: 0,
    totalSec: 0,
    running: false,
  });

  const timerDateRef = useRef<string>(todayISO);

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

  // Live Ambient Timer interval
  useEffect(() => {
    if (!activeTimer.habitId || !activeTimer.running) return;
    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev.running || !prev.habitId) return prev;
        if (prev.remainingSec <= 1) {
          // Natural completion
          const finishedHabitId = prev.habitId;
          const targetDate = timerDateRef.current;
          playCalmChime();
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
        return {
          ...prev,
          remainingSec: prev.remainingSec - 1,
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer.habitId, activeTimer.running, updateLog]);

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
                  }
                : h
            ),
          };
        }

        const newHabit: Habit = {
          id: `h_${Date.now()}`,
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
      timerDateRef.current = state.selectedDate || todayISO;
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
    setActiveTimer((prev) => ({ ...prev, running: !prev.running }));
  }, []);

  const extendTimer = useCallback((minutes: number) => {
    const deltaSec = minutes * 60;
    setActiveTimer((prev) => ({
      ...prev,
      totalSec: prev.totalSec + deltaSec,
      remainingSec: prev.remainingSec + deltaSec,
    }));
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
      playCalmChime();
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
    setTheme,
    cycleTheme,
    toggleTheme,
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
