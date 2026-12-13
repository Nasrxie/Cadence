import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';

interface PartnerHeaderRingProps {
  onOpenProfile: (peerId: string) => void;
}

export const PartnerHeaderRing: React.FC<PartnerHeaderRingProps> = ({ onOpenProfile }) => {
  const { state } = useCadence();
  const { acceptedPeers, unreadOfflineNudges, pulsedPeerId } = usePeers();
  const [failedAvatars, setFailedAvatars] = useState<Record<string, string>>({});

  if (acceptedPeers.length === 0) return null;

  const isManor = state.theme === 'manor';
  const radius = 29.5;
  const circ = 2 * Math.PI * radius;

  return (
    <section
      aria-label="Accountability circle stories"
      className="flex items-start gap-md overflow-x-auto no-scrollbar py-xs -mx-xs px-xs min-w-0"
    >
      {acceptedPeers.map((peer) => {
        const tp = peer.todayPresence;
        const isResting = Boolean(tp?.isRestDay);
        const score = tp ? Math.max(0, Math.min(100, tp.compositeScore)) : 0;
        const dashOffset = circ * (1 - score / 100);
        const initial = peer.displayName.trim().charAt(0).toUpperCase() || 'P';
        const firstName = peer.displayName.trim().split(/\s+/)[0] || 'Partner';
        const isPulsingNow = pulsedPeerId === peer.userId;
        const hasUnreadFromPeer = unreadOfflineNudges.some((n) => n.senderId === peer.userId);
        const showPhoto =
          Boolean(peer.avatarUrl) && failedAvatars[peer.userId] !== peer.avatarUrl;

        return (
          <button
            key={peer.linkId}
            type="button"
            onClick={() => onOpenProfile(peer.userId)}
            aria-label={`View ${peer.displayName}'s rituals and progress${
              isResting ? ' (Rest Day)' : ''
            }`}
            className="w-[70px] flex-shrink-0 flex flex-col items-center gap-1.5 group focus:outline-none"
          >
            <div className="relative flex items-center justify-center w-16 h-16 rounded-full transition-transform group-hover:scale-[1.03]">
              <AnimatePresence>
                {isPulsingNow && (
                  <motion.span
                    key={`pulse-${peer.userId}`}
                    initial={{ scale: 0.95, opacity: 0.75 }}
                    animate={{ scale: 1.5, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 1.2, repeat: 2, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-full border-2 border-light-signal dark:border-dark-signal pointer-events-none z-20"
                  />
                )}
              </AnimatePresence>

              <div className="absolute inset-[4px] rounded-full overflow-hidden bg-light-surface-card dark:bg-dark-surface-card flex items-center justify-center">
                {showPhoto ? (
                  <img
                    src={peer.avatarUrl}
                    alt={peer.displayName}
                    onError={() =>
                      setFailedAvatars((prev) => ({
                        ...prev,
                        [peer.userId]: peer.avatarUrl || '',
                      }))
                    }
                    className={`w-full h-full object-cover select-none ${
                      isResting ? 'opacity-80 grayscale-[20%]' : ''
                    }`}
                  />
                ) : (
                  <span
                    className={`font-display text-[21px] leading-none select-none ${
                      isResting
                        ? 'text-light-calm dark:text-dark-calm'
                        : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {initial}
                  </span>
                )}
              </div>

              <svg
                className="relative z-10 w-full h-full -rotate-90 pointer-events-none"
                viewBox="0 0 64 64"
                aria-hidden="true"
              >
                {isResting ? (
                  <circle
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    className="stroke-light-calm dark:stroke-dark-calm"
                    strokeWidth="3.2"
                    strokeDasharray="4.5 3.5"
                    strokeLinecap="round"
                  />
                ) : (
                  <>
                    <circle
                      cx="32"
                      cy="32"
                      r={radius}
                      fill="none"
                      className="stroke-light-surface-well dark:stroke-dark-surface-well"
                      strokeWidth="3.4"
                    />
                    <motion.circle
                      cx="32"
                      cy="32"
                      r={radius}
                      fill="none"
                      className={
                        isManor
                          ? 'stroke-dark-signal'
                          : 'stroke-light-signal dark:stroke-dark-signal'
                      }
                      strokeWidth="3.4"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      initial={false}
                      animate={{ strokeDashoffset: dashOffset }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </>
                )}
              </svg>

              {hasUnreadFromPeer && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 right-0.5 z-20 w-3 h-3 rounded-full bg-light-signal dark:bg-dark-signal ring-2 ring-light-surface dark:ring-dark-surface"
                />
              )}
            </div>

            <span className="font-label text-[11px] leading-[14px] text-light-ink-secondary dark:text-dark-ink-secondary group-hover:text-light-on-surface dark:group-hover:text-dark-on-surface truncate max-w-full">
              {firstName}
            </span>
          </button>
        );
      })}
    </section>
  );
};
