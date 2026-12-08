import React, { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AppView, Habit } from './types/cadence';
import { CadenceProvider, useCadence } from './context/CadenceContext';
import { TodayView } from './components/TodayView';
import { DynamicsView } from './components/DynamicsView';
import { RitualsView } from './components/RitualsView';
import { JournalView } from './components/JournalView';
import { FloatingDock } from './components/FloatingDock';
import { ComposerModal } from './components/ComposerModal';

const BootSplash: React.FC = () => (
  <motion.div
    key="cadence-boot-splash"
    role="status"
    aria-label="Loading Cadence"
    initial={{ opacity: 1 }}
    exit={{ opacity: 0, scale: 1.03 }}
    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
    className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-[14px] bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface select-none"
  >
    <svg width="56" height="56" viewBox="0 0 108 108" fill="none" aria-hidden="true">
      <circle
        cx="54"
        cy="54"
        r="26"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="5"
      />
      <motion.path
        d="M 54 28 A 26 26 0 1 1 28.9 60.7"
        stroke="#C85A32"
        strokeWidth="5.6"
        strokeLinecap="round"
        strokeDasharray="116"
        initial={{ strokeDashoffset: 98, opacity: 0.75 }}
        animate={{ strokeDashoffset: 0, opacity: 1 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.circle
        cx="54"
        cy="54"
        r="6"
        fill="#4A6B5D"
        initial={{ scale: 0.8, opacity: 0.8 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
    <motion.span
      initial={{ opacity: 0.65, y: 4 }}
      animate={{ opacity: 0.9, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="font-display text-[24px] tracking-[-0.3px]"
    >
      Cadence
    </motion.span>
  </motion.div>
);

const CadenceShell: React.FC = () => {
  const { state, setSelectedDate } = useCadence();
  const [activeView, setActiveView] = useState<AppView>('today');
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const elapsed = typeof performance !== 'undefined' ? performance.now() : 0;
    const waitMs = Math.max(450, 1050 - elapsed);
    const timer = window.setTimeout(() => {
      setShowSplash(false);
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, []);

  const handleOpenNewComposer = () => {
    setEditingHabit(null);
    setComposerOpen(true);
  };

  const handleEditHabit = (habit: Habit) => {
    setEditingHabit(habit);
    setComposerOpen(true);
  };

  const handleJumpToDate = (dateISO: string) => {
    setSelectedDate(dateISO);
    setActiveView('today');
  };

  return (
    <div
      className={`min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface transition-colors duration-200 ${
        state.wireframeMode ? 'wireframe-mode' : ''
      }`}
    >
      <AnimatePresence>{showSplash && <BootSplash />}</AnimatePresence>

      {!showSplash && (
        <>
          {state.wireframeMode && (
            <div className="sticky top-0 z-30 bg-light-surface-well/90 dark:bg-dark-surface-well/90 backdrop-blur-sm border-b border-light-outline dark:border-dark-outline px-xl py-xs flex items-center justify-between">
              <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal">
                BLUEPRINT WIREFRAME MODE · VIEW: {activeView.toUpperCase()}
              </span>
              <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                4px/8px grid · 1px structural outlines
              </span>
            </div>
          )}

          <motion.main
            initial={{ opacity: 0, y: 18, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
          >
            <AnimatePresence mode="wait">
              {activeView === 'today' && (
                <motion.div
                  key="today"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <TodayView onOpenComposer={handleOpenNewComposer} />
                </motion.div>
              )}
              {activeView === 'dynamics' && (
                <motion.div
                  key="dynamics"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <DynamicsView onJumpToDate={handleJumpToDate} />
                </motion.div>
              )}
              {activeView === 'rituals' && (
                <motion.div
                  key="rituals"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <RitualsView
                    onEditHabit={handleEditHabit}
                    onOpenComposer={handleOpenNewComposer}
                  />
                </motion.div>
              )}
              {activeView === 'journal' && (
                <motion.div
                  key="journal"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <JournalView />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.main>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          >
            <FloatingDock
              activeView={activeView}
              onNavigate={setActiveView}
              onOpenComposer={handleOpenNewComposer}
            />
          </motion.div>

          <ComposerModal
            open={composerOpen}
            editingHabit={editingHabit}
            onClose={() => {
              setComposerOpen(false);
              setEditingHabit(null);
            }}
          />
        </>
      )}
    </div>
  );
};

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <CadenceProvider>
        <CadenceShell />
      </CadenceProvider>
    </MotionConfig>
  );
}

export default App;
