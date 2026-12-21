import { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Flame, ShieldCheck } from 'lucide-react';
import ActivityHeatmap from '../components/ActivityHeatmap.jsx';
import api from '../lib/api.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const RANGES = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: '6m', label: '6M' },
  { id: '12m', label: '12M' },
  { id: 'all', label: 'All' },
];

export default function AnalyticsPage() {
  const [range, setRange] = useState('30d');

  const { data, isLoading } = useSWRQuery(
    `/analytics?range=${range}`,
    async () => (await api.get(`/analytics?range=${range}`)).data.data
  );

  const handleExportCSV = () => {
    const series = data?.dailySeries || [];
    const header = 'date,tasksCompleted,studyMinutes,sessionsCompleted,dsaSolved';
    const lines = series.map(
      (row) =>
        `${row.date},${row.tasksCompleted},${row.studyMinutes},${row.sessionsCompleted},${row.dsaSolved}`
    );
    const csv = [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `devpath-analytics-${range}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary ?? {};
  const streak = data?.streak ?? {
    currentStreak: 0,
    longestStreak: 0,
    freezes: { used: 0, remaining: 4, limit: 4 },
  };
  const dailySeries = data?.dailySeries ?? [];
  const roadmaps = data?.roadmapBreakdown ?? [];
  const studyByTask = data?.studyByTask ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            Learning Analytics
          </h1>
          <p className="text-sm text-[var(--dp-text-secondary)]">
            Single-query IST performance breakdown across tasks, deep focus, and DSA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center dp-card p-1 rounded-xl">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold cursor-pointer ${
                  range === r.id
                    ? 'bg-[#3B8266] text-white'
                    : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl dp-card text-xs font-semibold text-[#52A683] hover:border-[#3B8266]/50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="dp-card rounded-2xl p-4">
          <p className="text-xs text-[var(--dp-text-secondary)]">Tasks Completed</p>
          <p className="text-2xl font-bold font-mono text-[#52A683] mt-1">
            {summary.tasksCompleted ?? 0}
          </p>
        </div>
        <div className="dp-card rounded-2xl p-4">
          <p className="text-xs text-[var(--dp-text-secondary)]">Focus Minutes</p>
          <p className="text-2xl font-bold font-mono text-[var(--dp-text)] mt-1">
            {summary.studyMinutes ?? 0}m
          </p>
        </div>
        <div className="dp-card rounded-2xl p-4">
          <p className="text-xs text-[var(--dp-text-secondary)]">DSA Solved</p>
          <p className="text-2xl font-bold font-mono text-[#D99B42] mt-1">
            {summary.dsaSolved ?? 0}
          </p>
        </div>
        <div className="dp-card rounded-2xl p-4 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-xs text-[var(--dp-text-secondary)]">Streak & Freezes</p>
            <p className="text-base sm:text-lg font-bold font-mono text-[var(--dp-text)] mt-1 flex flex-wrap items-baseline gap-x-1.5">
              <span className="whitespace-nowrap">{streak.currentStreak}d</span>
              <span className="text-xs sm:text-sm text-[#52A683] whitespace-nowrap">
                {streak.freezes?.used ?? 0} used / {streak.freezes?.remaining ?? 4} left
              </span>
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 text-[#52A683] shrink-0">
            <Flame className="w-4 h-4" />
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* 365-Day IST Activity Heatmap */}
      <ActivityHeatmap />

      {isLoading && !data ? (
        <div className="h-80 rounded-2xl dp-card animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Daily Tasks Bar Chart */}
          <div className="dp-card rounded-2xl p-5 space-y-4 min-w-0">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Daily Completed Tasks & DSA
            </h2>
            {dailySeries.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-[var(--dp-text-secondary)]">
                No completed activity in this date window yet.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--dp-border)" />
                    <XAxis dataKey="date" tick={{ fill: '#94A39B', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94A39B', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--dp-card)',
                        borderColor: 'var(--dp-border)',
                        borderRadius: '12px',
                        color: 'var(--dp-text)',
                      }}
                    />
                    <Bar dataKey="tasksCompleted" name="Tasks" fill="#3B8266" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="dsaSolved" name="DSA" fill="#D99B42" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Focus Minutes Area Chart */}
          <div className="dp-card rounded-2xl p-5 space-y-4 min-w-0">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Daily Focus Minutes
            </h2>
            {dailySeries.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-[var(--dp-text-secondary)]">
                No focus sessions recorded in this date window yet.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--dp-border)" />
                    <XAxis dataKey="date" tick={{ fill: '#94A39B', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94A39B', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--dp-card)',
                        borderColor: 'var(--dp-border)',
                        borderRadius: '12px',
                        color: 'var(--dp-text)',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="studyMinutes"
                      name="Focus Minutes"
                      stroke="#52A683"
                      fill="#3B8266"
                      fillOpacity={0.28}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Focus Breakdown by Task */}
      {studyByTask.length > 0 && (
        <div className="dp-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[var(--dp-text)]">
            Deep Focus by Task
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {studyByTask.map((item, idx) => (
              <div
                key={`${item.taskId || item.taskTitle}-${idx}`}
                className="dp-card-alt rounded-xl p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--dp-text)] truncate">
                    {item.taskTitle}
                  </p>
                  <p className="text-[11px] font-mono text-[var(--dp-text-secondary)] truncate">
                    {item.roadmapTitle ? `${item.roadmapTitle} • ` : ''}
                    {item.sessions} session{item.sessions === 1 ? '' : 's'}
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-[#52A683] shrink-0">
                  {item.totalMinutes}m
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-Roadmap Completion Breakdown */}
      <div className="dp-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-[var(--dp-text)]">
          Per-Roadmap Completion Breakdown
        </h2>
        {roadmaps.length === 0 ? (
          <p className="text-xs text-[var(--dp-text-secondary)]">
            No roadmaps available.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {roadmaps.map((rm) => (
              <div key={rm.id} className="dp-card-alt rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--dp-text)] truncate pr-2">
                    {rm.title}
                  </span>
                  <span className="font-mono text-[#52A683] shrink-0">
                    {rm.completedDays}/{rm.totalDays}d ({rm.progressPercent}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--dp-card)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#3B8266] to-[#52A683]"
                    style={{ width: `${Math.min(100, rm.progressPercent || 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
