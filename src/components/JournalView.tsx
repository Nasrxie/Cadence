import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, RefreshCw, Search, Trash2 } from 'lucide-react';
import { JournalEntry, JournalMood } from '../types/cadence';
import { useCadence } from '../context/CadenceContext';
import {
  addDays,
  formatDateEditorial,
  formatShortDate,
} from '../engine/dateUtils';
import {
  computeCompositeMomentum,
  getDayIntensity,
} from '../engine/momentum';
import { getThemeMeta } from '../engine/themes';
import { ThemePicker } from './ThemePicker';

interface JournalViewProps {
  onJumpToDate: (dateISO: string) => void;
}

const MOODS: JournalMood[] = ['Grounded', 'Clear', 'Quiet', 'Restless', 'Tired'];

const REFLECTION_PROMPTS: string[] = [
  'What created the most ease today?',
  'Where did friction show up, and how did you meet it?',
  'Which ritual acted as an anchor for the rest of your day?',
  'What are you protecting tomorrow?',
  'What did a slow moment or rest pause give back to you?',
];

export const JournalView: React.FC<JournalViewProps> = ({ onJumpToDate }) => {
  const {
    state,
    todayISO,
    saveJournalEntry,
    deleteJournalEntry,
  } = useCadence();

  const [activeDate, setActiveDate] = useState<string>(state.selectedDate || todayISO);
  const [searchQuery, setSearchQuery] = useState('');
  const [moodFilter, setMoodFilter] = useState<'All' | JournalMood>('All');
  const [showThemeBar, setShowThemeBar] = useState(false);

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits]
  );

  const recentDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(todayISO, i - 6)),
    [todayISO]
  );

  const currentEntry: JournalEntry = state.journal[activeDate] || {
    date: activeDate,
    mood: 'Grounded',
    energy: 3,
    prompt: REFLECTION_PROMPTS[0],
    body: '',
    carryForward: '',
    updatedAt: '',
  };

  const dayComposite = computeCompositeMomentum(activeHabits, state.logs, activeDate, todayISO);
  const dayIntensity = getDayIntensity(activeHabits, state.logs, activeDate, todayISO);

  // Pull inline notes from HabitCards on activeDate
  const ritualNotesForDay = useMemo(() => {
    const dayLogs = state.logs[activeDate] || {};
    const list: Array<{ habitId: string; name: string; note: string; friction?: string | null }> = [];
    for (const h of activeHabits) {
      const l = dayLogs[h.id];
      if (l?.note && l.note.trim()) {
        list.push({
          habitId: h.id,
          name: h.name,
          note: l.note,
          friction: l.friction,
        });
      }
    }
    return list;
  }, [activeDate, activeHabits, state.logs]);

  // All saved entries sorted newest first
  const archiveEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(state.journal)
      .filter((entry) => entry.body.trim().length > 0 || entry.carryForward.trim().length > 0)
      .filter((entry) => (moodFilter === 'All' ? true : entry.mood === moodFilter))
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.body.toLowerCase().includes(q) ||
          entry.carryForward.toLowerCase().includes(q) ||
          entry.prompt.toLowerCase().includes(q) ||
          entry.mood.toLowerCase().includes(q) ||
          entry.date.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.journal, searchQuery, moodFilter]);

  const cyclePrompt = () => {
    const idx = REFLECTION_PROMPTS.indexOf(currentEntry.prompt);
    const nextPrompt = REFLECTION_PROMPTS[(idx + 1) % REFLECTION_PROMPTS.length];
    saveJournalEntry(activeDate, { prompt: nextPrompt });
  };

  const themeMeta = getThemeMeta(state.theme);

  return (
    <div className="max-w-[760px] mx-auto px-xl pt-xl pb-[120px] flex flex-col gap-xl">
      {/* Header */}
      <header className="flex items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
            Reflection Archive
          </span>
          <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface">
            Journal
          </h1>
        </div>
        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={() => setShowThemeBar((v) => !v)}
            className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm"
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/20"
              style={{ backgroundColor: themeMeta.signalHex }}
            />
            <span>{themeMeta.shortName}</span>
          </button>
          <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
            {archiveEntries.length} entries
          </span>
        </div>
      </header>

      <AnimatePresence>
        {showThemeBar && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="p-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
                Choose Surface Palette
              </span>
              <ThemePicker onSelect={() => setShowThemeBar(false)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 7-Day Date Strip */}
      <section className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs">
        {recentDates.map((dISO) => {
          const isSelected = dISO === activeDate;
          const hasEntry = Boolean(state.journal[dISO]?.body?.trim());
          return (
            <button
              key={dISO}
              type="button"
              onClick={() => setActiveDate(dISO)}
              className={`flex-shrink-0 px-md py-xs rounded-full border font-mono text-mono-sm flex items-center gap-xs transition-colors ${
                isSelected
                  ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                  : 'bg-light-surface-card dark:bg-dark-surface-card border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface'
              }`}
            >
              <span>{dISO === todayISO ? 'Today' : formatShortDate(dISO)}</span>
              {hasEntry && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isSelected
                      ? 'bg-light-signal dark:bg-dark-signal'
                      : 'bg-light-signal/70 dark:bg-dark-signal/70'
                  }`}
                />
              )}
            </button>
          );
        })}
      </section>

      {/* Active Day Reflection Editor */}
      <section className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-lg">
        <div className="flex items-start justify-between gap-md flex-wrap">
          <div>
            <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
              {activeDate}
            </span>
            <h2 className="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              {formatDateEditorial(activeDate)}
            </h2>
          </div>

          <div className="flex items-center gap-sm">
            <div className="px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well font-mono text-mono-sm tabular-nums flex items-center gap-sm">
              <span className="text-light-primary dark:text-dark-signal">
                {dayComposite.score.toFixed(1)}
              </span>
              <span className="text-light-ink-muted dark:text-dark-ink-muted">·</span>
              <span className="text-light-ink-secondary dark:text-dark-ink-secondary">
                {dayIntensity.allRest
                  ? 'Rest Shield'
                  : `${dayIntensity.completed}/${dayIntensity.total} settled`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onJumpToDate(activeDate)}
              title="Open this day in Today view"
              className="w-8 h-8 rounded-full bg-light-surface-well dark:bg-dark-surface-well flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* State of Mind & Energy */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md pt-sm border-t border-light-outline dark:border-dark-outline">
          <div className="flex flex-wrap items-center gap-xs">
            {MOODS.map((m) => {
              const active = currentEntry.mood === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => saveJournalEntry(activeDate, { mood: m })}
                  className={`px-md py-xs rounded-full border font-label text-label-sm transition-colors ${
                    active
                      ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                      : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-on-surface'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-sm">
            <span className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
              Energy
            </span>
            <div className="flex items-center gap-xs" role="group" aria-label="Energy level">
              {([1, 2, 3, 4, 5] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => saveJournalEntry(activeDate, { energy: lvl })}
                  aria-label={`Energy ${lvl} of 5`}
                  className={`w-3.5 h-3.5 rounded-full transition-transform hover:scale-110 ${
                    lvl <= currentEntry.energy
                      ? 'bg-light-calm dark:bg-dark-calm'
                      : 'bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Gentle Prompt */}
        <div className="flex items-center justify-between gap-sm px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well">
          <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface italic">
            “{currentEntry.prompt}”
          </p>
          <button
            type="button"
            onClick={cyclePrompt}
            title="Cycle reflection prompt"
            className="inline-flex items-center gap-xs font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary hover:text-light-primary dark:hover:text-dark-signal flex-shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Prompt</span>
          </button>
        </div>

        {/* Reflection Textarea */}
        <textarea
          rows={4}
          value={currentEntry.body}
          onChange={(e) => saveJournalEntry(activeDate, { body: e.target.value })}
          placeholder="Write quietly about how the day felt, what flowed, or what needed space..."
          className="w-full resize-y px-lg py-md rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md leading-relaxed text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
        />

        {/* Carry Forward */}
        <div className="flex flex-col gap-xs">
          <label
            htmlFor="carry-forward-input"
            className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary"
          >
            Carry Forward
          </label>
          <input
            id="carry-forward-input"
            type="text"
            value={currentEntry.carryForward}
            onChange={(e) => saveJournalEntry(activeDate, { carryForward: e.target.value })}
            placeholder="One quiet intention for tomorrow..."
            className="w-full px-md py-sm rounded-md bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-body text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
          />
        </div>

        {/* Linked Ritual Micro-Notes */}
        {ritualNotesForDay.length > 0 && (
          <div className="pt-md border-t border-light-outline dark:border-dark-outline flex flex-col gap-sm">
            <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
              Ritual Notes Logged ({ritualNotesForDay.length})
            </span>
            <div className="flex flex-col gap-xs">
              {ritualNotesForDay.map((rn) => (
                <div
                  key={rn.habitId}
                  className="px-md py-sm rounded-md bg-light-surface-well/70 dark:bg-dark-surface-well/70 flex items-baseline justify-between gap-md"
                >
                  <div className="min-w-0">
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-signal mr-sm">
                      {rn.name}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {rn.note}
                    </span>
                  </div>
                  {rn.friction && (
                    <span className="font-label text-label-sm text-light-ink-muted dark:text-dark-ink-muted flex-shrink-0">
                      {rn.friction}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Past Reflections Archive */}
      <section className="flex flex-col gap-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-sm">
          <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
            Past Reflections
          </h2>
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-light-ink-muted dark:text-dark-ink-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search journal entries..."
              className="w-full pl-8 pr-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-body text-body-sm focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
            />
          </div>
        </div>

        <div className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs">
          {(['All', ...MOODS] as const).map((mf) => {
            const active = moodFilter === mf;
            return (
              <button
                key={mf}
                type="button"
                onClick={() => setMoodFilter(mf)}
                className={`px-md py-xs rounded-full border font-label text-label-sm whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-light-on-surface dark:bg-dark-on-surface text-light-surface dark:text-dark-surface border-transparent'
                    : 'border-light-outline dark:border-dark-outline text-light-ink-secondary dark:text-dark-ink-secondary'
                }`}
              >
                {mf}
              </button>
            );
          })}
        </div>

        {archiveEntries.length === 0 ? (
          <div className="p-2xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-center">
            <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
              No journal reflections match this filter yet.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-md">
            {archiveEntries.map((entry) => {
              const isEditing = entry.date === activeDate;
              const entryMomentum = computeCompositeMomentum(
                activeHabits,
                state.logs,
                entry.date,
                todayISO
              );
              return (
                <article
                  key={entry.date}
                  className={`p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border transition-colors flex flex-col gap-sm ${
                    isEditing
                      ? 'border-light-primary dark:border-dark-signal'
                      : 'border-light-outline dark:border-dark-outline'
                  }`}
                >
                  <div className="flex items-center justify-between gap-sm flex-wrap">
                    <div className="flex items-center gap-sm">
                      <button
                        type="button"
                        onClick={() => setActiveDate(entry.date)}
                        className="font-title text-title-sm hover:text-light-primary dark:hover:text-dark-signal transition-colors"
                      >
                        {formatDateEditorial(entry.date)}
                      </button>
                      <span className="px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                        {entry.mood}
                      </span>
                    </div>
                    <div className="flex items-center gap-sm">
                      <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums">
                        {entryMomentum.score.toFixed(1)}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteJournalEntry(entry.date)}
                        aria-label={`Delete journal entry for ${entry.date}`}
                        className="text-light-ink-muted dark:text-dark-ink-muted hover:text-light-primary dark:hover:text-dark-signal transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {entry.body && (
                    <p
                      onClick={() => setActiveDate(entry.date)}
                      className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface cursor-pointer leading-relaxed"
                    >
                      {entry.body}
                    </p>
                  )}

                  {entry.carryForward && (
                    <div className="pt-xs border-t border-light-outline dark:border-dark-outline flex items-center justify-between gap-sm">
                      <span className="font-body text-body-sm text-light-calm dark:text-dark-calm">
                        Carry forward: {entry.carryForward}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveDate(entry.date)}
                        className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary hover:underline flex-shrink-0"
                      >
                        Edit
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
