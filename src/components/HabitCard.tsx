import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Pause, Play, Shield, X } from 'lucide-react';
import { DayLog, FrictionLevel, Habit, SlipTrigger } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import { addDays, formatSeconds } from '../engine/dateUtils';
import {
  computeBestVelocity,
  computeHabitMomentum,
  getWeeklyGraceUsage,
} from '../engine/momentum';
import { VisibilityPill } from './VisibilityPill';

interface HabitCardProps {
  habit: Habit;
  log: DayLog;
  dateISO: string;
  index: number;
}

const FRICTIONS: FrictionLevel[] = ['Flow', 'Steady', 'Heavy'];
const TRIGGERS: SlipTrigger[] = ['Stress', 'Social', 'Fatigue', 'Autopilot'];

export const HabitCard: React.FC<HabitCardProps> = ({ habit, log, dateISO, index }) => {
  const { user } = useAuth();
  const {
    state,
    todayISO,
    activeTimer,
    setExpandedHabitId,
    updateLog,
    toggleRestDay,
    toggleHabitPublic,
    startTimer,
    pauseResumeTimer,
    extendTimer,
    finishTimer,
    cancelTimer,
  } = useCadence();

  const isExpanded = state.expandedHabitId === habit.id;
  const isSettled = log.completed || log.rest;
  const isManor = state.theme === 'manor';
  const useManorVocab = isManor && state.manorVocab !== false;
  const isTiming = activeTimer.habitId === habit.id;
  const momentum = computeHabitMomentum(habit, state.logs, dateISO, todayISO);
  const bestVelocity = computeBestVelocity(habit, state.logs, todayISO);
  const grace = getWeeklyGraceUsage(habit, state.logs, dateISO);

  // Hold-to-complete state for 'ritual' archetype
  const [holding, setHolding] = useState(false);
  const holdTimeoutRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);

  // Quantified scrub track ref
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (holdTimeoutRef.current) window.clearTimeout(holdTimeoutRef.current);
    };
  }, []);

  const completeRitual = () => {
    updateLog(dateISO, habit.id, (prev) => ({
      ...prev,
      completed: true,
      value: 1,
      rest: false,
    }));
  };

  const undoRitual = () => {
    updateLog(dateISO, habit.id, (prev) => ({
      ...prev,
      completed: false,
      value: 0,
    }));
  };

  const handleRitualPointerDown = () => {
    holdCompletedRef.current = false;
    setHolding(true);
    holdTimeoutRef.current = window.setTimeout(() => {
      holdCompletedRef.current = true;
      setHolding(false);
      completeRitual();
    }, 420);
  };

  const handleRitualPointerCancel = () => {
    setHolding(false);
    if (holdTimeoutRef.current) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
  };

  const handleRitualClick = () => {
    if (!holdCompletedRef.current) {
      completeRitual();
    }
    holdCompletedRef.current = false;
  };

  const updateQuantifiedFromClientX = (clientX: number) => {
    const el = scrubRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1.2, (clientX - rect.left) / rect.width));
    const step = habit.step || 1;
    const raw = ratio * habit.target;
    const snapped = Math.max(0, Math.round(raw / step) * step);
    const val = Number(snapped.toFixed(2));
    updateLog(dateISO, habit.id, (prev) => ({
      ...prev,
      value: val,
      completed: val >= habit.target,
      rest: false,
    }));
  };

  const handleStep = (delta: number) => {
    updateLog(dateISO, habit.id, (prev) => {
      const nextVal = Math.max(0, Number((prev.value + delta).toFixed(2)));
      return {
        ...prev,
        value: nextVal,
        completed: nextVal >= habit.target,
        rest: false,
      };
    });
  };

  let qPct = 0;
  let overflowBonus = false;
  if (habit.archetype === 'quantified') {
    qPct = Math.min(100, Math.round((log.value / Math.max(0.01, habit.target)) * 100));
    overflowBonus = log.value > habit.target;
  }

  // 14-day spark dots
  const sparkDots = Array.from({ length: 14 }, (_, idx) => {
    const offset = idx - 13;
    const d = addDays(dateISO, offset);
    const l = state.logs[d]?.[habit.id];
    let cls = 'bg-light-surface-well dark:bg-dark-surface-well';
    if (l?.rest) cls = 'border border-light-calm dark:border-dark-calm bg-transparent';
    else if (l && (l.completed || (habit.archetype === 'restraint' && l.intact && !l.slipped && d < todayISO))) {
      cls = 'bg-light-signal dark:bg-dark-signal';
    } else if (l && l.value > 0) {
      cls = 'bg-light-signal/40 dark:bg-dark-signal/40';
    }
    return { date: d, cls };
  });

  const renderControl = () => {
    if (log.rest) {
      return (
        <button
          type="button"
          onClick={() => toggleRestDay(dateISO, habit.id)}
          title="Rest Day (click to remove)"
          aria-label={`Remove Rest Day for ${habit.name}`}
          className="w-10 h-10 rounded-full border-2 border-light-calm dark:border-dark-calm flex items-center justify-center text-light-calm dark:text-dark-calm transition-transform active:scale-95"
        >
          <Shield className="w-4 h-4 stroke-[1.75]" />
        </button>
      );
    }

    if (habit.archetype === 'ritual') {
      if (log.completed) {
        return (
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={undoRitual}
            aria-label={`Undo ${habit.name}`}
            className="w-10 h-10 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-xs"
          >
            <Check className="w-4 h-4 stroke-[2.2]" />
          </motion.button>
        );
      }
      return (
        <button
          type="button"
          onPointerDown={handleRitualPointerDown}
          onPointerUp={handleRitualPointerCancel}
          onPointerLeave={handleRitualPointerCancel}
          onClick={handleRitualClick}
          title="Hold 420ms or tap to complete"
          aria-label={`Complete ${habit.name}`}
          className="relative w-10 h-10 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center overflow-hidden transition-transform active:scale-90"
        >
          <span
            className={`absolute inset-0 rounded-full bg-light-signal/30 dark:bg-dark-signal/35 transition-transform duration-[420ms] ease-out pointer-events-none ${
              holding ? 'scale-100' : 'scale-0'
            }`}
          />
          <span className="relative z-10 w-2.5 h-2.5 rounded-full border border-light-ink-secondary dark:border-dark-ink-secondary" />
        </button>
      );
    }

    if (habit.archetype === 'quantified') {
      return (
        <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums px-sm py-xs rounded-full bg-light-surface-well/70 dark:bg-dark-surface-well/70">
          {Math.min(999, Math.round((log.value / Math.max(0.01, habit.target)) * 100))}%
        </span>
      );
    }

    if (habit.archetype === 'timed') {
      if (log.completed) {
        return (
          <button
            type="button"
            onClick={() =>
              updateLog(dateISO, habit.id, (prev) => ({
                ...prev,
                completed: false,
                value: 0,
              }))
            }
            aria-label={`Reset timer completion for ${habit.name}`}
            className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-mono text-mono-sm transition-transform active:scale-95"
          >
            {habit.target}m ✓
          </button>
        );
      }
      return (
        <button
          type="button"
          onClick={() => (isTiming ? pauseResumeTimer() : startTimer(habit))}
          className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-sm hover:border-light-primary dark:hover:border-dark-signal transition-colors"
        >
          {isTiming ? (
            <span>{activeTimer.running ? 'Active' : 'Paused'}</span>
          ) : (
            <>
              <span>{habit.target}m</span>
              <Play className="w-3 h-3 fill-current" />
            </>
          )}
        </button>
      );
    }

    if (habit.archetype === 'restraint') {
      if (log.completed) {
        return (
          <button
            type="button"
            onClick={() =>
              updateLog(dateISO, habit.id, (prev) => ({
                ...prev,
                completed: false,
                intact: true,
                slipped: false,
              }))
            }
            className="px-md py-xs rounded-full bg-light-calm/15 dark:bg-dark-calm/20 text-light-calm dark:text-dark-calm font-label text-label-sm"
          >
            Affirmed ✓
          </button>
        );
      }
      if (log.slipped) {
        return (
          <button
            type="button"
            onClick={() =>
              updateLog(dateISO, habit.id, (prev) => ({
                ...prev,
                completed: true,
                slipped: false,
                intact: true,
                trigger: null,
              }))
            }
            className="px-md py-xs rounded-full bg-light-caution/15 dark:bg-dark-caution/20 text-tertiary-40 dark:text-dark-caution font-label text-label-sm"
          >
            Slip logged
          </button>
        );
      }
      return (
        <div className="flex items-center gap-xs">
          <button
            type="button"
            onClick={() =>
              updateLog(dateISO, habit.id, (prev) => ({
                ...prev,
                completed: true,
                slipped: false,
                intact: true,
                rest: false,
              }))
            }
            className="px-sm py-xs rounded-full bg-light-calm/15 dark:bg-dark-calm/20 text-light-calm dark:text-dark-calm font-label text-label-sm hover:opacity-85 transition-opacity"
          >
            Intact
          </button>
          <button
            type="button"
            onClick={() =>
              updateLog(dateISO, habit.id, (prev) => ({
                ...prev,
                slipped: true,
                completed: false,
                intact: false,
                rest: false,
              }))
            }
            className="px-sm py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well text-light-on-surface-well dark:text-dark-on-surface-well font-label text-label-sm hover:opacity-85 transition-opacity"
          >
            Slip
          </button>
        </div>
      );
    }

    return null;
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: isSettled && !isExpanded ? 0.72 : 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{
        duration: 0.28,
        delay: Math.min(index * 0.035, 0.24),
        ease: [0.22, 1, 0.36, 1],
      }}
      className={`relative overflow-hidden rounded-lg bg-light-surface-card dark:bg-dark-surface-card border transition-colors ${
        isTiming
          ? 'timer-breathing border-2'
          : isSettled && isManor
          ? 'manor-settled border-light-outline dark:border-dark-outline'
          : 'border-light-outline dark:border-dark-outline hover:border-light-ink-muted/60 dark:hover:border-dark-ink-muted/60'
      }`}
    >
      {/* Quantified Liquid Fill */}
      {habit.archetype === 'quantified' && !log.rest && (
        <div
          className="manor-scrub-fill absolute inset-y-0 left-0 bg-light-signal/10 dark:bg-dark-signal/15 pointer-events-none transition-all duration-150"
          style={{ width: `${qPct}%` }}
        />
      )}

      <div className="relative z-10 p-xl flex flex-col gap-md">
        {/* Top Row */}
        <div className="flex items-start justify-between gap-md">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setExpandedHabitId(habit.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setExpandedHabitId(habit.id);
              }
            }}
            aria-expanded={isExpanded}
            className="flex-1 min-w-0 cursor-pointer text-left focus:outline-none"
          >
            <div className="flex items-center flex-wrap gap-sm mb-xs">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                {habit.archetype}
              </span>
              {log.rest && (
                <span className="px-sm py-0.5 rounded-full bg-light-calm/15 dark:bg-dark-calm/20 text-light-calm dark:text-dark-calm font-label text-label-sm">
                  {useManorVocab ? 'Sanctuary' : 'Rest Day'}
                </span>
              )}
              {overflowBonus && !log.rest && (
                <span className="px-sm py-0.5 rounded-full bg-light-signal/15 dark:bg-dark-signal/20 text-light-primary dark:text-dark-signal font-mono text-mono-sm">
                  +Overflow
                </span>
              )}
              {log.friction && !isExpanded && (
                <span className="font-label text-label-sm text-light-ink-muted dark:text-dark-ink-muted">
                  · {log.friction}
                </span>
              )}
            </div>
            <h3
              className={`font-title text-title-sm text-light-on-surface-card dark:text-dark-on-surface-card ${
                log.completed && habit.archetype === 'ritual'
                  ? 'line-through decoration-light-ink-muted dark:decoration-dark-ink-muted'
                  : ''
              }`}
            >
              {habit.name}
            </h3>
            <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary mt-xs">
              {habit.cue}
            </p>
          </div>

          {/* Right Archetype Control + Momentum Score */}
          <div className="flex-shrink-0 flex flex-col items-end gap-xs">
            {renderControl()}
            <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
              {momentum.toFixed(1)}
            </span>
          </div>
        </div>

        {/* Quantified Direct Scrub Bar & Steppers */}
        {habit.archetype === 'quantified' && !log.rest && (
          <div className="flex items-center justify-between gap-md pt-xs">
            <div
              ref={scrubRef}
              onPointerDown={(e) => {
                draggingRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                updateQuantifiedFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (draggingRef.current) updateQuantifiedFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
              className="flex-1 min-w-0 h-7 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline relative cursor-ew-resize select-none flex items-center px-md touch-none"
            >
              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums pointer-events-none">
                {log.value} / {habit.target} {habit.unit}
              </span>
            </div>
            <div className="flex items-center gap-xs">
              <button
                type="button"
                onClick={() => handleStep(-(habit.step || 1))}
                aria-label={`Decrease ${habit.name}`}
                className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-md flex items-center justify-center hover:bg-light-surface dark:hover:bg-dark-surface active:scale-95 transition-transform"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => handleStep(habit.step || 1)}
                aria-label={`Increase ${habit.name}`}
                className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-md flex items-center justify-center hover:bg-light-surface dark:hover:bg-dark-surface active:scale-95 transition-transform"
              >
                +
              </button>
            </div>
          </div>
        )}

        {/* Timed Live Ambient Timer Panel */}
        <AnimatePresence initial={false}>
          {habit.archetype === 'timed' && isTiming && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="p-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-col gap-sm">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm uppercase text-light-primary dark:text-dark-signal">
                    Live Ambient Session
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {formatSeconds(activeTimer.remainingSec)}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-light-surface-card dark:bg-dark-surface-card overflow-hidden">
                  <div
                    className="h-full bg-light-signal dark:bg-dark-signal transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        ((activeTimer.totalSec - activeTimer.remainingSec) /
                          Math.max(1, activeTimer.totalSec)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-sm pt-xs flex-wrap">
                  <button
                    type="button"
                    onClick={cancelTimer}
                    className="inline-flex items-center gap-xs text-light-ink-secondary dark:text-dark-ink-secondary font-label text-label-sm hover:text-light-on-surface dark:hover:text-dark-on-surface"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                  <div className="flex items-center gap-xs">
                    <button
                      type="button"
                      onClick={() => extendTimer(5)}
                      className="px-sm py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-mono text-mono-sm"
                    >
                      +5m
                    </button>
                    <button
                      type="button"
                      onClick={pauseResumeTimer}
                      className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm"
                    >
                      {activeTimer.running ? (
                        <>
                          <Pause className="w-3 h-3" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => finishTimer(habit.id)}
                      className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                    >
                      Finish
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Restraint Slip Trigger Reflection */}
        <AnimatePresence initial={false}>
          {habit.archetype === 'restraint' && log.slipped && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="p-md rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-col gap-sm">
                <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                  Gentle slip logged — what triggered it?
                </span>
                <div className="flex flex-wrap gap-xs">
                  {TRIGGERS.map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      onClick={() =>
                        updateLog(dateISO, habit.id, (prev) => ({
                          ...prev,
                          trigger: prev.trigger === tr ? null : tr,
                        }))
                      }
                      className={`px-md py-xs rounded-full font-label text-label-sm border transition-colors ${
                        log.trigger === tr
                          ? 'bg-light-caution/20 dark:bg-dark-caution/20 border-light-caution dark:border-dark-caution text-light-on-surface dark:text-dark-on-surface'
                          : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary'
                      }`}
                    >
                      {tr}
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline Expansion Panel */}
        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="pt-md border-t border-light-outline dark:border-dark-outline flex flex-col gap-md">
                <div className="flex items-center justify-between gap-sm flex-wrap">
                  <div className="flex items-center gap-xs" aria-label="14-day history">
                    {sparkDots.map((dot) => (
                      <span
                        key={dot.date}
                        title={dot.date}
                        className={`w-2.5 h-2.5 rounded-full ${dot.cls}`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-md">
                    <span className="font-mono text-mono-sm text-light-calm dark:text-dark-calm tabular-nums">
                      {grace.remaining}/{grace.allowed} grace
                    </span>
                    <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
                      Best {bestVelocity.toFixed(1)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-sm flex-wrap">
                  <span className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                    Perceived Friction
                  </span>
                  <div className="flex items-center gap-xs">
                    {FRICTIONS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() =>
                          updateLog(dateISO, habit.id, (prev) => ({
                            ...prev,
                            friction: prev.friction === f ? null : f,
                          }))
                        }
                        className={`px-md py-xs rounded-full font-label text-label-sm border transition-colors ${
                          log.friction === f
                            ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                            : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-xs">
                  <div className="flex items-center gap-xs">
                    <input
                      type="text"
                      value={log.note || ''}
                      onChange={(e) => {
                        const text = e.target.value;
                        updateLog(dateISO, habit.id, (prev) => ({
                          ...prev,
                          note: text,
                        }));
                      }}
                      placeholder="Add a quiet reflection note..."
                      className="flex-1 min-w-0 px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
                    />
                  </div>
                  {Boolean(user) && (log.note || '').trim().length > 0 && (
                    <div className="flex items-center justify-between gap-sm px-xs">
                      <span className="font-label text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary">
                        Note visibility
                      </span>
                      <VisibilityPill
                        compact
                        isPublic={Boolean(log.notePublic)}
                        labelPrefix="Reflection note"
                        onChange={(nextPublic) =>
                          updateLog(dateISO, habit.id, (prev) => ({
                            ...prev,
                            notePublic: nextPublic,
                          }))
                        }
                      />
                    </div>
                  )}
                </div>

                {Boolean(user) && (
                  <div className="flex items-center justify-between gap-sm pt-xs border-t border-light-outline/60 dark:border-dark-outline/60">
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                        Share Ritual
                      </span>
                      <span className="font-body text-[11px] text-light-ink-muted dark:text-dark-ink-muted">
                        {habit.isPublic
                          ? 'Visible on your partner profile'
                          : 'Private to you only'}
                      </span>
                    </div>
                    <VisibilityPill
                      compact
                      isPublic={Boolean(habit.isPublic)}
                      labelPrefix="Ritual"
                      onChange={() => toggleHabitPublic(habit.id)}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-sm flex-wrap">
                  <button
                    type="button"
                    onClick={() => toggleRestDay(dateISO, habit.id)}
                    className={`font-label text-label-sm hover:underline ${
                      log.rest
                        ? 'text-light-calm dark:text-dark-calm'
                        : 'text-light-ink-secondary dark:text-dark-ink-secondary'
                    }`}
                  >
                    {log.rest ? 'Remove Rest Day' : 'Mark as Rest Day (freeze momentum)'}
                  </button>
                  <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                    {momentum.toFixed(1)}%
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
};
