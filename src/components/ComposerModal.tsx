import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft } from 'lucide-react';
import { Archetype, CircadianWindow, Habit } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import { ManorBackdrop } from './ManorBackdrop';
import { VisibilityPill } from './VisibilityPill';
import { requestNotificationPermission } from '../lib/notifications';

interface ComposerModalProps {
  open: boolean;
  editingHabit: Habit | null;
  onClose: () => void;
}

const ARCHETYPES: Array<{ id: Archetype; title: string; subtitle: string }> = [
  { id: 'ritual', title: 'Ritual', subtitle: 'Hold-to-complete' },
  { id: 'quantified', title: 'Quantified', subtitle: 'Scrub & overflow' },
  { id: 'timed', title: 'Timed', subtitle: 'Live ambient timer' },
  { id: 'restraint', title: 'Restraint', subtitle: 'Intact boundary' },
];

const WINDOWS: CircadianWindow[] = ['Morning', 'Midday', 'Evening', 'Anytime'];
const TIMED_PRESETS = [10, 15, 30, 60, 90];

export const ComposerModal: React.FC<ComposerModalProps> = ({
  open,
  editingHabit,
  onClose,
}) => {
  const { user } = useAuth();
  const { state, saveHabit } = useCadence();
  const isManor = state.theme === 'manor';

  const [name, setName] = useState('Evening Breathwork');
  const [cue, setCue] = useState('4-7-8 cadence before sleep');
  const [archetype, setArchetype] = useState<Archetype>('timed');
  const [windowVal, setWindowVal] = useState<CircadianWindow>('Evening');
  const [target, setTarget] = useState<number>(15);
  const [unit, setUnit] = useState<string>('m');
  const [step, setStep] = useState<number>(1);
  const [gracePerWeek, setGracePerWeek] = useState<number>(1);
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [reminderTime, setReminderTime] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    if (editingHabit) {
      setName(editingHabit.name);
      setCue(editingHabit.cue);
      setArchetype(editingHabit.archetype);
      setWindowVal(editingHabit.window);
      setTarget(editingHabit.target);
      setUnit(editingHabit.unit);
      setStep(editingHabit.step || 1);
      setGracePerWeek(editingHabit.gracePerWeek);
      setIsPublic(Boolean(editingHabit.isPublic));
      setReminderTime(editingHabit.reminderTime || '');
    } else {
      setName('Evening Breathwork');
      setCue('4-7-8 cadence before sleep');
      setArchetype('timed');
      setWindowVal('Evening');
      setTarget(15);
      setUnit('m');
      setStep(1);
      setGracePerWeek(1);
      setIsPublic(false);
      setReminderTime('');
    }
  }, [open, editingHabit]);

  const handleSelectArchetype = (nextArch: Archetype) => {
    setArchetype(nextArch);
    if (nextArch === 'quantified') {
      setTarget(20);
      setUnit('pages');
      setStep(5);
    } else if (nextArch === 'timed') {
      setTarget(15);
      setUnit('m');
      setStep(1);
    } else {
      setTarget(1);
      setUnit('');
      setStep(1);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReminder = reminderTime.trim();
    if (cleanReminder) {
      requestNotificationPermission().catch(() => {});
    }
    saveHabit(
      {
        name: name.trim() || 'Untitled Ritual',
        cue: cue.trim() || 'Daily intention',
        archetype,
        window: windowVal,
        target: Math.max(1, target),
        step: archetype === 'quantified' ? Math.max(0.1, step) : 1,
        unit: unit.trim(),
        gracePerWeek,
        isPublic,
        reminderTime: cleanReminder || undefined,
      },
      editingHabit?.id
    );
    onClose();
  };

  const previewTitle = name.trim() || 'Untitled Ritual';
  const previewCue = cue.trim() || 'Daily intention';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
          className="fixed inset-0 z-[75] bg-light-surface dark:bg-dark-surface overflow-y-auto pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
        >
          {isManor && <ManorBackdrop opacityClass="opacity-[0.22]" />}
          <motion.form
            onSubmit={handleSave}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 min-h-screen max-w-[540px] mx-auto px-xl pt-xl pb-3xl flex flex-col gap-xl"
          >
            {/* Header */}
            <header className="flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-xs font-label text-label-md text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                {editingHabit ? 'Edit Ritual' : 'New Ritual'}
              </span>
              <div className="w-12" />
            </header>

            {/* 1. Intent */}
            <section className="flex flex-col gap-md">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name your ritual..."
                className="w-full bg-transparent border-0 border-b border-light-outline dark:border-dark-outline px-0 py-sm font-display text-display-lg-mobile text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:ring-0 focus:border-light-primary dark:focus:border-dark-signal"
              />
              <input
                type="text"
                value={cue}
                onChange={(e) => setCue(e.target.value)}
                placeholder="Why it matters or contextual cue (optional)"
                className="w-full bg-transparent border-0 px-0 py-xs font-body text-body-md text-light-ink-secondary dark:text-dark-ink-secondary placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:ring-0"
              />
            </section>

            {/* 2. Measurement Archetype */}
            <section className="flex flex-col gap-md">
              <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Measurement Archetype
              </h2>
              <div className="grid grid-cols-2 gap-sm">
                {ARCHETYPES.map((a) => {
                  const active = archetype === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => handleSelectArchetype(a.id)}
                      className={`p-lg rounded-lg border text-left flex flex-col gap-xs transition-colors bg-light-surface-card dark:bg-dark-surface-card ${
                        active
                          ? 'border-light-on-surface dark:border-dark-on-surface'
                          : 'border-light-outline dark:border-dark-outline hover:border-light-ink-muted'
                      }`}
                    >
                      <span className="font-title text-title-sm">{a.title}</span>
                      <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                        {a.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>

              {archetype === 'quantified' && (
                <div className="p-lg rounded-lg bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-wrap items-center gap-sm">
                  <label className="font-label text-label-sm text-light-on-surface-well dark:text-dark-on-surface-well">
                    Daily Target
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={target}
                    onChange={(e) => setTarget(Number(e.target.value) || 1)}
                    className="w-20 px-sm py-xs rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-mono text-mono-sm"
                  />
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="unit"
                    className="w-24 px-sm py-xs rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-body text-body-sm"
                  />
                  <label className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary ml-auto">
                    Step
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={step}
                    onChange={(e) => setStep(Number(e.target.value) || 1)}
                    className="w-16 px-sm py-xs rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-mono text-mono-sm"
                  />
                </div>
              )}

              {archetype === 'timed' && (
                <div className="p-lg rounded-lg bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline flex flex-col gap-sm">
                  <span className="font-label text-label-sm text-light-on-surface-well dark:text-dark-on-surface-well">
                    Duration Preset
                  </span>
                  <div className="flex flex-wrap items-center gap-xs">
                    {TIMED_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setTarget(m);
                          setUnit('m');
                        }}
                        className={`px-md py-xs rounded-full font-mono text-mono-sm border transition-colors ${
                          target === m
                            ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                            : 'border-light-outline dark:border-dark-outline'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Live Card Preview */}
            <section className="flex flex-col gap-sm">
              <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Live Card Preview
              </h2>
              <div className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-between gap-md">
                <div className="min-w-0">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                    {archetype} · {windowVal}
                  </span>
                  <h3 className="font-title text-title-sm truncate mt-xs">{previewTitle}</h3>
                  <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary truncate">
                    {previewCue}
                  </p>
                </div>
                <div className="flex-shrink-0">
                  {archetype === 'ritual' && (
                    <span className="w-10 h-10 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center">
                      <span className="w-2.5 h-2.5 rounded-full border border-light-ink-secondary dark:border-dark-ink-secondary" />
                    </span>
                  )}
                  {archetype === 'quantified' && (
                    <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums">
                      0 / {target} {unit}
                    </span>
                  )}
                  {archetype === 'timed' && (
                    <span className="px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                      {target}m ▶
                    </span>
                  )}
                  {archetype === 'restraint' && (
                    <span className="px-md py-xs rounded-full bg-light-calm/15 dark:bg-dark-calm/20 text-light-calm dark:text-dark-calm font-label text-label-sm">
                      Intact
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* 3. Rhythm & Grace */}
            <section className="flex flex-col gap-md">
              <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Rhythm &amp; Grace
              </h2>
              <div className="flex flex-wrap gap-xs">
                {WINDOWS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWindowVal(w)}
                    className={`px-md py-xs rounded-full border font-label text-label-sm transition-colors ${
                      windowVal === w
                        ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                        : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline">
                <div className="flex flex-col">
                  <span className="font-title text-title-sm">Weekly Grace Days</span>
                  <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                    Rest days allowed without momentum dip
                  </span>
                </div>
                <div className="flex items-center gap-sm">
                  <button
                    type="button"
                    onClick={() => setGracePerWeek((g) => Math.max(0, g - 1))}
                    className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-mono text-mono-md flex items-center justify-center"
                  >
                    −
                  </button>
                  <span className="font-mono text-mono-md tabular-nums w-4 text-center">
                    {gracePerWeek}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGracePerWeek((g) => Math.min(3, g + 1))}
                    className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-mono text-mono-md flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>

              {Boolean(user) && (
                <div className="flex items-center justify-between gap-md p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline">
                  <div className="flex flex-col">
                    <span className="font-title text-title-sm">Partner Visibility</span>
                    <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                      {isPublic
                        ? 'Friends can see this ritual & live progress'
                        : 'Private to you only'}
                    </span>
                  </div>
                  <VisibilityPill
                    isPublic={isPublic}
                    onChange={setIsPublic}
                    labelPrefix="Ritual"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-md p-lg rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex-wrap">
                <div className="flex flex-col">
                  <span className="font-title text-title-sm">Daily Reminder</span>
                  <span className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                    {reminderTime
                      ? `Quiet alert daily at ${reminderTime}`
                      : 'Optional background notification'}
                  </span>
                </div>
                <div className="flex items-center gap-xs">
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                    aria-label="Daily reminder time"
                    className="px-sm py-xs rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
                  />
                  {reminderTime && (
                    <button
                      type="button"
                      onClick={() => setReminderTime('')}
                      className="px-sm py-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary"
                    >
                      Off
                    </button>
                  )}
                </div>
              </div>
            </section>

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              className="w-full py-lg rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-95 transition-opacity"
            >
              {editingHabit ? 'Update Ritual in Cadence' : 'Save Ritual to Cadence'}
            </motion.button>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
