import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { AppView, Habit } from './types/cadence';
import { CadenceProvider, useCadence } from './context/CadenceContext';
import { AuthProvider } from './context/AuthContext';
import { PeerProvider, usePeers } from './context/PeerContext';
import { readPendingSync } from './lib/syncEngine';
import { setBackgroundForegroundState } from './lib/backgroundPresence';
import { useKeyboardOpen } from './lib/useKeyboardOpen';
import { TodayView } from './components/TodayView';
import { getThemeMeta } from './engine/themes';
import { DynamicsView } from './components/DynamicsView';
import { RitualsView } from './components/RitualsView';
import { JournalView } from './components/JournalView';
import { PeersView } from './components/PeersView';
import { FloatingDock } from './components/FloatingDock';
import { ComposerModal } from './components/ComposerModal';
import { ManorBackdrop } from './components/ManorBackdrop';

const BootSplash: React.FC<{ signalHex: string; calmHex: string }> = ({
  signalHex,
  calmHex,
}) => (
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
        stroke={signalHex}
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
        fill={calmHex}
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
  const { state, setSelectedDate, forceSyncNow } = useCadence();
  const { livePulse, dismissLivePulse, refreshPeers } = usePeers();
  const [activeView, setActiveView] = useState<AppView>('today');
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [inPeersChatThread, setInPeersChatThread] = useState(false);
  const { isKeyboardOpen, isMobileViewport } = useKeyboardOpen();
  const peersBackHandlerRef = useRef<(() => boolean) | null>(null);
  const backStateRef = useRef({ composerOpen, activeView });
  backStateRef.current = { composerOpen, activeView };

  const registerPeersBackHandler = useCallback((handler: (() => boolean) | null) => {
    peersBackHandlerRef.current = handler;
  }, []);

  useEffect(() => {
    if (activeView !== 'peers') {
      setInPeersChatThread(false);
    }
  }, [activeView]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapacitorApp.addListener('backButton', () => {
      const { composerOpen: isComposer, activeView: view } = backStateRef.current;
      if (isComposer) {
        setComposerOpen(false);
        setEditingHabit(null);
        return;
      }
      if (view === 'peers' && peersBackHandlerRef.current?.()) {
        return;
      }
      if (view !== 'today') {
        setActiveView('today');
        return;
      }
      CapacitorApp.minimizeApp().catch(() => {});
    });
    return () => {
      handle.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const elapsed = typeof performance !== 'undefined' ? performance.now() : 0;
    const waitMs = Math.max(450, 1050 - elapsed);
    const timer = window.setTimeout(() => {
      setShowSplash(false);
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, []);

  // Re-sync cloud & peer pulses immediately when returning from Android/browser background
  useEffect(() => {
    const syncOnResume = () => {
      refreshPeers().catch(() => {});
      if (readPendingSync().dirtyAll) {
        forceSyncNow().catch(() => {});
      }
    };
    const onVisible = () => {
      const visible = document.visibilityState === 'visible';
      setBackgroundForegroundState(visible).catch(() => {});
      if (visible) {
        syncOnResume();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    let capHandle: Promise<{ remove: () => Promise<void> }> | null = null;
    if (Capacitor.isNativePlatform()) {
      capHandle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        setBackgroundForegroundState(isActive).catch(() => {});
        if (isActive) {
          syncOnResume();
        }
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      capHandle?.then((h) => h.remove()).catch(() => {});
    };
  }, [forceSyncNow, refreshPeers]);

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

  const isManor = state.theme === 'manor';
  const themeMeta = getThemeMeta(state.theme);
  const isMobileChatActive = activeView === 'peers' && isMobileViewport && inPeersChatThread;
  const hideDock = isKeyboardOpen || isMobileChatActive;

  return (
    <div
      className={`min-h-[var(--app-vh,100dvh)] bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface transition-colors duration-200 relative ${
        state.wireframeMode ? 'wireframe-mode' : ''
      }`}
    >
      {isManor && <ManorBackdrop />}

      <AnimatePresence>
        {showSplash && (
          <BootSplash signalHex={themeMeta.signalHex} calmHex={themeMeta.calmHex} />
        )}
      </AnimatePresence>

      {!showSplash && (
        <>
          <AnimatePresence>
            {livePulse && (
              <div className="fixed inset-x-md top-[max(14px,env(safe-area-inset-top,14px))] z-[60] flex justify-center pointer-events-none">
                <motion.button
                  key={livePulse.id}
                  type="button"
                  onClick={dismissLivePulse}
                  initial={{ opacity: 0, y: -12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.96 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-auto max-w-[440px] w-fit inline-flex items-center gap-sm px-lg py-sm rounded-2xl bg-light-surface-card/95 dark:bg-dark-surface-card/95 backdrop-blur-md border border-light-primary/45 dark:border-dark-signal/45 shadow-md"
                >
                  <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-light-signal dark:bg-dark-signal opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-light-signal dark:bg-dark-signal" />
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface leading-snug text-left break-words">
                    {livePulse.kind === 'celebrate'
                      ? `${livePulse.senderName} celebrated your momentum`
                      : `${livePulse.senderName} sent a quiet pulse`}
                    {livePulse.note ? ` · “${livePulse.note}”` : ''}
                  </span>
                </motion.button>
              </div>
            )}
          </AnimatePresence>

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
            className="relative z-10"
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
                  <TodayView
                    onOpenComposer={handleOpenNewComposer}
                    onOpenPeers={() => setActiveView('peers')}
                  />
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
              {activeView === 'peers' && (
                <motion.div
                  key="peers"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <PeersView
                    isKeyboardOpen={isKeyboardOpen}
                    isDockHidden={hideDock}
                    onChatThreadActiveChange={setInPeersChatThread}
                    onRegisterBackHandler={registerPeersBackHandler}
                  />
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
              hidden={hideDock}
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
      <AuthProvider>
        <CadenceProvider>
          <PeerProvider>
            <CadenceShell />
          </PeerProvider>
        </CadenceProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
