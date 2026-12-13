import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { PeerMember } from '../types/cadence';

interface PeerRingAvatarProps {
  peer: PeerMember;
  isPulsing?: boolean;
  isManor?: boolean;
  size?: 'sm' | 'md';
  showUnreadDot?: boolean;
}

export const PeerRingAvatar: React.FC<PeerRingAvatarProps> = ({
  peer,
  isPulsing = false,
  isManor = false,
  size = 'md',
  showUnreadDot = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [peer.avatarUrl]);

  const tp = peer.todayPresence;
  const isResting = Boolean(tp?.isRestDay);
  const score = tp ? Math.max(0, Math.min(100, tp.compositeScore)) : 0;
  const viewSize = size === 'sm' ? 44 : 56;
  const center = viewSize / 2;
  const strokeWidth = size === 'sm' ? 3 : 3.2;
  const radius = size === 'sm' ? 19.8 : 25.5;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - score / 100);
  const initial = peer.displayName.trim().charAt(0).toUpperCase() || 'P';
  const showPhoto = Boolean(peer.avatarUrl) && !imgFailed;

  const outerDim = size === 'sm' ? 'w-11 h-11' : 'w-14 h-14';
  const innerInset = size === 'sm' ? 'inset-[3.5px]' : 'inset-[4px]';
  const textSz = size === 'sm' ? 'text-[15px]' : 'text-[18px]';

  return (
    <div className={`relative flex-shrink-0 flex items-center justify-center ${outerDim} rounded-full`}>
      <AnimatePresence>
        {isPulsing && (
          <motion.span
            key={`ring-pulse-${peer.userId}`}
            initial={{ scale: 0.95, opacity: 0.75 }}
            animate={{ scale: 1.45, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.2, repeat: 2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 rounded-full border-2 border-light-signal dark:border-dark-signal pointer-events-none z-20"
          />
        )}
      </AnimatePresence>

      <div
        className={`absolute ${innerInset} rounded-full overflow-hidden bg-light-surface-card dark:bg-dark-surface-card flex items-center justify-center`}
      >
        {showPhoto ? (
          <img
            src={peer.avatarUrl}
            alt={peer.displayName}
            onError={() => setImgFailed(true)}
            className={`w-full h-full object-cover select-none ${
              isResting ? 'opacity-80 grayscale-[20%]' : ''
            }`}
          />
        ) : (
          <span
            className={`font-display ${textSz} leading-none select-none ${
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
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        aria-hidden="true"
      >
        {isResting ? (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            className="stroke-light-calm dark:stroke-dark-calm"
            strokeWidth={strokeWidth}
            strokeDasharray="4 3.5"
            strokeLinecap="round"
          />
        ) : (
          <>
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              className="stroke-light-surface-well dark:stroke-dark-surface-well"
              strokeWidth={strokeWidth}
            />
            <motion.circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              className={
                isManor
                  ? 'stroke-dark-signal'
                  : 'stroke-light-signal dark:stroke-dark-signal'
              }
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circ}
              initial={false}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            />
          </>
        )}
      </svg>

      {showUnreadDot && (
        <span
          aria-hidden="true"
          className="absolute top-0 right-0 z-20 w-3 h-3 rounded-full bg-light-signal dark:bg-dark-signal ring-2 ring-light-surface-card dark:ring-dark-surface-card"
        />
      )}
    </div>
  );
};
