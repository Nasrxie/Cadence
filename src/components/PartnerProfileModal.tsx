import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Globe,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { PartnerPublicFeed, PartnerPublicHabit, PeerMember } from '../types/cadence';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';
import { addDays, formatDateEditorial, formatShortDate } from '../engine/dateUtils';
import { fetchPartnerPublicFeed } from '../lib/peersApi';
import { supabase } from '../lib/supabase';

interface PartnerProfileModalProps {
  open: boolean;
  initialPeerId?: string | null;
  onClose: () => void;
  onOpenPeers?: () => void;
  onFlashNotice?: (msg: string) => void;
}

function renderProgressBadge(h: PartnerPublicHabit): React.ReactNode {
  if (h.rest) {
    return (
      <span className="inline-flex items-center gap-1 px-sm py-0.5 rounded-full bg-light-calm/12 dark:bg-dark-calm/18 text-light-calm dark:text-dark-calm font-label text-label-sm">
        <Shield className="w-3 h-3" />
        Rest
      </span>
    );
  }

  if (h.archetype === 'restraint') {
    if (h.slipped) {
      return (
        <span className="px-sm py-0.5 rounded-full bg-light-caution/15 dark:bg-dark-caution/20 text-tertiary-40 dark:text-dark-caution font-label text-label-sm">
          Slipped
        </span>
      );
    }
    return (
      <span className="px-sm py-0.5 rounded-full bg-light-calm/12 dark:bg-dark-calm/18 text-light-calm dark:text-dark-calm font-label text-label-sm">
        Intact
      </span>
    );
  }

  if (h.archetype === 'quantified') {
    return (
      <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums">
        {h.value} / {h.target} {h.unit}
      </span>
    );
  }

  if (h.completed) {
    return (
      <span className="inline-flex items-center gap-1 px-sm py-0.5 rounded-full bg-light-signal/15 dark:bg-dark-signal/20 text-light-primary dark:text-dark-signal font-label text-label-sm">
        <Check className="w-3 h-3" />
        {h.archetype === 'timed' ? `${h.target}${h.unit || 'm'}` : 'Done'}
      </span>
    );
  }

  if (h.archetype === 'timed') {
    return (
      <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
        0 / {h.target}
        {h.unit || 'm'}
      </span>
    );
  }

  return (
    <span className="px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well text-light-ink-muted dark:text-dark-ink-muted font-label text-label-sm">
      Waiting
    </span>
  );
}

export const PartnerProfileModal: React.FC<PartnerProfileModalProps> = ({
  open,
  initialPeerId,
  onClose,
  onOpenPeers,
  onFlashNotice,
}) => {
  const { state, todayISO } = useCadence();
  const {
    acceptedPeers,
    pulsedPeerId,
    nudgePeer,
    getCooldownRemainingSec,
  } = usePeers();

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(initialPeerId || null);
  const [feed, setFeed] = useState<PartnerPublicFeed>({ habits: [], notes: [] });
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [localToast, setLocalToast] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialPeerId && acceptedPeers.some((p) => p.userId === initialPeerId)) {
      setSelectedPeerId(initialPeerId);
      return;
    }
    if (!selectedPeerId || !acceptedPeers.some((p) => p.userId === selectedPeerId)) {
      setSelectedPeerId(acceptedPeers[0]?.userId || null);
    }
  }, [acceptedPeers, initialPeerId, open, selectedPeerId]);

  const activePeer: PeerMember | null =
    acceptedPeers.find((p) => p.userId === selectedPeerId) || acceptedPeers[0] || null;

  const loadFeed = useCallback(async () => {
    if (!open || !activePeer) return;
    setLoadingFeed(true);
    setFeedError(null);
    try {
      const result = await fetchPartnerPublicFeed(activePeer.userId, todayISO);
      setFeed(result);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Unable to load shared profile');
    } finally {
      setLoadingFeed(false);
    }
  }, [activePeer, open, todayISO]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  // Refresh live work-in-progress whenever partner updates presence, habits, or public notes
  useEffect(() => {
    if (!open || !activePeer || !supabase) return;
    const client = supabase;
    const pid = activePeer.userId;

    const channel = client
      .channel(`partner-profile-feed-${pid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_presence', filter: `user_id=eq.${pid}` },
        () => {
          loadFeed().catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'habits', filter: `user_id=eq.${pid}` },
        () => {
          loadFeed().catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'journal_entries', filter: `user_id=eq.${pid}` },
        () => {
          loadFeed().catch(() => {});
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel).catch(() => {});
    };
  }, [activePeer, loadFeed, open]);

  const notify = (msg: string) => {
    if (onFlashNotice) {
      onFlashNotice(msg);
    } else {
      setLocalToast(msg);
      window.setTimeout(() => {
        setLocalToast((cur) => (cur === msg ? null : cur));
      }, 2800);
    }
  };

  const handleSend = async (kind: 'ping' | 'celebrate') => {
    if (!activePeer || sending) return;
    setSending(true);
    try {
      await nudgePeer(activePeer.userId, kind);
      notify(
        kind === 'celebrate'
          ? `Celebrated ${activePeer.displayName}'s momentum.`
          : `Quiet pulse sent to ${activePeer.displayName}.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send pulse.');
    } finally {
      setSending(false);
    }
  };

  const isManor = state.theme === 'manor';
  const last7Dates = Array.from({ length: 7 }, (_, i) => addDays(todayISO, i - 6));

  const modalContent = (
    <AnimatePresence>
      {open && activePeer && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] bg-light-on-surface/35 dark:bg-dark-surface/70 backdrop-blur-sm flex items-end sm:items-center justify-center pt-[max(16px,env(safe-area-inset-top,16px))] px-0 sm:p-lg"
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] max-h-[calc(100dvh-20px-env(safe-area-inset-top,0px))] sm:max-h-[86dvh] overflow-y-auto px-xl pt-xl pb-[calc(40px+env(safe-area-inset-bottom,20px))] sm:p-2xl rounded-t-xl sm:rounded-xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-lg shadow-xl"
          >
            {localToast && (
              <div className="px-md py-xs rounded-full bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface font-label text-label-sm self-center">
                {localToast}
              </div>
            )}

            {/* Multi-Partner Switcher */}
            {acceptedPeers.length > 1 && (
              <div className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs">
                {acceptedPeers.map((p) => {
                  const selected = p.userId === activePeer.userId;
                  return (
                    <button
                      key={p.linkId}
                      type="button"
                      onClick={() => setSelectedPeerId(p.userId)}
                      className={`px-md py-xs rounded-full font-label text-label-sm whitespace-nowrap border transition-colors ${
                        selected
                          ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                          : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary'
                      }`}
                    >
                      {p.displayName}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Profile Header with Ring */}
            {(() => {
              const tp = activePeer.todayPresence;
              const isResting = Boolean(tp?.isRestDay);
              const score = tp ? Math.max(0, Math.min(100, tp.compositeScore)) : 0;
              const radius = 23;
              const circ = 2 * Math.PI * radius;
              const dashOffset = circ * (1 - score / 100);
              const initial = activePeer.displayName.trim().charAt(0).toUpperCase() || 'P';
              const isPulsingNow = pulsedPeerId === activePeer.userId;
              const cooldownSec = getCooldownRemainingSec(activePeer.userId);

              return (
                <>
                  <div className="flex items-start justify-between gap-md">
                    <div className="flex items-center gap-md min-w-0">
                      <div className="relative w-14 h-14 flex items-center justify-center flex-shrink-0">
                        {isPulsingNow && (
                          <motion.span
                            initial={{ scale: 0.95, opacity: 0.7 }}
                            animate={{ scale: 1.45, opacity: 0 }}
                            transition={{ duration: 1.2, repeat: 2 }}
                            className="absolute inset-0 rounded-full border-2 border-light-signal dark:border-dark-signal pointer-events-none"
                          />
                        )}
                        <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
                          {isResting ? (
                            <circle
                              cx="28"
                              cy="28"
                              r={radius}
                              fill="none"
                              className="stroke-light-calm dark:stroke-dark-calm"
                              strokeWidth="3"
                              strokeDasharray="4 3.5"
                              strokeLinecap="round"
                            />
                          ) : (
                            <>
                              <circle
                                cx="28"
                                cy="28"
                                r={radius}
                                fill="none"
                                className="stroke-light-surface-well dark:stroke-dark-surface-well"
                                strokeWidth="3.5"
                              />
                              <motion.circle
                                cx="28"
                                cy="28"
                                r={radius}
                                fill="none"
                                className={
                                  isManor
                                    ? 'stroke-dark-signal'
                                    : 'stroke-light-signal dark:stroke-dark-signal'
                                }
                                strokeWidth="3.5"
                                strokeLinecap="round"
                                strokeDasharray={circ}
                                initial={false}
                                animate={{ strokeDashoffset: dashOffset }}
                                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                              />
                            </>
                          )}
                        </svg>
                        <span
                          className={`absolute inset-0 flex items-center justify-center font-display text-headline-md ${
                            isResting
                              ? 'text-light-calm dark:text-dark-calm'
                              : 'text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {initial}
                        </span>
                      </div>

                      <div className="min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center gap-xs flex-wrap">
                          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {activePeer.displayName}
                          </h2>
                          {activePeer.inviteCode && (
                            <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted">
                              {activePeer.inviteCode}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-sm flex-wrap text-body-sm">
                          {isResting ? (
                            <span className="inline-flex items-center gap-xs text-light-calm dark:text-dark-calm font-medium">
                              <Shield className="w-3.5 h-3.5" />
                              Rest Day active
                            </span>
                          ) : tp ? (
                            <>
                              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                                {tp.compositeScore.toFixed(1)}
                              </span>
                              <span
                                className={`font-mono text-mono-sm tabular-nums ${
                                  tp.compositeDelta >= 0
                                    ? 'text-light-calm dark:text-dark-calm'
                                    : 'text-tertiary-40 dark:text-dark-caution'
                                }`}
                              >
                                {tp.compositeDelta >= 0 ? '+' : ''}
                                {tp.compositeDelta.toFixed(1)}
                              </span>
                              {tp.totalCount > 0 && (
                                <span className="text-light-ink-secondary dark:text-dark-ink-secondary">
                                  · {tp.settledCount}/{tp.totalCount} settled today
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-light-ink-muted dark:text-dark-ink-muted">
                              No check-in synced yet today
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-xs flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => loadFeed()}
                        aria-label="Refresh partner profile"
                        className="w-9 h-9 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingFeed ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close partner profile"
                        className="w-9 h-9 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* 7-Day Rhythm + Instant Pulse Controls */}
                  <div className="p-md rounded-lg bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex items-center justify-between gap-sm flex-wrap">
                    <div className="flex items-center gap-xs">
                      <span className="font-label text-[10px] uppercase tracking-wider text-light-ink-muted dark:text-dark-ink-muted mr-xs">
                        7D
                      </span>
                      {last7Dates.map((dISO) => {
                        const day = activePeer.recentPresence.find((p) => p.dateISO === dISO);
                        let dotCls = 'bg-light-ink-muted/25 dark:bg-dark-ink-muted/25';
                        if (day?.isRestDay) {
                          dotCls = 'border border-light-calm dark:border-dark-calm bg-transparent';
                        } else if (day && day.totalCount > 0 && day.settledCount >= day.totalCount) {
                          dotCls = 'bg-light-signal dark:bg-dark-signal';
                        } else if (day && (day.settledCount > 0 || day.compositeScore > 0)) {
                          dotCls = 'bg-light-signal/45 dark:bg-dark-signal/45';
                        }
                        return (
                          <span
                            key={dISO}
                            title={`${formatShortDate(dISO)}${day ? `: ${day.compositeScore.toFixed(1)}` : ''}`}
                            className={`w-2.5 h-2.5 rounded-full ${dotCls}`}
                          />
                        );
                      })}
                    </div>

                    {isResting ? (
                      <span className="inline-flex items-center gap-xs font-body text-body-sm text-light-calm dark:text-dark-calm">
                        <Shield className="w-3.5 h-3.5" />
                        Pulses paused during Rest Day
                      </span>
                    ) : (
                      <div className="flex items-center gap-xs">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          disabled={sending || cooldownSec > 0}
                          onClick={() => handleSend('ping')}
                          className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          <span>
                            {cooldownSec > 0 ? `Sent (${Math.ceil(cooldownSec / 60)}m)` : 'Quiet Pulse'}
                          </span>
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          disabled={sending || cooldownSec > 0}
                          onClick={() => handleSend('celebrate')}
                          className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-on-surface dark:text-dark-on-surface disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3 text-light-primary dark:text-dark-signal" />
                          <span>Celebrate</span>
                        </motion.button>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {feedError && (
              <div className="px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-tertiary-40/40 dark:border-dark-caution/40 font-body text-body-sm text-tertiary-40 dark:text-dark-caution">
                {feedError}
              </div>
            )}

            {/* Public Rituals & Live Work-In-Progress */}
            <section className="flex flex-col gap-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary flex items-center gap-xs">
                  <Globe className="w-3.5 h-3.5 text-light-calm dark:text-dark-calm" />
                  Public Rituals & Progress
                </span>
                <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                  {feed.habits.length} shared
                </span>
              </div>

              {loadingFeed && feed.habits.length === 0 ? (
                <div className="p-lg rounded-md bg-light-surface-well dark:bg-dark-surface-well font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                  Loading shared rituals…
                </div>
              ) : feed.habits.length === 0 ? (
                <div className="p-lg rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                  {activePeer.displayName} keeps their rituals private — only their momentum ring is shared.
                </div>
              ) : (
                <div className="flex flex-col gap-sm">
                  {feed.habits.map((h) => {
                    const pct =
                      h.archetype === 'quantified'
                        ? Math.min(100, Math.round((h.value / Math.max(0.01, h.target)) * 100))
                        : h.completed
                        ? 100
                        : 0;

                    return (
                      <article
                        key={h.id}
                        className="p-md rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-col gap-xs"
                      >
                        <div className="flex items-start justify-between gap-sm">
                          <div className="min-w-0 flex flex-col gap-0.5">
                            <div className="flex items-center gap-xs flex-wrap">
                              <span className="font-label text-[10px] uppercase tracking-wider text-light-ink-muted dark:text-dark-ink-muted">
                                {h.window} · {h.archetype}
                              </span>
                              {h.friction && (
                                <span className="px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-label text-[10px] text-light-ink-secondary dark:text-dark-ink-secondary">
                                  {h.friction}
                                </span>
                              )}
                            </div>
                            <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                              {h.name}
                            </h3>
                            {h.cue && (
                              <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary truncate">
                                {h.cue}
                              </p>
                            )}
                          </div>
                          <div className="flex-shrink-0">{renderProgressBadge(h)}</div>
                        </div>

                        {h.archetype === 'quantified' && !h.rest && (
                          <div className="w-full h-1.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well overflow-hidden mt-xs">
                            <motion.div
                              initial={false}
                              animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                              className="h-full rounded-full bg-light-signal dark:bg-dark-signal"
                            />
                          </div>
                        )}

                        {h.note && (
                          <p className="mt-xs pt-xs border-t border-light-outline dark:border-dark-outline font-body text-body-sm text-light-on-surface dark:text-dark-on-surface italic">
                            “{h.note}”
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Shared Journal Notes */}
            {feed.notes.length > 0 && (
              <section className="flex flex-col gap-sm">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                    Shared Notes
                  </span>
                  <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                    {feed.notes.length}
                  </span>
                </div>
                <div className="flex flex-col gap-sm">
                  {feed.notes.map((n) => (
                    <article
                      key={n.id}
                      className="p-md rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-col gap-xs"
                    >
                      <div className="flex items-center justify-between gap-sm flex-wrap">
                        <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                          {n.title?.trim() || 'Shared Reflection'}
                        </h3>
                        <div className="flex items-center gap-xs">
                          <span className="px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-label text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary">
                            {n.mood}
                          </span>
                          <span className="font-mono text-mono-sm text-light-ink-muted dark:text-dark-ink-muted tabular-nums">
                            {formatDateEditorial(n.date)}
                          </span>
                        </div>
                      </div>
                      {n.body && (
                        <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface leading-relaxed whitespace-pre-line">
                          {n.body}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}

            {onOpenPeers && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPeers();
                }}
                className="inline-flex items-center justify-between pt-md border-t border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
              >
                <span>Open Accountability Circle</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};
