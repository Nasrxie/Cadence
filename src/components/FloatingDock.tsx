import React from 'react';
import { Activity, BookOpen, LayoutGrid, Plus, Sun, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { AppView } from '../types/cadence';
import { useCadence } from '../context/CadenceContext';
import { usePeers } from '../context/PeerContext';
import { formatSeconds } from '../engine/dateUtils';

interface FloatingDockProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenComposer: () => void;
  hidden?: boolean;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'today', label: 'Today', Icon: Sun },
  { id: 'dynamics', label: 'Dynamics', Icon: Activity },
  { id: 'rituals', label: 'Rituals', Icon: LayoutGrid },
  { id: 'journal', label: 'Journal', Icon: BookOpen },
  { id: 'peers', label: 'Peers', Icon: Users },
];

export const FloatingDock: React.FC<FloatingDockProps> = ({
  activeView,
  onNavigate,
  onOpenComposer,
  hidden = false,
}) => {
  const { activeTimer } = useCadence();
  const { unreadCount } = usePeers();

  return (
    <nav
      aria-label="Primary navigation"
      aria-hidden={hidden || undefined}
      className={
        hidden
          ? 'hidden'
          : 'fixed bottom-[max(16px,env(safe-area-inset-bottom,16px))] sm:bottom-xl inset-x-0 z-40 flex items-center justify-center px-md pointer-events-none'
      }
    >
      <div className="pointer-events-auto flex items-center gap-sm max-w-full">
        <div className="manor-dock inline-flex items-center p-xs rounded-full bg-light-surface-card/90 dark:bg-dark-surface-card/90 backdrop-blur-md border border-light-outline dark:border-dark-outline shadow-sm gap-xs">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex items-center gap-xs px-md sm:px-lg py-sm rounded-full font-label text-label-md transition-colors duration-tactile-snap whitespace-nowrap ${
                  isActive
                    ? 'text-light-on-surface dark:text-dark-on-surface'
                    : 'text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="dock-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-light-surface-well dark:bg-dark-surface-well -z-10"
                  />
                )}
                <Icon className="w-4 h-4 stroke-[1.5] flex-shrink-0" />
                <span className="hidden sm:inline">{label}</span>
                {id === 'today' && activeTimer.habitId && activeView !== 'today' && (
                  <span
                    title={`Timer running: ${formatSeconds(activeTimer.remainingSec)}`}
                    className="w-2 h-2 rounded-full bg-light-signal dark:bg-dark-signal animate-pulse"
                  />
                )}
                {id === 'peers' && unreadCount > 0 && (
                  <span
                    title={`${unreadCount} pending peer update${unreadCount === 1 ? '' : 's'}`}
                    className="w-2 h-2 rounded-full bg-light-signal dark:bg-dark-signal"
                  />
                )}
              </button>
            );
          })}
        </div>

        <motion.button
          type="button"
          onClick={onOpenComposer}
          whileTap={{ scale: 0.92 }}
          whileHover={{ scale: 1.04 }}
          aria-label="Create new ritual"
          className="flex-shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-sm transition-opacity hover:opacity-95"
        >
          <Plus className="w-5 h-5 stroke-[1.75]" />
        </motion.button>
      </div>
    </nav>
  );
};
