import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Flame, Shield, Sparkles } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import api from '../lib/api.js';
import {
  formatISTDisplayDate,
  getClientISTDateString,
} from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function getUtcDayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

function getMonthIndex(dateStr) {
  return Number(dateStr.slice(5, 7)) - 1;
}

function addDaysRaw(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export default function ActivityHeatmap({ compact = false }) {
  const { isDark } = useTheme();
  const todayIST = getClientISTDateString();
  const containerRef = useRef(null);
  const scrollContainerRef = useRef(null);

  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [hovered, setHovered] = useState(null);

  useEffect(() => {
    if (!compact || typeof window === 'undefined') return undefined;
    const onResize = () => {
      setIsCompactViewport(window.innerWidth < 1024);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [compact]);

  const { data, isLoading } = useSWRQuery(
    `/analytics/heatmap?date=${todayIST}`,
    async () => (await api.get('/analytics/heatmap')).data.data
  );

  const { weeks, monthLabels, summaryStats } = useMemo(() => {
    const rawDays = data?.days || [];
    const visibleDays =
      compact && isCompactViewport && rawDays.length > 182
        ? rawDays.slice(-182)
        : rawDays;

    if (visibleDays.length === 0) {
      return {
        weeks: [],
        monthLabels: [],
        summaryStats: {
          totalActiveDays: data?.totalActiveDays ?? 0,
          maxStreak: data?.maxStreak ?? 0,
          totalTasks: 0,
          totalPotds: 0,
          totalFocusHours: 0,
          freezeDays: 0,
          restDays: 0,
        },
      };
    }

    // Pad leading slots before the first visible day so column starts on Sunday (0)
    const firstDow = getUtcDayOfWeek(visibleDays[0].date);
    const cells = [];
    for (let i = firstDow; i > 0; i -= 1) {
      cells.push({
        empty: true,
        date: addDaysRaw(visibleDays[0].date, -i),
      });
    }
    for (const day of visibleDays) {
      cells.push({ ...day, empty: false });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ empty: true, date: `pad-end-${cells.length}` });
    }

    const builtWeeks = [];
    for (let i = 0; i < cells.length; i += 7) {
      builtWeeks.push(cells.slice(i, i + 7));
    }

    const labels = [];
    let prevMonth = -1;
    builtWeeks.forEach((week, weekIndex) => {
      const firstRealDay = week.find((c) => !c.empty);
      if (!firstRealDay) return;
      const monthIdx = getMonthIndex(firstRealDay.date);
      if (monthIdx !== prevMonth) {
        // Avoid colliding labels if previous label is < 2 columns away
        const lastLabel = labels[labels.length - 1];
        if (!lastLabel || weekIndex - lastLabel.weekIndex >= 2) {
          labels.push({ weekIndex, label: MONTH_NAMES[monthIdx] });
        }
        prevMonth = monthIdx;
      }
    });

    let totalTasks = 0;
    let totalPotds = 0;
    let totalFocusMinutes = 0;
    let freezeDays = 0;
    let restDays = 0;

    for (const d of rawDays) {
      totalTasks += Number(d.tasksCount || 0);
      if (d.potdSolved) totalPotds += 1;
      totalFocusMinutes += Number(d.focusMinutes || 0);
      if (d.isFreeze) freezeDays += 1;
      if (d.isRestDay) restDays += 1;
    }

    return {
      weeks: builtWeeks,
      monthLabels: labels,
      summaryStats: {
        totalActiveDays: data?.totalActiveDays ?? 0,
        maxStreak: data?.maxStreak ?? 0,
        totalTasks,
        totalPotds,
        totalFocusHours: Math.round((totalFocusMinutes / 60) * 10) / 10,
        freezeDays,
        restDays,
      },
    };
  }, [data, compact, isCompactViewport]);

  const getCellAppearance = (day) => {
    if (day.empty) {
      return { fill: 'transparent', stroke: 'transparent', level: 'empty' };
    }
    if (day.isFreeze) {
      return {
        fill: 'rgba(217, 155, 66, 0.70)',
        stroke: 'rgba(217, 155, 66, 0.95)',
        level: 'freeze',
      };
    }
    if (day.isRestDay) {
      return {
        fill: 'rgba(71, 85, 105, 0.60)',
        stroke: 'rgba(100, 116, 139, 0.75)',
        level: 'rest',
      };
    }
    const score = Number(day.score || 0);
    if (score >= 5) {
      return { fill: '#52A683', stroke: 'rgba(82, 166, 131, 0.9)', level: 'high' };
    }
    if (score >= 3) {
      return { fill: '#3B8266', stroke: 'rgba(59, 130, 102, 0.85)', level: 'medium' };
    }
    if (score >= 1) {
      return { fill: '#234D3C', stroke: 'rgba(59, 130, 102, 0.45)', level: 'low' };
    }
    return {
      fill: isDark ? '#151B18' : '#EBEDF0',
      stroke: isDark ? '#1E2622' : '#DCE1DD',
      level: 'none',
    };
  };

  const handleCellEnter = (event, day) => {
    if (day.empty || !containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const cellRect = event.currentTarget.getBoundingClientRect();
    setHovered({
      day,
      x: cellRect.left - containerRect.left + cellRect.width / 2,
      y: cellRect.top - containerRect.top,
    });
  };

  const cellSize = 11;
  const cellGap = 3;
  const step = cellSize + cellGap;
  const leftAxisWidth = 28;
  const topAxisHeight = 18;
  const svgWidth = leftAxisWidth + Math.max(1, weeks.length) * step;
  const svgHeight = topAxisHeight + 7 * step;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || weeks.length === 0) return;
    requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth;
    });
  }, [weeks.length]);

  return (
    <div
      ref={containerRef}
      className="relative dp-card rounded-2xl p-4 sm:p-5 space-y-4 border border-[var(--dp-border)] dark:border-[#1E2622] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] min-w-0 w-full"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#52A683]" />
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              {compact && isCompactViewport
                ? '26-Week Consistency Matrix'
                : '365-Day IST Activity Heatmap'}
            </h2>
          </div>
          <p className="text-xs text-[var(--dp-text-secondary)] mt-0.5">
            Daily score = roadmap & personal tasks + POTD bonus (+2) + focus blocks (+1 per 25m).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl dp-card-alt text-xs font-mono text-[#52A683] border border-[#3B8266]/30">
            <Sparkles className="w-3.5 h-3.5" />
            {summaryStats.totalActiveDays} active days
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl dp-card-alt text-xs font-mono text-[#D99B42] border border-[#D99B42]/30">
            <Flame className="w-3.5 h-3.5" />
            Max streak {summaryStats.maxStreak}d
          </span>
        </div>
      </div>

      {/* Full Summary Strip on Analytics */}
      {!compact && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="dp-card-alt rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--dp-text-secondary)]">Tasks Logged (365d)</p>
            <p className="text-base font-bold font-mono text-[var(--dp-text)]">
              {summaryStats.totalTasks}
            </p>
          </div>
          <div className="dp-card-alt rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--dp-text-secondary)]">POTDs Cracked</p>
            <p className="text-base font-bold font-mono text-[#52A683]">
              {summaryStats.totalPotds}
            </p>
          </div>
          <div className="dp-card-alt rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--dp-text-secondary)]">Deep Focus Hours</p>
            <p className="text-base font-bold font-mono text-[var(--dp-text)]">
              {summaryStats.totalFocusHours}h
            </p>
          </div>
          <div className="dp-card-alt rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--dp-text-secondary)]">Freezes / Rest Days</p>
            <p className="text-base font-bold font-mono text-[#D99B42]">
              {summaryStats.freezeDays} / {summaryStats.restDays}
            </p>
          </div>
        </div>
      )}

      {/* Heatmap Matrix SVG */}
      {isLoading && !data ? (
        <div className="h-32 rounded-xl dp-card-alt animate-pulse" />
      ) : (
        <div ref={scrollContainerRef} className="overflow-x-auto pb-1 w-full">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[600px] h-auto select-none"
            role="img"
            aria-label="365-day IST engineering activity heatmap"
          >
            {/* Month Labels */}
            {monthLabels.map((m) => (
              <text
                key={`${m.label}-${m.weekIndex}`}
                x={leftAxisWidth + m.weekIndex * step}
                y={11}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
                fill={isDark ? '#94A39B' : '#5A6960'}
              >
                {m.label}
              </text>
            ))}

            {/* Mon / Wed / Fri Labels */}
            {[
              { row: 1, text: 'Mon' },
              { row: 3, text: 'Wed' },
              { row: 5, text: 'Fri' },
            ].map((lbl) => (
              <text
                key={lbl.text}
                x={0}
                y={topAxisHeight + lbl.row * step + 9}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
                fill={isDark ? '#94A39B' : '#5A6960'}
              >
                {lbl.text}
              </text>
            ))}

            {/* Cells */}
            {weeks.map((week, wIdx) =>
              week.map((day, dIdx) => {
                if (day.empty) return null;
                const x = leftAxisWidth + wIdx * step;
                const y = topAxisHeight + dIdx * step;
                const { fill, stroke } = getCellAppearance(day);
                const isToday = day.date === todayIST;

                return (
                  <g
                    key={day.date}
                    onMouseEnter={(e) => handleCellEnter(e, day)}
                    onMouseLeave={() => setHovered(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={cellSize}
                      height={cellSize}
                      rx={2.5}
                      fill={fill}
                      stroke={isToday ? '#52A683' : stroke}
                      strokeWidth={isToday ? 1.4 : 0.8}
                    />
                    {day.isFreeze && (
                      <path
                        d={`M${x + 5.5} ${y + 2.5} L${x + 8.3} ${y + 3.7} V${y + 5.8} C${x + 8.3} ${y + 7.4} ${x + 7.1} ${y + 8.6} ${x + 5.5} ${y + 9.1} C${x + 3.9} ${y + 8.6} ${x + 2.7} ${y + 7.4} ${x + 2.7} ${y + 5.8} V${y + 3.7} Z`}
                        fill="#0E1210"
                        fillOpacity="0.65"
                      />
                    )}
                  </g>
                );
              })
            )}
          </svg>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[11px] text-[var(--dp-text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-[3px] inline-block"
              style={{
                backgroundColor: 'rgba(217, 155, 66, 0.7)',
                border: '1px solid rgba(217, 155, 66, 0.9)',
              }}
            />
            Streak Freeze
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-[3px] inline-block"
              style={{
                backgroundColor: 'rgba(71, 85, 105, 0.6)',
                border: '1px solid rgba(100, 116, 139, 0.75)',
              }}
            />
            Rest Day
          </span>
        </div>

        <div className="flex items-center gap-1.5 font-mono">
          <span>Less</span>
          <span
            className="w-3 h-3 rounded-[3px] border"
            style={{
              backgroundColor: isDark ? '#151B18' : '#EBEDF0',
              borderColor: isDark ? '#1E2622' : '#DCE1DD',
            }}
          />
          <span
            className="w-3 h-3 rounded-[3px]"
            style={{ backgroundColor: '#234D3C' }}
          />
          <span
            className="w-3 h-3 rounded-[3px]"
            style={{ backgroundColor: '#3B8266' }}
          />
          <span
            className="w-3 h-3 rounded-[3px]"
            style={{ backgroundColor: '#52A683' }}
          />
          <span>More</span>
        </div>
      </div>

      {/* Floating Glassmorphic Tooltip */}
      {hovered && (
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full px-3 py-2 rounded-xl border border-[#3B8266]/45 bg-[#151B18]/90 dark:bg-[#0E1210]/92 backdrop-blur-md shadow-xl text-xs text-[#ECEFE9] whitespace-nowrap"
          style={{
            left: Math.min(
              Math.max(hovered.x, 95),
              (containerRef.current?.clientWidth || 400) - 95
            ),
            top: Math.max(8, hovered.y - 8),
          }}
        >
          <p className="font-mono font-semibold text-[#52A683]">
            {formatISTDisplayDate(hovered.day.date)} • IST
          </p>
          <div className="mt-1 space-y-0.5 text-[11px] text-[#CBD5CE]">
            <p>
              Tasks: <strong className="text-white">{hovered.day.tasksCount}</strong> • Focus:{' '}
              <strong className="text-white">{hovered.day.focusMinutes}m</strong>
            </p>
            <p>
              POTD:{' '}
              <strong className={hovered.day.potdSolved ? 'text-[#52A683]' : 'text-[#94A39B]'}>
                {hovered.day.potdSolved ? 'Solved (+2)' : 'Not solved'}
              </strong>{' '}
              • Score: <strong className="text-white">{hovered.day.score}</strong>
            </p>
            {hovered.day.isFreeze && (
              <p className="inline-flex items-center gap-1 text-[#D99B42] font-medium pt-0.5">
                <Shield className="w-3 h-3" /> Streak Freeze Shield Active
              </p>
            )}
            {hovered.day.isRestDay && (
              <p className="text-[#94A3B8] font-medium pt-0.5">
                Planned Rest Day (Streak Preserved)
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
