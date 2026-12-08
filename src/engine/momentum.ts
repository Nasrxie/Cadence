import {
  BehavioralInsights,
  CircadianWindow,
  CompositeMomentum,
  DayIntensity,
  DayLog,
  FrictionLevel,
  Habit,
  LogsByDate,
  SlipTrigger,
  VelocityPoint,
} from '../types/cadence';
import { addDays, getWeekDatesMonToSun } from './dateUtils';

export function createEmptyLog(habit?: Habit): DayLog {
  return {
    value: 0,
    completed: false,
    rest: false,
    intact: habit?.archetype === 'restraint' ? true : undefined,
    slipped: false,
    friction: null,
    trigger: null,
    note: '',
  };
}

export function isHabitSettledForDay(habit: Habit, log: DayLog | undefined, isToday: boolean): boolean {
  if (!log) return false;
  if (log.completed || log.rest) return true;
  if (habit.archetype === 'restraint' && log.intact && !log.slipped && !isToday) return true;
  return false;
}

export function computeHabitMomentum(
  habit: Habit,
  logs: LogsByDate,
  upToDate: string,
  todayISO: string
): number {
  let score = Math.max(20, habit.baseMomentum - 6);
  for (let i = -20; i <= 0; i++) {
    const d = addDays(upToDate, i);
    if (habit.createdAt && d < habit.createdAt) {
      continue;
    }
    const log = logs[d]?.[habit.id];
    if (!log) {
      if (d < todayISO) {
        score = Math.max(12.0, score * 0.95);
      }
      continue;
    }

    if (log.rest) {
      // Rest Day freezes momentum cleanly with zero penalty
      continue;
    }

    if (log.completed || (habit.archetype === 'restraint' && log.intact && !log.slipped && d < todayISO)) {
      const gain = (100 - score) * 0.14;
      const overflow =
        habit.archetype === 'quantified' && log.value > habit.target ? 0.6 : 0;
      score = Math.min(99.5, score + gain + overflow);
    } else if (habit.archetype === 'quantified' && log.value > 0) {
      const ratio = Math.min(1, log.value / Math.max(0.01, habit.target));
      score = Math.min(99.5, score + ratio * 2.1);
    } else if (d < todayISO) {
      // Gentle elastic dip rather than resetting to zero
      score = Math.max(12.0, score * 0.93);
    }
  }
  return Number(score.toFixed(1));
}

export function computeBestVelocity(
  habit: Habit,
  logs: LogsByDate,
  todayISO: string
): number {
  let peak = habit.bestVelocity || habit.baseMomentum;
  for (let i = -30; i <= 0; i++) {
    const d = addDays(todayISO, i);
    const m = computeHabitMomentum(habit, logs, d, todayISO);
    if (m > peak) peak = m;
  }
  return Number(peak.toFixed(1));
}

export function computeCompositeMomentum(
  habits: Habit[],
  logs: LogsByDate,
  dateISO: string,
  todayISO: string
): CompositeMomentum {
  const active = habits.filter((h) => !h.archived);
  if (!active.length) return { score: 0, delta: 0 };

  let sum = 0;
  let prevSum = 0;
  const prevDate = addDays(dateISO, -1);

  for (const h of active) {
    sum += computeHabitMomentum(h, logs, dateISO, todayISO);
    prevSum += computeHabitMomentum(h, logs, prevDate, todayISO);
  }

  const score = Number((sum / active.length).toFixed(1));
  const prev = Number((prevSum / active.length).toFixed(1));
  return { score, delta: Number((score - prev).toFixed(1)) };
}

export function getDayIntensity(
  habits: Habit[],
  logs: LogsByDate,
  dateISO: string,
  todayISO: string
): DayIntensity {
  const active = habits.filter((h) => !h.archived);
  const dayLogs = logs[dateISO];
  if (!dayLogs || !active.length) {
    return { ratio: 0, completed: 0, total: active.length, allRest: false, overflow: false };
  }

  let restCount = 0;
  let done = 0;
  let overflow = false;
  const isToday = dateISO === todayISO;

  for (const h of active) {
    const l = dayLogs[h.id];
    if (!l) continue;
    if (l.rest) restCount++;
    else if (l.completed || (h.archetype === 'restraint' && l.intact && !l.slipped && !isToday)) done++;
    if (h.archetype === 'quantified' && l.value > h.target) overflow = true;
  }

  return {
    ratio: done / active.length,
    completed: done,
    total: active.length,
    allRest: restCount === active.length,
    overflow,
  };
}

export function getWeeklyGraceUsage(
  habit: Habit,
  logs: LogsByDate,
  dateISO: string
): { used: number; allowed: number; remaining: number } {
  const weekDates = getWeekDatesMonToSun(dateISO);
  let used = 0;
  for (const d of weekDates) {
    if (logs[d]?.[habit.id]?.rest) used++;
  }
  const allowed = habit.gracePerWeek;
  return {
    used,
    allowed,
    remaining: Math.max(0, allowed - used),
  };
}

export function get30DaySparkline(
  habit: Habit,
  logs: LogsByDate,
  todayISO: string
): number[] {
  const pts: number[] = [];
  let m = Math.max(20, habit.baseMomentum - 5);
  for (let i = -29; i <= 0; i++) {
    const d = addDays(todayISO, i);
    if (habit.createdAt && d < habit.createdAt) {
      pts.push(Number(m.toFixed(1)));
      continue;
    }
    const l = logs[d]?.[habit.id];
    if (l && !l.rest) {
      if (l.completed || (habit.archetype === 'restraint' && l.intact && !l.slipped && d < todayISO)) {
        m = Math.min(99, m + (100 - m) * 0.14);
      } else if (d < todayISO) {
        m = Math.max(15, m * 0.94);
      }
    }
    pts.push(Number(m.toFixed(1)));
  }
  return pts;
}

export function get30DayConsistencyPct(
  habit: Habit,
  logs: LogsByDate,
  todayISO: string
): number {
  let validDays = 0;
  let hits = 0;
  for (let i = -29; i <= 0; i++) {
    const d = addDays(todayISO, i);
    if (habit.createdAt && d < habit.createdAt) continue;
    const l = logs[d]?.[habit.id];
    if (l?.rest) continue;
    validDays++;
    if (l?.completed || (habit.archetype === 'restraint' && l?.intact && !l?.slipped && d < todayISO)) {
      hits++;
    }
  }
  return validDays > 0 ? Math.round((hits / validDays) * 100) : 0;
}

export function getVelocitySeries(
  habits: Habit[],
  logs: LogsByDate,
  daysCount: number,
  todayISO: string
): VelocityPoint[] {
  const active = habits.filter((h) => !h.archived);
  const pts: VelocityPoint[] = [];
  if (active.length === 0) {
    for (let i = -(daysCount - 1); i <= 0; i++) {
      pts.push({
        date: addDays(todayISO, i),
        momentum: 0,
        completed: 0,
        total: 0,
        ratio: 0,
        allRest: false,
        overflow: false,
        avgFriction: 'Steady',
      });
    }
    return pts;
  }

  const allFresh = active.every((h) => Boolean(h.createdAt));
  let running = allFresh ? 62.0 : 72.0;

  for (let i = -(daysCount - 1); i <= 0; i++) {
    const d = addDays(todayISO, i);
    const dayLogs = logs[d] || {};
    const existingOnDay = active.filter((h) => !h.createdAt || d >= h.createdAt);

    if (existingOnDay.length === 0) {
      pts.push({
        date: d,
        momentum: 0,
        completed: 0,
        total: 0,
        ratio: 0,
        allRest: false,
        overflow: false,
        avgFriction: 'Steady',
      });
      continue;
    }

    let completed = 0;
    let restCount = 0;
    let overflow = false;
    const frictions: Record<FrictionLevel, number> = { Flow: 0, Steady: 0, Heavy: 0 };

    for (const h of existingOnDay) {
      const l = dayLogs[h.id];
      if (!l) continue;
      if (l.rest) restCount++;
      else if (l.completed || (h.archetype === 'restraint' && l.intact && !l.slipped && d < todayISO)) {
        completed++;
      }
      if (h.archetype === 'quantified' && l.value > h.target) overflow = true;
      if (l.friction && frictions[l.friction] !== undefined) {
        frictions[l.friction]++;
      }
    }

    const total = Math.max(1, existingOnDay.length);
    const allRest = existingOnDay.length > 0 && restCount === existingOnDay.length;
    const ratio = completed / total;

    if (!allRest && existingOnDay.length > 0) {
      if (ratio >= 0.65) {
        running = Math.min(96.5, running + (100 - running) * 0.11);
      } else if (d < todayISO || completed > 0) {
        running = Math.max(40, running * 0.96);
      }
    }

    let avgFriction: FrictionLevel = 'Steady';
    if (frictions.Flow >= frictions.Steady && frictions.Flow >= frictions.Heavy && frictions.Flow > 0) {
      avgFriction = 'Flow';
    } else if (frictions.Heavy > frictions.Flow && frictions.Heavy > frictions.Steady) {
      avgFriction = 'Heavy';
    }

    pts.push({
      date: d,
      momentum: Number(running.toFixed(1)),
      completed,
      total: existingOnDay.length,
      ratio,
      allRest,
      overflow,
      avgFriction,
    });
  }
  return pts;
}

export function getCircadianStats(
  habits: Habit[],
  logs: LogsByDate,
  series: VelocityPoint[],
  todayISO: string
): Array<{ win: CircadianWindow; pct: number; count: number }> {
  const active = habits.filter((h) => !h.archived);
  const windows: CircadianWindow[] = ['Morning', 'Midday', 'Evening', 'Anytime'];

  return windows.map((win) => {
    const wh = active.filter((h) => h.window === win);
    let hits = 0;
    let total = 0;
    for (const s of series) {
      const dl = logs[s.date] || {};
      for (const h of wh) {
        total++;
        const l = dl[h.id];
        if (
          l &&
          (l.completed ||
            l.rest ||
            (h.archetype === 'restraint' && l.intact && !l.slipped && s.date < todayISO))
        ) {
          hits++;
        }
      }
    }
    return {
      win,
      pct: total ? Math.round((hits / total) * 100) : 0,
      count: wh.length,
    };
  });
}

export function computeBehavioralInsights(
  habits: Habit[],
  logs: LogsByDate,
  todayISO: string
): BehavioralInsights {
  const active = habits.filter((h) => !h.archived);
  const morningAnchor = active.find((h) => h.window === 'Morning') || active[0];
  const timedOrSecondary =
    active.find((h) => h.id !== morningAnchor?.id && h.archetype === 'timed') ||
    active.find((h) => h.id !== morningAnchor?.id);

  let anchorLift = '+0%';
  let hasAnchorData = false;
  if (morningAnchor && timedOrSecondary) {
    let hitVals: number[] = [];
    let missVals: number[] = [];
    for (let i = -60; i < 0; i++) {
      const d = addDays(todayISO, i);
      const aLog = logs[d]?.[morningAnchor.id];
      const pLog = logs[d]?.[timedOrSecondary.id];
      if (!aLog || !pLog || aLog.rest || pLog.rest) continue;
      const val = pLog.completed ? timedOrSecondary.target : pLog.value || 0;
      if (aLog.completed) hitVals.push(val);
      else missVals.push(val);
    }
    if (hitVals.length >= 3 && missVals.length >= 2) {
      const avgHit = hitVals.reduce((a, b) => a + b, 0) / hitVals.length;
      const avgMiss = missVals.reduce((a, b) => a + b, 0) / missVals.length;
      const diff = Math.round(avgHit - avgMiss);
      if (timedOrSecondary.unit === 'm' && diff > 0) {
        anchorLift = `+${diff}m`;
        hasAnchorData = true;
      } else if (avgMiss > 0 && diff > 0) {
        anchorLift = `+${Math.round(((avgHit - avgMiss) / avgMiss) * 100)}%`;
        hasAnchorData = true;
      }
    }
  }

  // Recovery resilience: detect latest contiguous rest pause in 90D
  const series90 = getVelocitySeries(active, logs, 90, todayISO);
  let pauseStartIdx = -1;
  let pauseLen = 0;
  for (let i = series90.length - 2; i >= 1; i--) {
    if (series90[i].allRest) {
      let end = i;
      while (i >= 0 && series90[i].allRest) i--;
      pauseStartIdx = i + 1;
      pauseLen = end - pauseStartIdx + 1;
      break;
    }
  }
  let reboundDays = 4;
  let hasPause = pauseLen > 0;
  if (hasPause && pauseStartIdx > 0) {
    const prePauseScore = series90[pauseStartIdx - 1].momentum;
    let found = false;
    for (let j = pauseStartIdx + pauseLen; j < series90.length; j++) {
      if (series90[j].momentum >= prePauseScore - 0.5) {
        reboundDays = Math.max(1, j - (pauseStartIdx + pauseLen) + 1);
        found = true;
        break;
      }
    }
    if (!found) reboundDays = Math.max(1, series90.length - (pauseStartIdx + pauseLen));
  }

  // Restraint trigger pattern
  const activeIds = new Set(active.map((h) => h.id));
  const triggerCounts: Record<SlipTrigger, number> = {
    Stress: 0,
    Social: 0,
    Fatigue: 0,
    Autopilot: 0,
  };
  for (let i = -60; i <= 0; i++) {
    const d = addDays(todayISO, i);
    const dl = logs[d];
    if (!dl) continue;
    for (const [hId, l] of Object.entries(dl)) {
      if (!activeIds.has(hId)) continue;
      if (l.slipped && l.trigger) {
        triggerCounts[l.trigger]++;
      }
    }
  }
  let topTrigger: SlipTrigger | null = null;
  let topCount = 0;
  (Object.keys(triggerCounts) as SlipTrigger[]).forEach((tr) => {
    if (triggerCounts[tr] > topCount) {
      topTrigger = tr;
      topCount = triggerCounts[tr];
    }
  });

  return {
    anchor: {
      anchorName: morningAnchor?.name || '',
      partnerName: timedOrSecondary?.name || '',
      liftMinutesOrPct: anchorLift,
      hasData: hasAnchorData,
    },
    recovery: {
      pauseDays: pauseLen,
      reboundDays,
      hasPause,
    },
    restraintPattern: {
      topTrigger,
      count: topCount,
    },
  };
}
