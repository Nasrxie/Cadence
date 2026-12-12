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
  const radius = 19;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - score / 100);
  const initial = peer.displayName.trim().charAt(0).toUpperCase() || 'P';
  const showPhoto = Boolean(peer.avatarUrl) && !imgFailed;

  const outerDim = size === 'sm' ? 'w-10 h-10' : 'w-12 h-12';
  const svgDim = size === 'sm' ? 'w-9 h-9' : 'w-10 h-10';
  const photoDim = size === 'sm' ? 'w-[26px] h-[26px]' : 'w-[30px] h-[30px]';
  const textSz = size === 'sm' ? 'text-[13px]' : 'text-[15px]';

  return (
    <div
      className={`relative flex-shrink-0 flex items-center justify-center ${outerDim} rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline transition-colors`}
    >
      <AnimatePresence>
        {isPulsing && (
          <motion.span
            key={`ring-pulse-${peer.userId}`}
            initial={{ scale: 0.95, opacity: 0.75 }}
            animate={{ scale: 1.5, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.2, repeat: 2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 rounded-full border-2 border-light-signal dark:border-dark-signal pointer-events-none"
          />
        )}
      </AnimatePresence>

      <svg className={`${svgDim} -rotate-90`} viewBox="0 0 46 46" aria-hidden="true">
        {isResting ? (
          <circle
            cx="23"
            cy="23"
            r={radius}
            fill="none"
            className="stroke-light-calm dark:stroke-dark-calm"
            strokeWidth="2.6"
            strokeDasharray="3.5 3"
            strokeLinecap="round"
          />
        ) : (
          <>
            <circle
              cx="23"
              cy="23"
              r={radius}
              fill="none"
              className="stroke-light-surface-well dark:stroke-dark-surface-well"
              strokeWidth="3"
            />
            <motion.circle
              cx="23"
              cy="23"
              r={radius}
              fill="none"
              className={
                isManor
                  ? 'stroke-dark-signal'
                  : 'stroke-light-signal/85 dark:stroke-dark-signal/85'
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

      {showPhoto ? (
        <img
          src={peer.avatarUrl}
          alt={peer.displayName}
          onError={() => setImgFailed(true)}
          className={`absolute ${photoDim} rounded-full object-cover select-none ${
            isResting ? 'opacity-80 grayscale-[20%]' : ''
          }`}
        />
      ) : (
        <span
          className={`absolute inset-0 flex items-center justify-center font-display ${textSz} leading-none select-none ${
            isResting
              ? 'text-light-calm dark:text-dark-calm'
              : 'text-light-on-surface dark:text-dark-on-surface'
          }`}
        >
          {initial}
        </span>
      )}

      {showUnreadDot && (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-light-signal dark:bg-dark-signal ring-2 ring-light-surface-card dark:ring-dark-surface-card"
        />
      )}
    </div>
  );
};
