import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Archive, Edit3, Globe, X } from 'lucide-react';
import { Archetype, CircadianWindow, Habit } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import { VisibilityPill } from './VisibilityPill';
import { addDays } from '../engine/dateUtils';
import {
  computeBestVelocity,
  get30DayConsistencyPct,
  get30DaySparkline,
  getWeeklyGraceUsage,
} from '../engine/momentum';

interface RitualsViewProps {
  onEditHabit: (habit: Habit) => void;
  onOpenComposer: () => void;
}

const ARCHETYPE_FILTERS: Array<'all' | Archetype> = [
  'all',
  'ritual',
  'quantified',
  'timed',
  'restraint',
];
const WINDOWS: CircadianWindow[] = ['Morning', 'Midday', 'Evening', 'Anytime'];

function Sparkline({ pts, width = 84, height = 24 }: { pts: number[]; width?: number; height?: number }) {
  const coords = pts
    .map((v, idx) => {
      const x = (idx / Math.max(1, pts.length - 1)) * width;
      const y = height - ((v - 15) / 85) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-16 sm:w-20 h-6 overflow-hidden" aria-hidden="true">
      <polyline
        fill="none"
        className="stroke-light-signal dark:stroke-dark-signal"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export const RitualsView: React.FC<RitualsViewProps> = ({ onEditHabit, onOpenComposer }) => {
  const { user } = useAuth();
  const {
    state,
    todayISO,
    updateHabitWindow,
    toggleArchiveHabit,
    toggleHabitPublic,
    deleteHabit,
  } = useCadence();

  const [archFilter, setArchFilter] = useState<'all' | Archetype>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits]
  );
  const archivedHabits = useMemo(
    () => state.habits.filter((h) => h.archived),
    [state.habits]
  );

  const displayed = useMemo(() => {
    const base = showArchived ? archivedHabits : activeHabits;
    if (archFilter === 'all') return base;
    return base.filter((h) => h.archetype === archFilter);
  }, [activeHabits, archivedHabits, archFilter, showArchived]);

  const inspectedHabit = state.habits.find((h) => h.id === inspectedId) || null;

  const inspectedNotes = useMemo(() => {
    if (!inspectedHabit) return [];
    const notes: Array<{ date: string; text: string }> = [];
    for (let i = 0; i >= -60; i--) {
      const d = addDays(todayISO, i);
      const l = state.logs[d]?.[inspectedHabit.id];
      if (l?.note) notes.push({ date: d, text: l.note });
    }
    return notes;
  }, [inspectedHabit, state.logs, todayISO]);

  return (
    <div className="w-full max-w-[760px] mx-auto px-lg sm:px-xl pt-xl pb-[120px] flex flex-col gap-xl overflow-x-clip">
      <header className="flex items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
            Habit Library
          </span>
          <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface">
            Rituals
          </h1>
        </div>
        <div className="flex items-center gap-sm">
          {archivedHabits.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary"
            >
              {showArchived ? 'Active' : `Archived (${archivedHabits.length})`}
            </button>
          )}
          <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
            {activeHabits.length} active
          </span>
        </div>
      </header>

      {/* Archetype Filter Bar */}
      <div className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs w-full min-w-0">
        {ARCHETYPE_FILTERS.map((af) => {
          const active = archFilter === af;
          return (
            <button
              key={af}
              type="button"
              onClick={() => setArchFilter(af)}
              className={`px-md py-xs rounded-full border font-label text-label-sm capitalize whitespace-nowrap transition-colors ${
                active
                  ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                  : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              {af}
            </button>
          );
        })}
      </div>

      {/* Ritual Rows */}
      <section className="flex flex-col gap-md">
        {displayed.length === 0 ? (
          <div className="p-2xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-center flex flex-col items-center gap-md">
            <p className="font-body text-body-md text-light-ink-secondary dark:text-dark-ink-secondary">
              {showArchived
                ? 'No archived rituals.'
                : activeHabits.length === 0
                ? 'No rituals yet. Create your first ritual to begin.'
                : 'No rituals match this archetype filter.'}
            </p>
            {!showArchived && (
              <button
                type="button"
                onClick={onOpenComposer}
                className="px-lg py-sm rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md"
              >
                New Ritual
              </button>
            )}
          </div>
        ) : (
          displayed.map((h) => {
            const pts = get30DaySparkline(h, state.logs, todayISO);
            const cur = pts[pts.length - 1] || h.baseMomentum;
            const grace = getWeeklyGraceUsage(h, state.logs, todayISO);

            return (
              <motion.article
                key={h.id}
                whileHover={{ y: -1 }}
                role="button"
                tabIndex={0}
                onClick={() => setInspectedId(h.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setInspectedId(h.id);
                  }
                }}
                className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline hover:border-light-ink-muted dark:hover:border-dark-ink-muted transition-colors cursor-pointer flex items-center justify-between gap-md"
              >
                <div className="flex flex-col gap-xs min-w-0 flex-1">
                  <div className="flex items-center gap-sm">
                    <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                      {h.archetype}
                    </span>
                    <span className="w-1 h-1 rounded-full bg-light-ink-muted dark:bg-dark-ink-muted" />
                    <span className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                      {h.window}
                    </span>
                    {Boolean(user) && h.isPublic && (
                      <span className="inline-flex items-center gap-1 px-sm py-0.5 rounded-full bg-light-calm/10 dark:bg-dark-calm/15 font-label text-[10px] text-light-calm dark:text-dark-calm">
                        <Globe className="w-2.5 h-2.5" />
                        Public
                      </span>
                    )}
                  </div>
                  <h2 className="font-title text-title-sm truncate">{h.name}</h2>
                  <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                    Daily · {h.gracePerWeek} grace/wk ({grace.remaining} left)
                  </span>
                </div>
                <div className="flex items-center gap-md flex-shrink-0">
                  <Sparkline pts={pts} />
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-signal tabular-nums w-12 text-right">
                    {cur.toFixed(1)}
                  </span>
                </div>
              </motion.article>
            );
          })
        )}
      </section>

      {/* Deep Inspector Sheet */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {inspectedHabit && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                onClick={() => setInspectedId(null)}
                className="fixed inset-0 z-[65] bg-light-on-surface/35 dark:bg-dark-surface/70 backdrop-blur-sm flex items-end sm:items-center justify-center pt-[max(16px,env(safe-area-inset-top,16px))] px-0 sm:p-lg"
              >
                <motion.div
                  initial={{ y: 40, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 40, opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[540px] max-h-[calc(100dvh-20px-env(safe-area-inset-top,0px))] sm:max-h-[85dvh] overflow-y-auto px-xl pt-xl pb-[calc(40px+env(safe-area-inset-bottom,20px))] sm:p-2xl rounded-t-xl sm:rounded-xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-lg shadow-xl"
                >
              <div className="flex items-start justify-between gap-md">
                <div>
                  <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary">
                    {inspectedHabit.archetype} · {inspectedHabit.window}
                  </span>
                  <h2 className="font-headline text-headline-md mt-xs">{inspectedHabit.name}</h2>
                  <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary mt-xs">
                    {inspectedHabit.cue}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedId(null)}
                  aria-label="Close inspector"
                  className="w-9 h-9 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center flex-shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {Boolean(user) && (
                <div className="flex items-center justify-between gap-md px-lg py-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline">
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                      Partner Visibility
                    </span>
                    <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                      {inspectedHabit.isPublic
                        ? 'Visible on your partner profile'
                        : 'Private to you only'}
                    </span>
                  </div>
                  <VisibilityPill
                    compact
                    isPublic={Boolean(inspectedHabit.isPublic)}
                    labelPrefix="Ritual"
                    onChange={() => toggleHabitPublic(inspectedHabit.id)}
                  />
                </div>
              )}

              {(() => {
                const pts = get30DaySparkline(inspectedHabit, state.logs, todayISO);
                const cur = pts[pts.length - 1] || inspectedHabit.baseMomentum;
                const best = computeBestVelocity(inspectedHabit, state.logs, todayISO);
                const pct30 = get30DayConsistencyPct(inspectedHabit, state.logs, todayISO);
                const grace = getWeeklyGraceUsage(inspectedHabit, state.logs, todayISO);

                return (
                  <div className="p-lg rounded-md bg-light-surface-well dark:bg-dark-surface-well flex flex-col gap-md">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary">
                          30-Day Momentum
                        </span>
                        <div className="font-mono text-mono-lg text-light-primary dark:text-dark-signal tabular-nums">
                          {cur.toFixed(1)}
                        </div>
                      </div>
                      <Sparkline pts={pts} width={140} height={36} />
                    </div>
                    <div className="grid grid-cols-3 gap-sm pt-sm border-t border-light-outline dark:border-dark-outline font-mono text-mono-sm tabular-nums">
                      <div>
                        <span className="block text-light-ink-secondary dark:text-dark-ink-secondary font-label text-label-sm">
                          Best
                        </span>
                        {best.toFixed(1)}
                      </div>
                      <div>
                        <span className="block text-light-ink-secondary dark:text-dark-ink-secondary font-label text-label-sm">
                          30D Rhythm
                        </span>
                        {pct30}%
                      </div>
                      <div>
                        <span className="block text-light-ink-secondary dark:text-dark-ink-secondary font-label text-label-sm">
                          Grace Left
                        </span>
                        {grace.remaining}/{grace.allowed}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-col gap-sm">
                <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary">
                  Recent Reflections
                </span>
                {inspectedNotes.length ? (
                  inspectedNotes.slice(0, 4).map((n) => (
                    <div
                      key={n.date}
                      className="p-md rounded-md border border-light-outline dark:border-dark-outline flex flex-col gap-xs"
                    >
                      <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                        {n.date}
                      </span>
                      <p className="font-body text-body-sm">{n.text}</p>
                    </div>
                  ))
                ) : (
                  <p className="font-body text-body-sm text-light-ink-muted dark:text-dark-ink-muted">
                    No reflection notes recorded yet.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-sm pt-md border-t border-light-outline dark:border-dark-outline">
                <select
                  value={inspectedHabit.window}
                  onChange={(e) =>
                    updateHabitWindow(inspectedHabit.id, e.target.value as CircadianWindow)
                  }
                  aria-label="Change circadian window"
                  className="px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-md"
                >
                  {WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {w} Window
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectedHabit;
                      setInspectedId(null);
                      onEditHabit(target);
                    }}
                    className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-md hover:border-light-ink-muted"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toggleArchiveHabit(inspectedHabit.id);
                      setInspectedId(null);
                    }}
                    className="inline-flex items-center gap-xs px-md py-sm rounded-full border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-well dark:hover:bg-dark-surface-well"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>{inspectedHabit.archived ? 'Restore' : 'Archive'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteHabit(inspectedHabit.id);
                      setInspectedId(null);
                    }}
                    className="px-md py-sm rounded-full border border-light-outline dark:border-dark-outline font-label text-label-md text-light-primary dark:text-dark-signal hover:bg-light-surface-well dark:hover:bg-dark-surface-well"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
