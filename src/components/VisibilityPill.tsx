import React, { useId } from 'react';
import { motion } from 'motion/react';
import { Globe, Lock } from 'lucide-react';
import { triggerPulseHaptic } from '../lib/haptics';

interface VisibilityPillProps {
  isPublic: boolean;
  onChange: (nextPublic: boolean) => void;
  compact?: boolean;
  labelPrefix?: string;
}

export const VisibilityPill: React.FC<VisibilityPillProps> = ({
  isPublic,
  onChange,
  compact = false,
  labelPrefix,
}) => {
  const pillId = useId();

  const handleSelect = (next: boolean) => {
    if (next === isPublic) return;
    triggerPulseHaptic('send').catch(() => {});
    onChange(next);
  };

  return (
    <div
      role="group"
      aria-label={labelPrefix ? `${labelPrefix} visibility` : 'Visibility'}
      className={`inline-flex items-center rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline ${
        compact ? 'p-[2px] gap-[2px]' : 'p-xs gap-xs'
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSelect(false);
        }}
        aria-pressed={!isPublic}
        className={`relative inline-flex items-center gap-1 rounded-full font-label transition-colors ${
          compact ? 'px-sm py-[3px] text-[11px] leading-[14px]' : 'px-md py-xs text-label-sm'
        } ${
          !isPublic
            ? 'text-light-on-surface dark:text-dark-on-surface'
            : 'text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
        }`}
      >
        {!isPublic && (
          <motion.span
            layoutId={`vis-pill-${pillId}`}
            transition={{ type: 'spring', stiffness: 480, damping: 34 }}
            className="absolute inset-0 rounded-full bg-light-surface-card dark:bg-dark-surface-card shadow-xs border border-light-outline/60 dark:border-dark-outline/60"
          />
        )}
        <Lock className="w-3 h-3 relative z-10 flex-shrink-0" />
        <span className="relative z-10">Private</span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSelect(true);
        }}
        aria-pressed={isPublic}
        className={`relative inline-flex items-center gap-1 rounded-full font-label transition-colors ${
          compact ? 'px-sm py-[3px] text-[11px] leading-[14px]' : 'px-md py-xs text-label-sm'
        } ${
          isPublic
            ? 'text-light-calm dark:text-dark-calm'
            : 'text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
        }`}
      >
        {isPublic && (
          <motion.span
            layoutId={`vis-pill-${pillId}`}
            transition={{ type: 'spring', stiffness: 480, damping: 34 }}
            className="absolute inset-0 rounded-full bg-light-surface-card dark:bg-dark-surface-card shadow-xs border border-light-calm/35 dark:border-dark-calm/35"
          />
        )}
        <Globe className="w-3 h-3 relative z-10 flex-shrink-0" />
        <span className="relative z-10">Public</span>
      </button>
    </div>
  );
};
