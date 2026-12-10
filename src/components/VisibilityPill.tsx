import React from 'react';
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
        className={`inline-flex items-center gap-1 rounded-full font-label transition-all duration-150 ${
          compact ? 'px-sm py-[3px] text-[11px] leading-[14px]' : 'px-md py-xs text-label-sm'
        } ${
          !isPublic
            ? 'bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface shadow-xs border border-light-outline/60 dark:border-dark-outline/60'
            : 'text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface dark:hover:text-dark-on-surface border border-transparent'
        }`}
      >
        <Lock className="w-3 h-3 flex-shrink-0" />
        <span>Private</span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSelect(true);
        }}
        aria-pressed={isPublic}
        className={`inline-flex items-center gap-1 rounded-full font-label transition-all duration-150 ${
          compact ? 'px-sm py-[3px] text-[11px] leading-[14px]' : 'px-md py-xs text-label-sm'
        } ${
          isPublic
            ? 'bg-light-surface-card dark:bg-dark-surface-card text-light-calm dark:text-dark-calm shadow-xs border border-light-calm/35 dark:border-dark-calm/35'
            : 'text-light-ink-muted dark:text-dark-ink-muted hover:text-light-on-surface dark:hover:text-dark-on-surface border border-transparent'
        }`}
      >
        <Globe className="w-3 h-3 flex-shrink-0" />
        <span>Public</span>
      </button>
    </div>
  );
};
