import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Shield, Sparkles, UserPlus, Check, X } from 'lucide-react';
import { CircadianWindow, PhaseFilter } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';
import {
  addDays,
  formatDateEditorial,
  getCircadianGreetingLabel,
  getDayLetter,
  getDayOfMonth,
} from '../engine/dateUtils';
import {
  computeCompositeMomentum,
  computeHabitMomentum,
  getDayIntensity,
  isHabitSettledForDay,
} from '../engine/momentum';
import { HabitCard } from './HabitCard';
import { ThemePicker } from './ThemePicker';
import { CloudSyncSection } from './CloudSyncSection';
import { PartnerHeaderRing } from './PartnerHeaderRing';
import { PartnerProfileModal } from './PartnerProfileModal';
import { getThemeMeta } from '../engine/themes';
import {
  getNotificationPermission,
  requestNotificationPermission,
  syncHabitReminders,
} from '../lib/notifications';

interface TodayViewProps {
  onOpenComposer: () => void;
  onOpenPeers: () => void;
}

const PHASES: PhaseFilter[] = ['All', 'Morning', 'Midday', 'Evening', 'Anytime'];
const WINDOWS: CircadianWindow[] = ['Morning', 'Midday', 'Evening', 'Anytime'];

export const TodayView: React.FC<TodayViewProps> = ({ onOpenComposer, onOpenPeers }) => {
  const { user } = useAuth();
  const {
    state,
    todayISO,
    syncStatus,
    syncConflict,
    resolveSyncConflict,
    setSelectedDate,
    setPhaseFilter,
    toggleHideSettled,
    toggleWireframeMode,
    toggleManorVocab,
    getDayLog,
    toggleGlobalRestDay,
    simulateDayState,
    resetSeedData,
    clearSeedData,
    loadStarterPack,
  } = useCadence();
  const {
    incomingRequests,
    unreadOfflineNudges,
    pendingInvite,
    confirmPendingInvite,
    dismissPendingInvite,
    acceptRequest,
    removeLink,
    acknowledgeAllUnread,
  } = usePeers();

  const [showMomentumPopover, setShowMomentumPopover] = useState(false);
  const [showStudioPopover, setShowStudioPopover] = useState(false);
  const [profilePeerId, setProfilePeerId] = useState<string | null>(null);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [notifPerm, setNotifPerm] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const ribbonRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    getNotificationPermission().then(setNotifPerm).catch(() => {});
  }, []);

  useEffect(() => {
    if (ribbonRef.current) {
      ribbonRef.current.scrollLeft = ribbonRef.current.scrollWidth;
    }
  }, []);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((cur) => (cur === msg ? null : cur));
    }, 3000);
  };

  const dateISO = state.selectedDate || todayISO;
  const isToday = dateISO === todayISO;
  const isManor = state.theme === 'manor';
  const useManorVocab = isManor && state.manorVocab !== false;
  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits]
  );

  const composite = computeCompositeMomentum(activeHabits, state.logs, dateISO, todayISO);
  const dayIntensity = getDayIntensity(activeHabits, state.logs, dateISO, todayISO);
  const radius = 19;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - composite.score / 100);
  const glowClass = isManor && composite.score >= 80 ? 'candle-glow' : '';

  const ribbonDays = useMemo(() => {
    return Array.from({ length: 14 }, (_, idx) => addDays(todayISO, idx - 13));
  }, [todayISO]);

  const visibleWindows = state.phaseFilter === 'All' ? WINDOWS : [state.phaseFilter];

  const allSettledToday =
    activeHabits.length > 0 &&
    activeHabits.every((h) => isHabitSettledForDay(h, getDayLog(dateISO, h.id), isToday));

  return (
    <div className="w-full max-w-[760px] mx-auto px-lg sm:px-xl pt-xl pb-[120px] flex flex-col gap-xl overflow-x-clip">
      {/* 1. Header & Composite Momentum Ring */}
      <header className="flex items-start justify-between gap-sm sm:gap-md relative min-w-0">
        <div className="flex flex-col gap-xs min-w-0 flex-1">
          <div className="flex items-center flex-wrap gap-x-sm gap-y-0.5">
            <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary tracking-wider">
              {isToday ? (useManorVocab ? 'Midnight Study' : getCircadianGreetingLabel()) : 'Archive View'}
            </span>
            <span className="w-1 h-1 rounded-full bg-light-ink-muted dark:bg-dark-ink-muted" />
            <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
              {dateISO}
            </span>
          </div>
          <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface">
            {formatDateEditorial(dateISO)}
          </h1>
        </div>

        <div className="flex items-center gap-xs sm:gap-sm flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowStudioPopover((v) => !v);
              setShowMomentumPopover(false);
            }}
            className="inline-flex items-center gap-xs px-sm sm:px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-on-surface-well dark:text-dark-on-surface-well transition-colors hover:border-light-ink-muted dark:hover:border-dark-ink-muted"
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/20"
              style={{
                backgroundColor:
                  syncStatus === 'conflict' || syncStatus === 'offline' || syncStatus === 'error'
                    ? '#D97706'
                    : syncStatus === 'synced'
                    ? getThemeMeta(state.theme).calmHex
                    : getThemeMeta(state.theme).signalHex,
              }}
            />
            <span>Studio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMomentumPopover((v) => !v);
              setShowStudioPopover(false);
            }}
            aria-label={`Composite ${useManorVocab ? 'Devotion' : 'Momentum'} Score`}
            className="flex items-center gap-xs sm:gap-sm px-sm sm:px-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline hover:border-light-ink-muted dark:hover:border-dark-ink-muted transition-colors"
          >
            <svg className={`w-8 h-8 sm:w-10 sm:h-10 -rotate-90 ${glowClass}`} viewBox="0 0 46 46" aria-hidden="true">
              <defs>
                <linearGradient id="manorRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#7A1224" />
                  <stop offset="100%" stopColor="#E02E4A" />
                </linearGradient>
              </defs>
              <circle
                cx="23"
                cy="23"
                r={radius}
                fill="none"
                className="stroke-light-surface-well dark:stroke-dark-surface-well"
                strokeWidth="3.5"
              />
              <motion.circle
                cx="23"
                cy="23"
                r={radius}
                fill="none"
                stroke={isManor ? 'url(#manorRingGrad)' : undefined}
                className={isManor ? undefined : 'stroke-light-signal dark:stroke-dark-signal'}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circ}
                initial={false}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>
            <div className="flex flex-col items-start pr-xs">
              <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tabular-nums leading-none">
                {composite.score.toFixed(1)}
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums leading-tight ${
                  composite.delta >= 0
                    ? 'text-light-calm dark:text-dark-calm'
                    : 'text-tertiary-40 dark:text-dark-caution'
                }`}
              >
                {composite.delta >= 0 ? '+' : ''}
                {composite.delta.toFixed(1)}
              </span>
            </div>
          </button>
        </div>

        {/* Momentum Breakdown Popover */}
        <AnimatePresence>
          {showMomentumPopover && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="absolute right-0 top-16 z-30 w-72 p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-md flex flex-col gap-md"
            >
              <div className="flex items-center justify-between">
                <span className="font-title text-title-sm">
                  {useManorVocab ? 'Devotion Breakdown' : 'Momentum Breakdown'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowMomentumPopover(false)}
                  className="text-light-ink-secondary dark:text-dark-ink-secondary text-body-sm hover:text-light-on-surface dark:hover:text-dark-on-surface"
                >
                  Close
                </button>
              </div>
              <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                Elastic velocity rewards consistency and cushions single missed days without zeroing out.
              </p>
              <div className="flex flex-col gap-xs">
                {activeHabits.slice(0, 6).map((h) => (
                  <div key={h.id} className="flex items-center justify-between text-body-sm">
                    <span className="text-light-on-surface dark:text-dark-on-surface truncate pr-sm">
                      {h.name}
                    </span>
                    <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums">
                      {computeHabitMomentum(h, state.logs, dateISO, todayISO).toFixed(1)}
                    </span>
                  </div>
                ))}
                {!activeHabits.length && (
                  <span className="font-body text-body-sm text-light-ink-muted dark:text-dark-ink-muted">
                    No active rituals yet.
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Prototype Studio Popover */}
        <AnimatePresence>
          {showStudioPopover && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="absolute right-0 top-16 z-30 w-72 max-h-[78vh] overflow-y-auto p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-md flex flex-col gap-md"
            >
              <div className="flex items-center justify-between">
                <span className="font-title text-title-sm">Prototype Studio</span>
                <button
                  type="button"
                  onClick={() => setShowStudioPopover(false)}
                  className="text-light-ink-secondary dark:text-dark-ink-secondary text-body-sm hover:text-light-on-surface dark:hover:text-dark-on-surface"
                >
                  Done
                </button>
              </div>

              <CloudSyncSection onFlashNotice={flashNotice} />

              <button
                type="button"
                onClick={async () => {
                  const ok = await requestNotificationPermission();
                  setNotifPerm(ok ? 'granted' : 'denied');
                  if (ok) {
                    await syncHabitReminders(state.habits);
                    flashNotice('Notifications enabled for reminders, timers & pulses.');
                  } else {
                    flashNotice('Notifications blocked in device settings.');
                  }
                }}
                className="w-full text-left px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm flex items-center justify-between"
              >
                <span>Alerts & Reminders</span>
                <span
                  className={`font-mono text-mono-sm ${
                    notifPerm === 'granted'
                      ? 'text-light-calm dark:text-dark-calm'
                      : 'text-light-primary dark:text-dark-signal'
                  }`}
                >
                  {notifPerm === 'granted' ? 'Enabled' : notifPerm === 'denied' ? 'Blocked' : 'Enable'}
                </span>
              </button>

              <ThemePicker compact />

              {isManor && (
                <button
                  type="button"
                  onClick={toggleManorVocab}
                  className="w-full text-left px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well font-body text-body-sm flex items-center justify-between"
                >
                  <span>Gothic Vocabulary</span>
                  <span className="font-mono text-mono-sm text-light-calm dark:text-dark-calm">
                    {state.manorVocab !== false ? 'Vows / Devotion' : 'Standard'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleWireframeMode}
                className="w-full text-left px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well font-body text-body-sm flex items-center justify-between"
              >
                <span>Wireframe Blueprint</span>
                <span className="font-mono text-mono-sm text-light-calm dark:text-dark-calm">
                  {state.wireframeMode ? 'On' : 'Off'}
                </span>
              </button>

              {activeHabits.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    toggleGlobalRestDay(dateISO);
                    setShowStudioPopover(false);
                  }}
                  className="w-full text-left px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well font-body text-body-sm flex items-center justify-between"
                >
                  <span>Day Recovery Shield</span>
                  <span className="font-mono text-mono-sm text-light-calm dark:text-dark-calm">
                    {dayIntensity.allRest ? 'Active' : 'Off'}
                  </span>
                </button>
              )}

              <div className="flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary">
                  Simulate Day State
                </span>
                {[
                  { id: 'midday' as const, label: 'Mid-Day Active (Default)' },
                  { id: 'complete' as const, label: 'All Complete (Calm Peak)' },
                  { id: 'fresh' as const, label: 'Morning Fresh (0% Logged)' },
                  { id: 'empty' as const, label: 'Empty Onboarding State' },
                ].map((sim) => (
                  <button
                    key={sim.id}
                    type="button"
                    onClick={() => {
                      simulateDayState(sim.id);
                      setShowStudioPopover(false);
                    }}
                    className="text-left px-md py-xs rounded-DEFAULT hover:bg-light-surface-well dark:hover:bg-dark-surface-well text-body-sm transition-colors"
                  >
                    {sim.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-xs pt-xs">
                <button
                  type="button"
                  onClick={() => {
                    clearSeedData();
                    setShowStudioPopover(false);
                    flashNotice('All seed data removed.');
                  }}
                  className="w-full px-md py-sm rounded-md border border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary font-label text-label-md text-center hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-well dark:hover:bg-dark-surface-well transition-colors"
                >
                  Remove Seed Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetSeedData();
                    setShowStudioPopover(false);
                    flashNotice('90-day seed data restored.');
                  }}
                  className="w-full px-md py-sm rounded-md border border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-signal font-label text-label-md text-center hover:bg-light-surface-well dark:hover:bg-dark-surface-well transition-colors"
                >
                  Reset 90-Day Seed Data
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {statusNotice && (
            <div className="fixed inset-x-md top-[max(14px,env(safe-area-inset-top,14px))] z-[60] flex justify-center pointer-events-none">
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="pointer-events-auto max-w-[440px] w-fit px-lg py-xs rounded-2xl bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface font-label text-label-sm shadow-md text-center leading-snug"
              >
                {statusNotice}
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </header>

      {/* Story-Style Left-to-Right Accountability Circle */}
      <PartnerHeaderRing
        onOpenProfile={(peerId) => {
          setShowStudioPopover(false);
          setShowMomentumPopover(false);
          setProfilePeerId(peerId);
        }}
      />

      {/* 2. 14-Day Temporal Ribbon */}
      <section aria-label="14-day temporal horizon" className="flex flex-col gap-sm min-w-0">
        <div
          ref={ribbonRef}
          className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs w-full"
        >
          {ribbonDays.map((dISO) => {
            const isSelected = dISO === dateISO;
            const intensity = getDayIntensity(activeHabits, state.logs, dISO, todayISO);
            let indicator: React.ReactNode;
            if (intensity.allRest) {
              indicator = (
                <span className="w-2.5 h-2.5 rounded-full border-2 border-light-calm dark:border-dark-calm" />
              );
            } else if (intensity.ratio >= 0.85) {
              indicator = (
                <span className="w-2.5 h-2.5 rounded-full bg-light-signal dark:bg-dark-signal" />
              );
            } else if (intensity.ratio > 0) {
              indicator = (
                <span className="w-2.5 h-2.5 rounded-full bg-light-signal/40 dark:bg-dark-signal/40" />
              );
            } else {
              indicator = (
                <span className="w-1.5 h-1.5 rounded-full bg-light-ink-muted/50 dark:bg-dark-ink-muted/50" />
              );
            }

            return (
              <button
                key={dISO}
                type="button"
                onClick={() => setSelectedDate(dISO)}
                className={`flex-shrink-0 w-10 sm:w-11 py-sm rounded-md flex flex-col items-center gap-xs border transition-colors ${
                  isSelected
                    ? 'bg-light-surface-card dark:bg-dark-surface-card border-light-on-surface dark:border-dark-on-surface'
                    : 'bg-transparent border-transparent hover:bg-light-surface-well dark:hover:bg-dark-surface-well'
                }`}
              >
                <span className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                  {getDayLetter(dISO)}
                </span>
                <span
                  className={`font-mono text-mono-sm tabular-nums ${
                    isSelected
                      ? 'text-light-on-surface dark:text-dark-on-surface font-semibold'
                      : 'text-light-ink-secondary dark:text-dark-ink-secondary'
                  }`}
                >
                  {getDayOfMonth(dISO)}
                </span>
                {indicator}
              </button>
            );
          })}
        </div>

        {!isToday && (
          <div className="flex items-center justify-between px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline">
            <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
              Inspecting {formatDateEditorial(dateISO)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(todayISO)}
              className="font-label text-label-md text-light-primary dark:text-dark-signal hover:underline"
            >
              Return to Today
            </button>
          </div>
        )}
      </section>

      {/* 3. Phase Filter & Smart Settling Toggle */}
      <section className="flex items-center justify-between gap-sm min-w-0">
        <div
          role="tablist"
          aria-label="Circadian windows"
          className="flex-1 min-w-0 flex items-center p-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline overflow-x-auto no-scrollbar gap-xs"
        >
          {PHASES.map((phase) => {
            const active = state.phaseFilter === phase;
            return (
              <button
                key={phase}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPhaseFilter(phase)}
                className={`relative px-md py-xs rounded-full font-label text-label-sm whitespace-nowrap transition-colors ${
                  active
                    ? isManor
                      ? 'text-dark-surface'
                      : 'text-light-on-surface dark:text-dark-on-surface'
                    : 'text-light-on-surface-well dark:text-dark-on-surface-well opacity-75 hover:opacity-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="phase-active-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className={`absolute inset-0 rounded-full -z-10 shadow-xs ${
                      isManor
                        ? 'bg-dark-on-surface'
                        : 'bg-light-surface-card dark:bg-dark-surface-card'
                    }`}
                  />
                )}
                <span className="relative z-10">{phase}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={toggleHideSettled}
          className={`flex-shrink-0 px-md py-xs rounded-full border font-label text-label-sm transition-colors ${
            state.hideSettled
              ? 'border-light-on-surface dark:border-dark-on-surface bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface'
              : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface'
          }`}
        >
          {state.hideSettled ? 'Show all' : 'Hide settled'}
        </button>
      </section>

      {/* Pending Invite Link Confirmation */}
      {pendingInvite && (
        <section className="px-lg py-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-md">
          <div className="flex items-start gap-sm min-w-0">
            <UserPlus className="w-4 h-4 text-light-primary dark:text-dark-signal flex-shrink-0 mt-0.5" />
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Partner Invite · {pendingInvite.code}
              </span>
              {!user ? (
                <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                  Sign in via Studio or Peers to connect with this invite link.
                </p>
              ) : pendingInvite.loading ? (
                <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                  Verifying invite…
                </p>
              ) : pendingInvite.error ? (
                <p className="font-body text-body-sm text-tertiary-40 dark:text-dark-caution">
                  {pendingInvite.error}
                </p>
              ) : (
                <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                  Connect with <span className="font-semibold">{pendingInvite.preview?.displayName}</span> for quiet accountability?
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-xs flex-shrink-0">
            {!user ? (
              <button
                type="button"
                onClick={() => setShowStudioPopover(true)}
                className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
              >
                Sign in
              </button>
            ) : pendingInvite.preview ? (
              <button
                type="button"
                disabled={inviteSubmitting}
                onClick={async () => {
                  setInviteSubmitting(true);
                  try {
                    const status = await confirmPendingInvite();
                    flashNotice(
                      status === 'accepted'
                        ? `Connected with ${pendingInvite.preview?.displayName}.`
                        : `Request sent to ${pendingInvite.preview?.displayName}.`
                    );
                  } catch (err) {
                    flashNotice(err instanceof Error ? err.message : 'Unable to send invite.');
                  } finally {
                    setInviteSubmitting(false);
                  }
                }}
                className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50"
              >
                {inviteSubmitting ? 'Sending…' : 'Send Request'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismissPendingInvite}
              aria-label="Dismiss invite"
              className="p-xs rounded-full text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Incoming 1-Tap Partner Approvals */}
      {incomingRequests.map((req) => (
        <section
          key={req.linkId}
          className="px-lg py-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-md flex-wrap"
        >
          <div className="flex items-center gap-sm min-w-0">
            <UserPlus className="w-4 h-4 text-light-primary dark:text-dark-signal flex-shrink-0" />
            <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              <span className="font-semibold">{req.displayName}</span> wants to share daily cadence.
            </span>
          </div>
          <div className="flex items-center gap-xs flex-shrink-0">
            <button
              type="button"
              onClick={() =>
                acceptRequest(req.linkId)
                  .then(() => flashNotice(`Connected with ${req.displayName}.`))
                  .catch((e) => flashNotice(e.message))
              }
              className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() =>
                removeLink(req.linkId)
                  .then(() => flashNotice('Invite declined.'))
                  .catch((e) => flashNotice(e.message))
              }
              className="px-md py-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary"
            >
              Decline
            </button>
          </div>
        </section>
      ))}

      {/* Quiet Offline Pulse Summary ("while you were away") */}
      {unreadOfflineNudges.length > 0 && (
        <section className="px-lg py-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-primary/35 dark:border-dark-signal/35 flex items-center justify-between gap-md">
          <div className="flex items-center gap-sm min-w-0">
            <span className="w-2 h-2 rounded-full bg-light-signal dark:bg-dark-signal flex-shrink-0" />
            <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              {unreadOfflineNudges.length === 1
                ? `${unreadOfflineNudges[0].senderName} sent a quiet pulse while you were away.`
                : `${unreadOfflineNudges.length} quiet pulses received while you were away.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => acknowledgeAllUnread().catch(() => {})}
            className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-on-surface dark:text-dark-on-surface flex-shrink-0"
          >
            <Check className="w-3 h-3 text-light-calm dark:text-dark-calm" />
            <span>Acknowledge</span>
          </button>
        </section>
      )}

      {/* Cloud Merge Prompt (if local custom data collides with existing cloud data) */}
      {syncConflict && (
        <section className="px-lg py-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-md">
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm uppercase tracking-wider text-tertiary-40 dark:text-dark-caution">
              Cloud Sync Choice
            </span>
            <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
              You have {syncConflict.localHabitsCount} local rituals and {syncConflict.cloudHabitsCount} cloud rituals.
            </p>
          </div>
          <div className="flex items-center gap-xs flex-shrink-0">
            <button
              type="button"
              onClick={() => resolveSyncConflict('merge_local')}
              className="px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
            >
              Merge Both
            </button>
            <button
              type="button"
              onClick={() => resolveSyncConflict('use_cloud')}
              className="px-md py-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm"
            >
              Use Cloud
            </button>
          </div>
        </section>
      )}

      {/* Calm Peak / Rest Banner */}
      {dayIntensity.allRest && activeHabits.length > 0 && (
        <section className="px-lg py-md rounded-lg bg-light-calm/10 dark:bg-dark-calm/15 border border-light-calm/30 dark:border-dark-calm/30 flex items-center justify-between gap-md">
          <div className="flex items-center gap-sm">
            <Shield className="w-4 h-4 text-light-calm dark:text-dark-calm flex-shrink-0" />
            <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              {useManorVocab
                ? 'Sanctuary active — devotion is frozen cleanly for this night.'
                : 'Recovery Shield active — momentum is frozen cleanly for this day.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => toggleGlobalRestDay(dateISO)}
            className="font-label text-label-sm text-light-calm dark:text-dark-calm hover:underline flex-shrink-0"
          >
            {useManorVocab ? 'Lift Sanctuary' : 'Lift Shield'}
          </button>
        </section>
      )}

      {/* 4. Empty Onboarding State OR Chronological Rituals */}
      {!activeHabits.length ? (
        <section className="py-3xl px-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col items-center text-center gap-md">
          <div className="w-12 h-12 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary">
            <Plus className="w-5 h-5" />
          </div>
          <h2 className="font-display text-headline-lg">Begin your quiet cadence</h2>
          <p className="font-body text-body-md text-light-ink-secondary dark:text-dark-ink-secondary max-w-xs">
            Add your first ritual, quantified practice, timed focus block, or restraint boundary.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-sm pt-xs">
            <button
              type="button"
              onClick={onOpenComposer}
              className="px-xl py-md rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 transition-opacity"
            >
              Compose First Ritual
            </button>
            <button
              type="button"
              onClick={loadStarterPack}
              className="inline-flex items-center gap-xs px-lg py-md rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-md hover:border-light-ink-muted transition-colors"
            >
              <Sparkles className="w-4 h-4 text-light-primary dark:text-dark-signal" />
              <span>Load Starter Cadence</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-xl">
          {allSettledToday && !dayIntensity.allRest && (
            <div
              className={`px-lg py-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-md ${
                isManor ? 'manor-settled' : ''
              }`}
            >
              <div>
                <span className="font-label text-label-sm uppercase tracking-wider text-light-calm dark:text-dark-calm">
                  Calm Peak
                </span>
                <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                  All rituals for {isToday ? 'today' : formatDateEditorial(dateISO)} are settled.
                </p>
              </div>
              <span className="font-mono text-mono-md text-light-primary dark:text-dark-signal tabular-nums">
                {composite.score.toFixed(1)}
              </span>
            </div>
          )}

          {visibleWindows.map((win) => {
            const winHabits = activeHabits.filter((h) => h.window === win);
            if (!winHabits.length) return null;

            const completedCount = winHabits.filter((h) =>
              isHabitSettledForDay(h, getDayLog(dateISO, h.id), isToday)
            ).length;

            const visibleHabits = state.hideSettled
              ? winHabits.filter((h) => {
                  const l = getDayLog(dateISO, h.id);
                  return !(l.completed || l.rest);
                })
              : winHabits;

            return (
              <section key={win} className="flex flex-col gap-md">
                <div className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-xs">
                  <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                    {win}
                  </h2>
                  <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
                    {completedCount}/{winHabits.length}
                  </span>
                </div>

                {!visibleHabits.length ? (
                  <p className="font-body text-body-sm text-light-ink-muted dark:text-dark-ink-muted py-sm">
                    All {win.toLowerCase()} rituals settled.
                  </p>
                ) : (
                  <div className="flex flex-col gap-md">
                    <AnimatePresence initial={false}>
                      {visibleHabits.map((h, idx) => (
                        <HabitCard
                          key={h.id}
                          habit={h}
                          log={getDayLog(dateISO, h.id)}
                          dateISO={dateISO}
                          index={idx}
                        />
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      <PartnerProfileModal
        open={Boolean(profilePeerId)}
        initialPeerId={profilePeerId}
        onClose={() => setProfilePeerId(null)}
        onOpenPeers={onOpenPeers}
        onFlashNotice={flashNotice}
      />
    </div>
  );
};
