import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Send, Shield, Sparkles } from 'lucide-react';
import { PeerMember } from '../types/cadence';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';
import { addDays, formatShortDate } from '../engine/dateUtils';

interface PartnerHeaderRingProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onOpenPeers: () => void;
  onFlashNotice: (msg: string) => void;
}

export const PartnerHeaderRing: React.FC<PartnerHeaderRingProps> = ({
  open,
  onToggleOpen,
  onClose,
  onOpenPeers,
  onFlashNotice,
}) => {
  const { state, todayISO } = useCadence();
  const {
    acceptedPeers,
    unreadOfflineNudges,
    pulsedPeerId,
    nudgePeer,
    getCooldownRemainingSec,
  } = usePeers();

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (acceptedPeers.length === 0) {
      setSelectedPeerId(null);
      return;
    }
    if (!selectedPeerId || !acceptedPeers.some((p) => p.userId === selectedPeerId)) {
      setSelectedPeerId(acceptedPeers[0].userId);
    }
  }, [acceptedPeers, selectedPeerId]);

  if (acceptedPeers.length === 0) return null;

  const activePeer: PeerMember =
    acceptedPeers.find((p) => p.userId === selectedPeerId) || acceptedPeers[0];
  const tp = activePeer.todayPresence;
  const isResting = Boolean(tp?.isRestDay);
  const score = tp ? Math.max(0, Math.min(100, tp.compositeScore)) : 0;
  const isManor = state.theme === 'manor';

  const radius = 15;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - score / 100);
  const initial = activePeer.displayName.trim().charAt(0).toUpperCase() || 'P';
  const isPulsingNow = pulsedPeerId === activePeer.userId;
  const cooldownSec = getCooldownRemainingSec(activePeer.userId);
  const hasUnreadFromPeers = unreadOfflineNudges.length > 0;

  const last7Dates = Array.from({ length: 7 }, (_, i) => addDays(todayISO, i - 6));

  const handleQuickPulse = async () => {
    if (isResting || cooldownSec > 0 || sending) return;
    setSending(true);
    try {
      await nudgePeer(activePeer.userId, 'ping');
      onFlashNotice(`Quiet pulse sent to ${activePeer.displayName}.`);
      onClose();
    } catch (err) {
      onFlashNotice(err instanceof Error ? err.message : 'Could not send pulse.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label={`Partner presence: ${activePeer.displayName}${isResting ? ' (Rest Day)' : ''}`}
        title={
          isResting
            ? `${activePeer.displayName} · Rest Day`
            : `${activePeer.displayName} · ${score.toFixed(1)}`
        }
        className="relative flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline hover:border-light-ink-muted dark:hover:border-dark-ink-muted transition-colors flex-shrink-0"
      >
        {/* Concentric live pulse wave when partner nudges you */}
        <AnimatePresence>
          {isPulsingNow && (
            <motion.span
              key="partner-pulse-wave"
              initial={{ scale: 0.95, opacity: 0.7 }}
              animate={{ scale: 1.65, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.25, repeat: 2, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 rounded-full border-2 border-light-signal dark:border-dark-signal pointer-events-none"
            />
          )}
        </AnimatePresence>

        <svg className="w-8 h-8 sm:w-9 sm:h-9 -rotate-90" viewBox="0 0 38 38" aria-hidden="true">
          {isResting ? (
            <circle
              cx="19"
              cy="19"
              r={radius}
              fill="none"
              className="stroke-light-calm dark:stroke-dark-calm"
              strokeWidth="2.5"
              strokeDasharray="3.2 2.8"
              strokeLinecap="round"
            />
          ) : (
            <>
              <circle
                cx="19"
                cy="19"
                r={radius}
                fill="none"
                className="stroke-light-surface-well dark:stroke-dark-surface-well"
                strokeWidth="3"
              />
              <motion.circle
                cx="19"
                cy="19"
                r={radius}
                fill="none"
                className={
                  isManor
                    ? 'stroke-dark-signal'
                    : 'stroke-light-signal/80 dark:stroke-dark-signal/85'
                }
                strokeWidth="3"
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
          className={`absolute inset-0 flex items-center justify-center font-display text-[13px] leading-none select-none ${
            isResting
              ? 'text-light-calm dark:text-dark-calm'
              : 'text-light-on-surface dark:text-dark-on-surface'
          }`}
        >
          {initial}
        </span>

        {hasUnreadFromPeers && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-light-signal dark:bg-dark-signal ring-2 ring-light-surface dark:ring-dark-surface"
          />
        )}

        {acceptedPeers.length > 1 && (
          <span className="absolute -bottom-1 -right-1 px-1 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-[9px] leading-[14px] text-light-ink-secondary dark:text-dark-ink-secondary">
            +{acceptedPeers.length - 1}
          </span>
        )}
      </button>

      {/* Partner Presence & 1-Tap Pulse Popover */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 top-16 z-30 w-72 p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-md flex flex-col gap-md"
          >
            <div className="flex items-center justify-between gap-sm">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Partner Presence
              </span>
              <button
                type="button"
                onClick={onClose}
                className="text-light-ink-secondary dark:text-dark-ink-secondary text-body-sm hover:text-light-on-surface dark:hover:text-dark-on-surface"
              >
                Close
              </button>
            </div>

            {acceptedPeers.length > 1 && (
              <div className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs">
                {acceptedPeers.map((p) => {
                  const selected = p.userId === activePeer.userId;
                  return (
                    <button
                      key={p.linkId}
                      type="button"
                      onClick={() => setSelectedPeerId(p.userId)}
                      className={`px-sm py-xs rounded-full font-label text-label-sm whitespace-nowrap border transition-colors ${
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

            <div className="flex items-center justify-between gap-md">
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                  {activePeer.displayName}
                </span>
                {isResting ? (
                  <span className="inline-flex items-center gap-xs font-body text-body-sm text-light-calm dark:text-dark-calm">
                    <Shield className="w-3.5 h-3.5 flex-shrink-0" />
                    Rest Day active
                  </span>
                ) : tp ? (
                  <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                    {tp.totalCount > 0
                      ? `${tp.settledCount}/${tp.totalCount} settled today`
                      : 'In cadence today'}
                  </span>
                ) : (
                  <span className="font-body text-body-sm text-light-ink-muted dark:text-dark-ink-muted">
                    Quiet so far today
                  </span>
                )}
              </div>

              <div className="flex flex-col items-end flex-shrink-0">
                <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tabular-nums leading-none">
                  {tp ? tp.compositeScore.toFixed(1) : '—'}
                </span>
                {tp && (
                  <span
                    className={`font-mono text-mono-sm tabular-nums leading-tight ${
                      tp.compositeDelta >= 0
                        ? 'text-light-calm dark:text-dark-calm'
                        : 'text-tertiary-40 dark:text-dark-caution'
                    }`}
                  >
                    {tp.compositeDelta >= 0 ? '+' : ''}
                    {tp.compositeDelta.toFixed(1)}
                  </span>
                )}
              </div>
            </div>

            {/* 7-Day Presence Ribbon */}
            <div className="flex items-center justify-between px-sm py-xs rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline">
              <span className="font-label text-[10px] uppercase tracking-wider text-light-ink-muted dark:text-dark-ink-muted">
                7-Day Rhythm
              </span>
              <div className="flex items-center gap-xs">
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
                      className={`w-2 h-2 rounded-full ${dotCls}`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Zero-Text 1-Tap Pulse */}
            {isResting ? (
              <div className="px-md py-sm rounded-md bg-light-calm/10 dark:bg-dark-calm/15 border border-light-calm/30 dark:border-dark-calm/30 font-body text-body-sm text-light-calm dark:text-dark-calm flex items-center gap-xs">
                <Shield className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Resting today — pulses paused to honor recovery.</span>
              </div>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={sending || cooldownSec > 0}
                onClick={handleQuickPulse}
                className="w-full inline-flex items-center justify-center gap-xs px-md py-sm rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-55 transition-opacity"
              >
                {cooldownSec > 0 ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Pulse sent · wait {Math.ceil(cooldownSec / 60)}m</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? 'Sending…' : 'Send Quiet Pulse'}</span>
                  </>
                )}
              </motion.button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPeers();
              }}
              className="inline-flex items-center justify-between pt-xs border-t border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
            >
              <span>Accountability Circle</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
