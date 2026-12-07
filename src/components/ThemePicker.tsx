import React from 'react';
import { Check } from 'lucide-react';
import { CADENCE_THEMES, ThemeMeta } from '../engine/themes';
import { useCadence } from '../context/CadenceContext';

interface ThemePickerProps {
  compact?: boolean;
  onSelect?: () => void;
}

export const ThemePicker: React.FC<ThemePickerProps> = ({ compact = false, onSelect }) => {
  const { state, setTheme } = useCadence();

  const handleChoose = (theme: ThemeMeta) => {
    setTheme(theme.id);
    onSelect?.();
  };

  if (compact) {
    return (
      <div className="flex flex-col gap-xs">
        <span className="font-label text-label-sm uppercase text-light-ink-secondary dark:text-dark-ink-secondary">
          Surface Palette
        </span>
        <div className="grid grid-cols-1 gap-xs">
          {CADENCE_THEMES.map((t) => {
            const active = state.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleChoose(t)}
                className={`w-full px-md py-xs rounded-md border flex items-center justify-between gap-sm transition-colors ${
                  active
                    ? 'bg-light-surface-well dark:bg-dark-surface-well border-light-on-surface dark:border-dark-on-surface'
                    : 'border-light-outline dark:border-dark-outline hover:bg-light-surface-well/60 dark:hover:bg-dark-surface-well/60'
                }`}
              >
                <div className="flex items-center gap-sm min-w-0">
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 dark:border-white/20 flex-shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: t.surfaceHex }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: t.signalHex }}
                    />
                  </span>
                  <div className="text-left truncate">
                    <span className="block font-label text-label-sm text-light-on-surface dark:text-dark-on-surface leading-tight">
                      {t.name}
                    </span>
                    <span className="block font-body text-[11px] text-light-ink-secondary dark:text-dark-ink-secondary leading-tight truncate">
                      {t.description}
                    </span>
                  </div>
                </div>
                {active && (
                  <Check className="w-3.5 h-3.5 text-light-primary dark:text-dark-signal flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-xs">
      {CADENCE_THEMES.map((t) => {
        const active = state.theme === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => handleChoose(t)}
            title={`${t.name} — ${t.description}`}
            className={`inline-flex items-center gap-xs px-sm py-xs rounded-full border font-label text-label-sm transition-colors ${
              active
                ? 'bg-light-surface-card dark:bg-dark-surface-card border-light-on-surface dark:border-dark-on-surface text-light-on-surface dark:text-dark-on-surface'
                : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface'
            }`}
          >
            <span
              className="w-3 h-3 rounded-full border border-black/15 dark:border-white/20 flex items-center justify-center"
              style={{ backgroundColor: t.surfaceHex }}
            >
              <span
                className="w-1 h-1 rounded-full"
                style={{ backgroundColor: t.signalHex }}
              />
            </span>
            <span>{t.shortName}</span>
          </button>
        );
      })}
    </div>
  );
};
