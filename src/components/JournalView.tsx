import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Search, Trash2, Globe } from 'lucide-react';
import { JournalEntry, JournalMood } from '../types/cadence';
import { useAuth } from '../context/AuthContext';
import { useCadence } from '../context/CadenceContext';
import {
  addDays,
  formatDateEditorial,
  formatShortDate,
} from '../engine/dateUtils';
import { getDayIntensity } from '../engine/momentum';
import { getThemeMeta } from '../engine/themes';
import { ThemePicker } from './ThemePicker';
import { VisibilityPill } from './VisibilityPill';

const MOODS: JournalMood[] = ['Grounded', 'Clear', 'Quiet', 'Restless', 'Tired'];

export const JournalView: React.FC = () => {
  const { user } = useAuth();
  const {
    state,
    todayISO,
    saveJournalEntry,
    deleteJournalEntry,
  } = useCadence();

  const [activeKey, setActiveKey] = useState<string>(state.selectedDate || todayISO);
  const [searchQuery, setSearchQuery] = useState('');
  const [showThemeBar, setShowThemeBar] = useState(false);
  const dateStripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveKey(state.selectedDate || todayISO);
  }, [state.selectedDate, todayISO]);

  useEffect(() => {
    if (dateStripRef.current) {
      dateStripRef.current.scrollLeft = dateStripRef.current.scrollWidth;
    }
  }, []);

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits]
  );

  const recentDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(todayISO, i - 6)),
    [todayISO]
  );

  const currentEntry: JournalEntry = state.journal[activeKey] || {
    id: activeKey,
    date: /^\d{4}-\d{2}-\d{2}$/.test(activeKey) ? activeKey : todayISO,
    title: '',
    mood: 'Grounded',
    body: '',
    updatedAt: '',
  };

  const activeDate = currentEntry.date;
  const dayIntensity = getDayIntensity(activeHabits, state.logs, activeDate, todayISO);

  // All saved entries sorted newest first
  const archiveEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.entries(state.journal)
      .map(([key, entry]) => ({ key, entry }))
      .filter(
        ({ entry }) =>
          (entry.title || '').trim().length > 0 ||
          entry.body.trim().length > 0 ||
          (entry.carryForward || '').trim().length > 0
      )
      .filter(({ entry }) => {
        if (!q) return true;
        return (
          (entry.title || '').toLowerCase().includes(q) ||
          entry.body.toLowerCase().includes(q) ||
          (entry.carryForward || '').toLowerCase().includes(q) ||
          entry.mood.toLowerCase().includes(q) ||
          entry.date.includes(q)
        );
      })
      .sort((a, b) => {
        const dateDiff = b.entry.date.localeCompare(a.entry.date);
        if (dateDiff !== 0) return dateDiff;
        return (b.entry.updatedAt || '').localeCompare(a.entry.updatedAt || '');
      });
  }, [state.journal, searchQuery]);

  const handleSelectDatePill = (dISO: string) => {
    if (state.journal[dISO]) {
      setActiveKey(dISO);
      return;
    }
    const existingForDate = Object.entries(state.journal).find(
      ([, entry]) => entry.date === dISO
    );
    setActiveKey(existingForDate ? existingForDate[0] : dISO);
  };

  const handleCreateNewNote = () => {
    const newKey = `note_${Date.now()}`;
    saveJournalEntry(newKey, {
      id: newKey,
      date: activeDate,
      title: '',
      mood: 'Grounded',
      body: '',
    });
    setActiveKey(newKey);
  };

  const themeMeta = getThemeMeta(state.theme);

  return (
    <div className="w-full max-w-[760px] mx-auto px-lg sm:px-xl pt-xl pb-[120px] flex flex-col gap-xl overflow-x-clip">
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
          <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums whitespace-nowrap">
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

      {/* 7-Day Date Strip + New Note */}
      <section className="flex items-center justify-between gap-sm min-w-0">
        <div
          ref={dateStripRef}
          className="flex items-center gap-xs overflow-x-auto no-scrollbar pb-xs flex-1 min-w-0"
        >
          {recentDates.map((dISO) => {
            const isSelected = activeDate === dISO;
            const hasEntry = Object.values(state.journal).some(
              (e) =>
                e.date === dISO &&
                ((e.title || '').trim().length > 0 || e.body.trim().length > 0)
            );
            return (
              <button
                key={dISO}
                type="button"
                onClick={() => handleSelectDatePill(dISO)}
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
        </div>

        <button
          type="button"
          onClick={handleCreateNewNote}
          className="flex-shrink-0 inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 transition-opacity"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Note</span>
        </button>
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

          <div className="flex items-center gap-sm flex-wrap">
            {Boolean(user) && (
              <VisibilityPill
                compact
                isPublic={Boolean(currentEntry.isPublic)}
                labelPrefix="Note"
                onChange={(nextPublic) =>
                  saveJournalEntry(activeKey, {
                    date: activeDate,
                    isPublic: nextPublic,
                  })
                }
              />
            )}
            {activeHabits.length > 0 && (
              <div className="px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well font-mono text-mono-sm tabular-nums text-light-ink-secondary dark:text-dark-ink-secondary">
                {dayIntensity.allRest
                  ? 'Rest Shield'
                  : `${dayIntensity.completed}/${dayIntensity.total} settled`}
              </div>
            )}
          </div>
        </div>

        {/* Mood */}
        <div className="flex flex-wrap items-center gap-xs pt-sm border-t border-light-outline dark:border-dark-outline">
          {MOODS.map((m) => {
            const active = currentEntry.mood === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() =>
                  saveJournalEntry(activeKey, { date: activeDate, mood: m })
                }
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

        {/* Note Title + Reflection Textarea */}
        <div className="flex flex-col gap-md">
          <input
            type="text"
            value={currentEntry.title || ''}
            onChange={(e) =>
              saveJournalEntry(activeKey, {
                date: activeDate,
                title: e.target.value,
              })
            }
            placeholder="Title your note..."
            className="w-full bg-transparent border-0 border-b border-light-outline dark:border-dark-outline px-0 py-xs font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:ring-0 focus:border-light-primary dark:focus:border-dark-signal"
          />

          <textarea
            rows={4}
            value={currentEntry.body}
            onChange={(e) =>
              saveJournalEntry(activeKey, {
                date: activeDate,
                body: e.target.value,
              })
            }
            placeholder="Write quietly about how the day felt, what flowed, or what needed space..."
            className="w-full resize-y px-lg py-md rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md leading-relaxed text-light-on-surface dark:text-dark-on-surface placeholder:text-light-ink-muted dark:placeholder:text-dark-ink-muted focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
          />
        </div>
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
              placeholder="Search notes..."
              className="w-full pl-8 pr-md py-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-body text-body-sm focus:outline-none focus:border-light-primary dark:focus:border-dark-signal"
            />
          </div>
        </div>

        {archiveEntries.length === 0 ? (
          <div className="p-2xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-center">
            <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
              {searchQuery.trim()
                ? 'No notes match this search.'
                : 'No notes saved yet.'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-md">
            {archiveEntries.map(({ key, entry }) => {
              const isEditing = key === activeKey;
              return (
                <article
                  key={key}
                  onClick={() => setActiveKey(key)}
                  className={`p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border transition-colors cursor-pointer flex flex-col gap-sm ${
                    isEditing
                      ? 'border-light-primary dark:border-dark-signal'
                      : 'border-light-outline dark:border-dark-outline hover:border-light-ink-muted dark:hover:border-dark-ink-muted'
                  }`}
                >
                  <div className="flex items-start justify-between gap-sm">
                    <div className="flex flex-col gap-xs min-w-0">
                      <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                        {entry.title?.trim() || 'Untitled Note'}
                      </h3>
                      <div className="flex items-center gap-sm flex-wrap">
                        <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
                          {formatDateEditorial(entry.date)}
                        </span>
                        <span className="px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
                          {entry.mood}
                        </span>
                        {Boolean(user) && entry.isPublic && (
                          <span className="inline-flex items-center gap-1 px-sm py-0.5 rounded-full bg-light-calm/10 dark:bg-dark-calm/15 font-label text-label-sm text-light-calm dark:text-dark-calm">
                            <Globe className="w-3 h-3" />
                            Public
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteJournalEntry(key);
                        if (activeKey === key) setActiveKey(todayISO);
                      }}
                      aria-label={`Delete note ${entry.title || entry.date}`}
                      className="text-light-ink-muted dark:text-dark-ink-muted hover:text-light-primary dark:hover:text-dark-signal transition-colors flex-shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {entry.body && (
                    <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                      {entry.body}
                    </p>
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
