import { CadenceState, FrictionLevel, Habit, JournalEntry, LogsByDate } from '../types/cadence';
import { addDays, getLocalTodayISO } from './dateUtils';

export const STARTER_HABITS: Habit[] = [
  {
    id: 'h1',
    name: 'Morning Sunlight Walk',
    cue: '10 mins outside before checking messages',
    archetype: 'ritual',
    window: 'Morning',
    target: 1,
    unit: '',
    baseMomentum: 91.4,
    bestVelocity: 94.8,
    gracePerWeek: 1,
  },
  {
    id: 'h2',
    name: 'Deep Work Session',
    cue: 'Single-tasking block with phone in another room',
    archetype: 'timed',
    window: 'Morning',
    target: 90,
    unit: 'm',
    baseMomentum: 84.6,
    bestVelocity: 89.2,
    gracePerWeek: 1,
  },
  {
    id: 'h3',
    name: 'Hydration',
    cue: 'Mineral water across the day',
    archetype: 'quantified',
    window: 'Anytime',
    target: 2.5,
    step: 0.25,
    unit: 'L',
    baseMomentum: 82.4,
    bestVelocity: 88.0,
    gracePerWeek: 1,
  },
  {
    id: 'h4',
    name: 'Mobility & Decompression',
    cue: 'Thoracic spine & hip opener between blocks',
    archetype: 'timed',
    window: 'Midday',
    target: 15,
    unit: 'm',
    baseMomentum: 66.5,
    bestVelocity: 74.0,
    gracePerWeek: 2,
  },
  {
    id: 'h5',
    name: 'No Caffeine After 2 PM',
    cue: 'Protect deep sleep architecture',
    archetype: 'restraint',
    window: 'Midday',
    target: 1,
    unit: '',
    baseMomentum: 88.0,
    bestVelocity: 92.5,
    gracePerWeek: 1,
  },
  {
    id: 'h6',
    name: 'Read Non-Fiction',
    cue: 'Paper book before winding down',
    archetype: 'quantified',
    window: 'Evening',
    target: 25,
    step: 5,
    unit: 'pages',
    baseMomentum: 78.2,
    bestVelocity: 85.1,
    gracePerWeek: 1,
  },
  {
    id: 'h7',
    name: 'Zero Screens in Bed',
    cue: 'Phone docks on kitchen counter at 10 PM',
    archetype: 'restraint',
    window: 'Evening',
    target: 1,
    unit: '',
    baseMomentum: 54.3,
    bestVelocity: 64.0,
    gracePerWeek: 2,
  },
];

function pseudoRand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function createSeedData(todayISO: string = getLocalTodayISO()): CadenceState {
  const habits: Habit[] = STARTER_HABITS.map((h) => ({ ...h }));

  const notesPool = [
    { habitId: 'h1', offset: -2, text: 'Crisp air at 7:15 AM — felt alert immediately.' },
    { habitId: 'h2', offset: -1, text: 'Drafted full architecture spec without context switching.' },
    { habitId: 'h4', offset: -4, text: 'Shoulders felt tight after back-to-back calls, 15m helped.' },
    { habitId: 'h5', offset: -3, text: 'Switched to roasted barley tea at 2:30 PM.' },
    { habitId: 'h6', offset: -5, text: 'Finished chapter on Braun industrial design principles.' },
    { habitId: 'h7', offset: -1, text: 'Left phone in hallway; read 12 pages instead.' },
    { habitId: 'h7', offset: -6, text: 'Slipped due to late flight arrival, back on track tonight.' },
  ];

  const logs: LogsByDate = {};
  const frictions: FrictionLevel[] = ['Flow', 'Steady', 'Heavy'];

  for (let i = -89; i <= 0; i++) {
    const date = addDays(todayISO, i);
    const isRestPause = i >= -23 && i <= -21; // Intentional 3-day rest pause 3 weeks ago
    logs[date] = {};

    habits.forEach((h, hIdx) => {
      const r = pseudoRand((i + 100) * 13 + hIdx * 7);
      if (isRestPause) {
        logs[date][h.id] = {
          value: 0,
          completed: false,
          rest: true,
          friction: null,
          trigger: null,
          note: i === -22 && hIdx === 0 ? 'Intentional recovery pause during travel.' : '',
        };
        return;
      }

      if (i === 0) {
        // Today's realistic Mid-Day Active state
        if (h.id === 'h1') {
          logs[date][h.id] = {
            value: 1,
            completed: true,
            rest: false,
            friction: 'Flow',
            trigger: null,
            note: 'Clear morning light at 7:20 AM.',
          };
        } else if (h.id === 'h3') {
          logs[date][h.id] = {
            value: 1.6,
            completed: false,
            rest: false,
            friction: 'Steady',
            trigger: null,
            note: '',
          };
        } else if (h.id === 'h5' || h.id === 'h7') {
          logs[date][h.id] = {
            value: 1,
            completed: false,
            intact: true,
            slipped: false,
            rest: false,
            friction: null,
            trigger: null,
            note: '',
          };
        } else {
          logs[date][h.id] = {
            value: 0,
            completed: false,
            rest: false,
            friction: null,
            trigger: null,
            note: '',
          };
        }
        return;
      }

      const threshold = h.baseMomentum / 105;
      const hit = r < threshold;
      const friction = hit
        ? frictions[Math.floor(pseudoRand(i * 31 + hIdx) * (h.id === 'h7' ? 3 : 2.2))]
        : null;

      let val = 0;
      if (h.archetype === 'quantified') {
        if (hit) {
          val = Number((h.target + (r < 0.25 ? h.step || 1 : 0)).toFixed(2));
        } else {
          val = r < threshold + 0.18 ? Number((h.target * 0.6).toFixed(2)) : 0;
        }
      } else if (h.archetype === 'timed') {
        val = hit ? h.target : r < threshold + 0.15 ? Math.round(h.target * 0.5) : 0;
      } else {
        val = hit ? 1 : 0;
      }

      const matchedNote = notesPool.find((n) => n.habitId === h.id && n.offset === i);
      logs[date][h.id] = {
        value: val,
        completed: hit,
        intact: h.archetype === 'restraint' ? hit : undefined,
        slipped: h.archetype === 'restraint' && !hit,
        trigger: h.archetype === 'restraint' && !hit ? 'Fatigue' : null,
        rest: false,
        friction,
        note: matchedNote ? matchedNote.text : '',
      };
    });
  }

  const journalSeeds: Array<{
    offset: number;
    mood: JournalEntry['mood'];
    energy: JournalEntry['energy'];
    prompt: string;
    body: string;
    carryForward: string;
  }> = [
    {
      offset: 0,
      mood: 'Clear',
      energy: 4,
      prompt: 'What created the most ease today?',
      body: 'Stepping outside before opening messages set an unhurried baseline. Hydration stayed steady through the morning block.',
      carryForward: 'Keep phone docked in the kitchen before 10 PM.',
    },
    {
      offset: -1,
      mood: 'Grounded',
      energy: 4,
      prompt: 'Where did momentum feel natural?',
      body: 'Drafted the full architecture spec in a single 90-minute window without tab switching. Reading paper pages before sleep worked smoothly.',
      carryForward: 'Start deep work within 30 minutes of sunlight walk.',
    },
    {
      offset: -2,
      mood: 'Quiet',
      energy: 3,
      prompt: 'What friction surfaced, and how did you respond?',
      body: 'Crisp air at 7:15 AM helped cut through early sluggishness. Kept midday expectations light rather than forcing extra blocks.',
      carryForward: 'Use a 15-minute decompression stretch between afternoon calls.',
    },
    {
      offset: -4,
      mood: 'Tired',
      energy: 2,
      prompt: 'What needed protection today?',
      body: 'Shoulders felt tight after back-to-back sessions. Switching to roasted barley tea after 2 PM kept evening sleep intact.',
      carryForward: 'Honor energy dips without compensating with late caffeine.',
    },
    {
      offset: -6,
      mood: 'Restless',
      energy: 3,
      prompt: 'What did a slip teach you without judgment?',
      body: 'Late flight arrival threw off the evening wind-down and I scrolled in bed. Logged it cleanly and reset the boundary for tonight.',
      carryForward: 'Pack a paperback for travel evenings.',
    },
  ];

  const journal: Record<string, JournalEntry> = {};
  for (const item of journalSeeds) {
    const d = addDays(todayISO, item.offset);
    journal[d] = {
      date: d,
      mood: item.mood,
      energy: item.energy,
      prompt: item.prompt,
      body: item.body,
      carryForward: item.carryForward,
      updatedAt: `${d}T20:30:00Z`,
    };
  }

  return {
    theme: 'alabaster',
    selectedDate: todayISO,
    phaseFilter: 'All',
    hideSettled: false,
    expandedHabitId: null,
    wireframeMode: false,
    habits,
    logs,
    journal,
  };
}
