import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { TimeframeOption } from '../types/cadence';
import { useCadence } from '../context/CadenceContext';
import {
  computeBehavioralInsights,
  getCircadianStats,
  getDayIntensity,
  getVelocitySeries,
} from '../engine/momentum';
import { formatDateEditorial } from '../engine/dateUtils';
import { getThemeMeta } from '../engine/themes';
import { ThemePicker } from './ThemePicker';

interface DynamicsViewProps {
  onJumpToDate: (dateISO: string) => void;
}

const TIMEFRAMES: TimeframeOption[] = ['14D', '30D', '90D', 'All'];

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length < 2) return '';
  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export const DynamicsView: React.FC<DynamicsViewProps> = ({ onJumpToDate }) => {
  const { state, todayISO } = useCadence();
  const [timeframe, setTimeframe] = useState<TimeframeOption>('30D');
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [matrixSelectedDate, setMatrixSelectedDate] = useState<string | null>(null);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const themeMeta = getThemeMeta(state.theme);
  const isManor = state.theme === 'manor';

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits]
  );

  const daysMap: Record<TimeframeOption, number> = {
    '14D': 14,
    '30D': 30,
    '90D': 90,
    All: 90,
  };

  const series = useMemo(
    () => getVelocitySeries(activeHabits, state.logs, daysMap[timeframe], todayISO),
    [activeHabits, state.logs, timeframe, todayISO]
  );

  const matrixSeries = useMemo(
    () => getVelocitySeries(activeHabits, state.logs, 84, todayISO),
    [activeHabits, state.logs, todayISO]
  );

  const latest = series[series.length - 1] || {
    momentum: 0,
    completed: 0,
    total: activeHabits.length,
    avgFriction: 'Steady' as const,
    date: todayISO,
    allRest: false,
    ratio: 0,
    overflow: false,
  };

  const activePt = scrubIndex !== null && series[scrubIndex] ? series[scrubIndex] : latest;

  const W = 340;
  const H = 150;
  const padX = 8;
  const padY = 14;

  const coords = series.map((pt, idx) => ({
    x: padX + (idx / Math.max(1, series.length - 1)) * (W - padX * 2),
    y: padY + (1 - Math.max(0, Math.min(1, (pt.momentum - 35) / 65))) * (H - padY * 2),
  }));

  const linePath = buildSmoothPath(coords);
  const areaPath =
    linePath && coords.length
      ? `${linePath} L ${coords[coords.length - 1].x} ${H} L ${coords[0].x} ${H} Z`
      : '';
  const activeCoord =
    scrubIndex !== null && coords[scrubIndex]
      ? coords[scrubIndex]
      : coords[coords.length - 1];

  const windowStats = useMemo(
    () => getCircadianStats(activeHabits, state.logs, series, todayISO),
    [activeHabits, state.logs, series, todayISO]
  );

  const frictionCounts = useMemo(() => {
    const activeIds = new Set(activeHabits.map((h) => h.id));
    let flow = 0;
    let steady = 0;
    let heavy = 0;
    for (const s of series) {
      const dl = state.logs[s.date] || {};
      for (const [hId, l] of Object.entries(dl)) {
        if (!activeIds.has(hId)) continue;
        if (l.friction === 'Flow') flow++;
        else if (l.friction === 'Steady') steady++;
        else if (l.friction === 'Heavy') heavy++;
      }
    }
    const rawTotal = flow + steady + heavy;
    const total = Math.max(1, rawTotal);
    return {
      flowPct: Math.round((flow / total) * 100),
      steadyPct: Math.round((steady / total) * 100),
      heavyPct: Math.round((heavy / total) * 100),
      hasData: rawTotal > 0,
    };
  }, [activeHabits, series, state.logs]);

  const insights = useMemo(
    () => computeBehavioralInsights(activeHabits, state.logs, todayISO),
    [activeHabits, state.logs, todayISO]
  );

  const selectedMatrixIntensity = useMemo(() => {
    if (!matrixSelectedDate) return null;
    return getDayIntensity(activeHabits, state.logs, matrixSelectedDate, todayISO);
  }, [activeHabits, state.logs, matrixSelectedDate, todayISO]);

  const handleScrub = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || !series.length) return;
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setScrubIndex(Math.round(ratio * (series.length - 1)));
  };

  return (
    <div className="w-full max-w-[1040px] mx-auto px-lg sm:px-xl pt-xl pb-[120px] flex flex-col gap-xl overflow-x-clip">
      <header className="flex items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
            Telemetry Studio
          </span>
          <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface">
            Dynamics
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowThemePicker((v) => !v)}
          className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-on-surface-well dark:text-dark-on-surface-well"
        >
          <span
            className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/20"
            style={{ backgroundColor: themeMeta.signalHex }}
          />
          <span>{themeMeta.shortName}</span>
        </button>
      </header>

      {showThemePicker && (
        <div className="p-md rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
          <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
            Surface Palette
          </span>
          <ThemePicker onSelect={() => setShowThemePicker(false)} />
        </div>
      )}

      {activeHabits.length === 0 ? (
        <section className="py-3xl px-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col items-center text-center gap-sm">
          <h2 className="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            No telemetry yet
          </h2>
          <p className="font-body text-body-md text-light-ink-secondary dark:text-dark-ink-secondary max-w-md">
            Add and log rituals on Today to see momentum velocity, consistency, and behavioral patterns.
          </p>
        </section>
      ) : (
        <>
          {/* Timeframe Selector */}
      <div
        role="tablist"
        aria-label="Timeframe"
        className="inline-flex self-start items-center p-xs rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline gap-xs"
      >
        {TIMEFRAMES.map((tf) => {
          const active = timeframe === tf;
          return (
            <button
              key={tf}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTimeframe(tf);
                setScrubIndex(null);
              }}
              className={`relative px-md py-xs rounded-full font-mono text-mono-sm transition-colors ${
                active
                  ? isManor
                    ? 'text-dark-surface'
                    : 'text-light-on-surface dark:text-dark-on-surface'
                  : 'text-light-on-surface-well dark:text-dark-on-surface-well opacity-75 hover:opacity-100'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="tf-active-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  className={`absolute inset-0 rounded-full -z-10 ${
                    isManor
                      ? 'bg-dark-on-surface'
                      : 'bg-light-surface-card dark:bg-dark-surface-card'
                  }`}
                />
              )}
              <span className="relative z-10">{tf}</span>
            </button>
          );
        })}
      </div>

      {/* Hero Chart: Momentum Velocity Curve */}
      <section className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-md">
        <div className="flex items-start justify-between gap-md">
          <div>
            <span className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
              Momentum Velocity
            </span>
            <div className="flex items-baseline gap-sm mt-xs">
              <span className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {activePt.momentum.toFixed(1)}
              </span>
              <span className="font-mono text-mono-sm text-light-ink-secondary dark:text-dark-ink-secondary tabular-nums">
                {activePt.date}
              </span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-xs">
            <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums">
              {activePt.completed}/{activePt.total} rituals
            </span>
            <span
              className={`font-label text-label-sm ${
                activePt.allRest
                  ? 'text-light-calm dark:text-dark-calm'
                  : 'text-light-ink-secondary dark:text-dark-ink-secondary'
              }`}
            >
              {activePt.allRest ? 'Rest Day Shield' : `${activePt.avgFriction} Friction`}
            </span>
          </div>
        </div>

        <div className="relative w-full">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            onPointerMove={(e) => handleScrub(e.clientX)}
            onPointerDown={(e) => handleScrub(e.clientX)}
            onPointerLeave={() => setScrubIndex(null)}
            className="w-full h-44 overflow-hidden cursor-crosshair select-none touch-none"
          >
            <defs>
              <linearGradient id="velGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={themeMeta.signalHex} stopOpacity="0.22" />
                <stop offset="100%" stopColor={themeMeta.signalHex} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="manorVelStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#7A1224" />
                <stop offset="100%" stopColor="#E02E4A" />
              </linearGradient>
            </defs>

            {series.map((pt, idx) => {
              const bx = coords[idx].x - 1.5;
              const bh = Math.max(2, pt.ratio * 28);
              return (
                <rect
                  key={pt.date}
                  x={bx}
                  y={H - bh}
                  width="3"
                  height={bh}
                  rx="1.5"
                  className={
                    pt.allRest
                      ? 'fill-light-calm/40 dark:fill-dark-calm/40'
                      : 'fill-light-ink-muted/25 dark:fill-dark-ink-muted/30'
                  }
                />
              );
            })}

            {areaPath && <path d={areaPath} fill="url(#velGrad)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={isManor ? 'url(#manorVelStroke)' : undefined}
                className={isManor ? undefined : 'stroke-light-signal dark:stroke-dark-signal'}
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}

            {activeCoord && (
              <>
                <line
                  x1={activeCoord.x}
                  y1={0}
                  x2={activeCoord.x}
                  y2={H}
                  className="stroke-light-ink-muted dark:stroke-dark-ink-muted"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r="4.5"
                  className="fill-light-signal dark:fill-dark-signal stroke-light-surface-card dark:stroke-dark-surface-card"
                  strokeWidth="2"
                />
              </>
            )}
          </svg>
          <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary mt-xs">
            Drag or hover across curve to inspect daily telemetry.
          </p>
        </div>
      </section>

      {/* 12-Week Consistency Matrix */}
      <section className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-md">
        <div className="flex items-center justify-between gap-sm flex-wrap">
          <h2 className="font-title text-title-sm">12-Week Consistency Matrix</h2>
          {matrixSelectedDate && selectedMatrixIntensity ? (
            <div className="flex items-center gap-sm">
              <span className="font-mono text-mono-sm text-light-primary dark:text-dark-signal tabular-nums">
                {formatDateEditorial(matrixSelectedDate)} · {selectedMatrixIntensity.completed}/
                {selectedMatrixIntensity.total}
              </span>
              <button
                type="button"
                onClick={() => onJumpToDate(matrixSelectedDate)}
                className="inline-flex items-center gap-xs px-sm py-0.5 rounded-full bg-light-surface-well dark:bg-dark-surface-well font-label text-label-sm hover:text-light-primary dark:hover:text-dark-signal"
              >
                <span>Open</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <span className="font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
              Tap tile to inspect
            </span>
          )}
        </div>

        <div className="grid grid-cols-12 gap-xs sm:gap-sm">
          {matrixSeries.map((pt) => {
            const isSelected = matrixSelectedDate === pt.date;
            let tileCls =
              'w-3 h-3 rounded-full bg-light-ink-muted/25 dark:bg-dark-ink-muted/30';
            if (pt.allRest) {
              tileCls =
                'w-3.5 h-3.5 rounded-full border-2 border-light-calm dark:border-dark-calm bg-transparent';
            } else if (pt.overflow) {
              tileCls =
                'w-3.5 h-3.5 rounded-full bg-light-signal dark:bg-dark-signal ring-2 ring-light-signal/30 dark:ring-dark-signal/30 ring-offset-1 ring-offset-light-surface-card dark:ring-offset-dark-surface-card';
            } else if (pt.ratio >= 0.85) {
              tileCls = 'w-3.5 h-3.5 rounded-full bg-light-signal dark:bg-dark-signal';
            } else if (pt.ratio > 0) {
              tileCls =
                'w-3.5 h-3.5 rounded-full bg-light-signal/40 dark:bg-dark-signal/40';
            }

            return (
              <button
                key={pt.date}
                type="button"
                onClick={() => setMatrixSelectedDate(pt.date)}
                title={`${pt.date}: ${pt.completed}/${pt.total}`}
                className={`flex items-center justify-center h-6 rounded-sm transition-transform hover:scale-110 ${
                  isSelected ? 'bg-light-surface-well dark:bg-dark-surface-well' : ''
                }`}
              >
                <span className={tileCls} />
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-xs border-t border-light-outline dark:border-dark-outline font-label text-label-sm text-light-ink-secondary dark:text-dark-ink-secondary">
          <span className="inline-flex items-center gap-xs">
            <span className="w-2.5 h-2.5 rounded-full bg-light-signal dark:bg-dark-signal" />
            Target
          </span>
          <span className="inline-flex items-center gap-xs">
            <span className="w-2.5 h-2.5 rounded-full bg-light-signal dark:bg-dark-signal ring-2 ring-light-signal/30" />
            Overflow
          </span>
          <span className="inline-flex items-center gap-xs">
            <span className="w-2.5 h-2.5 rounded-full border-2 border-light-calm dark:border-dark-calm" />
            Rest Day
          </span>
        </div>
      </section>

      {/* Rhythm & Friction Breakdown */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-md">
        <article className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-md">
          <h2 className="font-title text-title-sm">Circadian Window Performance</h2>
          <div className="flex flex-col gap-md">
            {windowStats.map((w) => (
              <div key={w.win} className="flex flex-col gap-xs">
                <div className="flex items-center justify-between text-body-sm">
                  <span>
                    {w.win}{' '}
                    <span className="text-light-ink-muted dark:text-dark-ink-muted">
                      ({w.count})
                    </span>
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-ink-secondary dark:text-dark-ink-secondary">
                    {w.pct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-light-surface-well dark:bg-dark-surface-well overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${w.pct}%` }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full bg-light-signal dark:bg-dark-signal"
                  />
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-md">
          <h2 className="font-title text-title-sm">Effort-to-Consistency</h2>
          <p className="font-body text-body-sm text-light-ink-secondary dark:text-dark-ink-secondary">
            {frictionCounts.hasData
              ? `Perceived friction distribution across logged rituals (${timeframe}).`
              : `No friction ratings logged yet (${timeframe}).`}
          </p>
          <div className="flex h-3 rounded-full overflow-hidden bg-light-surface-well dark:bg-dark-surface-well">
            <div
              className="bg-light-calm dark:bg-dark-calm transition-all duration-300"
              style={{ width: `${frictionCounts.flowPct}%` }}
            />
            <div
              className="bg-light-signal dark:bg-dark-signal transition-all duration-300"
              style={{ width: `${frictionCounts.steadyPct}%` }}
            />
            <div
              className="bg-light-caution dark:bg-dark-caution transition-all duration-300"
              style={{ width: `${frictionCounts.heavyPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums">
            <span className="text-light-calm dark:text-dark-calm">
              Flow {frictionCounts.flowPct}%
            </span>
            <span className="text-light-primary dark:text-dark-signal">
              Steady {frictionCounts.steadyPct}%
            </span>
            <span className="text-tertiary-40 dark:text-dark-caution">
              Heavy {frictionCounts.heavyPct}%
            </span>
          </div>
        </article>
      </section>

      {/* Behavioral Correlation Cards */}
      <section className="flex flex-col gap-md">
        <h2 className="font-label text-label-sm uppercase tracking-wider text-light-ink-secondary dark:text-dark-ink-secondary">
          Behavioral Correlations
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
          <article className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-light-primary dark:text-dark-signal">
              Anchor Effect
            </span>
            {insights.anchor.hasData ? (
              <p className="font-body text-body-md">
                On days you complete <strong>{insights.anchor.anchorName}</strong>,{' '}
                {insights.anchor.partnerName} averages{' '}
                <span className="font-mono tabular-nums">{insights.anchor.liftMinutesOrPct}</span>{' '}
                higher output.
              </p>
            ) : (
              <p className="font-body text-body-md text-light-ink-secondary dark:text-dark-ink-secondary">
                Log a few more days across your rituals to surface anchor correlation lift.
              </p>
            )}
          </article>

          <article className="p-xl rounded-lg bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-light-calm dark:text-dark-calm">
              Recovery Resilience
            </span>
            <p className="font-body text-body-md">
              {insights.recovery.hasPause ? (
                <>
                  After your {insights.recovery.pauseDays}-day <strong>Rest Pause</strong>,
                  composite momentum rebounded within{' '}
                  <span className="font-mono tabular-nums">{insights.recovery.reboundDays}</span>{' '}
                  days.
                </>
              ) : (
                <>
                  Rest days freeze momentum cleanly with zero penalty.
                  {insights.restraintPattern.topTrigger
                    ? ` Top restraint trigger noted: ${insights.restraintPattern.topTrigger} (${insights.restraintPattern.count}x).`
                    : ''}
                </>
              )}
            </p>
          </article>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
