import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { PeerMember } from '../types/cadence';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';

interface PartnerHeaderRingProps {
  onOpenProfile: (peerId: string) => void;
}

export const PartnerHeaderRing: React.FC<PartnerHeaderRingProps> = ({ onOpenProfile }) => {
  const { state } = useCadence();
  const { acceptedPeers, unreadOfflineNudges, pulsedPeerId } = usePeers();

  if (acceptedPeers.length === 0) return null;

  const activePeer: PeerMember = acceptedPeers[0];
  const tp = activePeer.todayPresence;
  const isResting = Boolean(tp?.isRestDay);
  const score = tp ? Math.max(0, Math.min(100, tp.compositeScore)) : 0;
  const isManor = state.theme === 'manor';

  const radius = 15;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - score / 100);
  const initial = activePeer.displayName.trim().charAt(0).toUpperCase() || 'P';
  const isPulsingNow = pulsedPeerId === activePeer.userId;
  const hasUnreadFromPeers = unreadOfflineNudges.length > 0;

  return (
    <button
      type="button"
      onClick={() => onOpenProfile(activePeer.userId)}
      aria-label={`Open ${activePeer.displayName}'s profile${isResting ? ' (Rest Day)' : ''}`}
      title={
        isResting
          ? `${activePeer.displayName} · Rest Day`
          : `${activePeer.displayName} · ${score.toFixed(1)}`
      }
      className="relative flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline hover:border-light-ink-muted dark:hover:border-dark-ink-muted transition-colors flex-shrink-0"
    >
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
  );
};
