import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AppView, Habit } from './types/cadence';
import { CadenceProvider, useCadence } from './context/CadenceContext';
import { TodayView } from './components/TodayView';
import { DynamicsView } from './components/DynamicsView';
import { RitualsView } from './components/RitualsView';
import { JournalView } from './components/JournalView';
import { FloatingDock } from './components/FloatingDock';
import { ComposerModal } from './components/ComposerModal';

const CadenceShell: React.FC = () => {
  const { state, setSelectedDate } = useCadence();
  const [activeView, setActiveView] = useState<AppView>('today');
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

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

      <main>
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
              <JournalView onJumpToDate={handleJumpToDate} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <FloatingDock
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenComposer={handleOpenNewComposer}
      />

      <ComposerModal
        open={composerOpen}
        editingHabit={editingHabit}
        onClose={() => {
          setComposerOpen(false);
          setEditingHabit(null);
        }}
      />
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
