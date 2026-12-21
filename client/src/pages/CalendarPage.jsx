import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Repeat,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import api from '../lib/api.js';
import {
  addClientISTDays,
  formatISTDisplayDate,
  getClientISTDateString,
  getClientISTDayOfWeek,
} from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

function getMonthCalendarBounds(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const firstOfMonth = `${monthKey}-01`;
  const lastDayNum = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastOfMonth = `${monthKey}-${String(lastDayNum).padStart(2, '0')}`;

  // Pad grid from Monday of first week to Sunday of last week
  const firstDow = getClientISTDayOfWeek(firstOfMonth);
  const gridStart = addClientISTDays(firstOfMonth, -(firstDow - 1));
  const lastDow = getClientISTDayOfWeek(lastOfMonth);
  const gridEnd = addClientISTDays(lastOfMonth, 7 - lastDow);

  const days = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    days.push(cursor);
    cursor = addClientISTDays(cursor, 1);
  }
  return { start: gridStart, end: gridEnd, days };
}

function getWeekBounds(anchorDate) {
  const dow = getClientISTDayOfWeek(anchorDate);
  const start = addClientISTDays(anchorDate, -(dow - 1));
  const end = addClientISTDays(start, 6);
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    days.push(addClientISTDays(start, i));
  }
  return { start, end, days };
}

export default function CalendarPage() {
  const todayIST = getClientISTDateString();
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'week'
  const [anchorDate, setAnchorDate] = useState(todayIST);
  const [selectedDay, setSelectedDay] = useState(todayIST);

  const monthKey = anchorDate.slice(0, 7);
  const monthBounds = useMemo(() => getMonthCalendarBounds(monthKey), [monthKey]);
  const weekBounds = useMemo(() => getWeekBounds(anchorDate), [anchorDate]);

  const bounds = viewMode === 'month' ? monthBounds : weekBounds;

  // Always cover at least the active month bounds so switching Month <-> Week
  // reuses identical data with zero flash or count discrepancy.
  const fetchBounds = useMemo(() => {
    const start =
      bounds.start < monthBounds.start ? bounds.start : monthBounds.start;
    const end = bounds.end > monthBounds.end ? bounds.end : monthBounds.end;
    return { start, end };
  }, [bounds.start, bounds.end, monthBounds.start, monthBounds.end]);

  const { data, isLoading } = useSWRQuery(
    `/calendar?start=${fetchBounds.start}&end=${fetchBounds.end}`,
    async () =>
      (await api.get(`/calendar?start=${fetchBounds.start}&end=${fetchBounds.end}`))
        .data.data,
    { keepPreviousData: true }
  );

  const byDate = useMemo(() => {
    const map = new Map();
    const ensure = (d) => {
      if (!map.has(d)) {
        map.set(d, {
          roadmapTasks: [],
          personalTasks: [],
          dueRevisions: [],
          restDay: null,
          freeze: null,
        });
      }
      return map.get(d);
    };

    (data?.roadmapTasks || []).forEach((t) => ensure(t.scheduledDate).roadmapTasks.push(t));
    (data?.personalTasks || []).forEach((p) => ensure(p.scheduledDate).personalTasks.push(p));
    (data?.dueRevisions || []).forEach((r) => ensure(r.nextReviewDate).dueRevisions.push(r));
    (data?.restDays || []).forEach((rd) => {
      ensure(rd.restDate).restDay = rd;
    });
    (data?.freezes || []).forEach((f) => {
      ensure(f.freezeDate).freeze = f;
    });

    return map;
  }, [data]);

  const handleNavigate = (dir) => {
    if (viewMode === 'week') {
      setAnchorDate((d) => addClientISTDays(d, dir * 7));
      setSelectedDay((d) => addClientISTDays(d, dir * 7));
    } else {
      const [y, m] = monthKey.split('-').map(Number);
      const next = new Date(Date.UTC(y, m - 1 + dir, 1));
      const nextStr = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
      setAnchorDate(nextStr);
    }
  };

  const monthHeading = useMemo(() => {
    const [y, m] = monthKey.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });
  }, [monthKey]);

  const selectedBucket = byDate.get(selectedDay) || {
    roadmapTasks: [],
    personalTasks: [],
    dueRevisions: [],
    restDay: null,
    freeze: null,
  };
  const selectedDow = getClientISTDayOfWeek(selectedDay);

  return (
    <div className="space-y-6">
      <div className="dp-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            IST Study Calendar
          </h1>
          <p className="text-xs text-[var(--dp-text-secondary)] mt-0.5">
            {viewMode === 'month'
              ? monthHeading
              : `${bounds.start} → ${bounds.end}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center dp-card-alt rounded-xl p-1">
            {['month', 'week'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  if (mode === 'week' && selectedDay) {
                    setAnchorDate(selectedDay);
                  }
                  setViewMode(mode);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  viewMode === mode
                    ? 'bg-[#3B8266] text-white'
                    : 'text-[var(--dp-text-secondary)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center dp-card-alt rounded-xl p-1">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              className="p-1.5 rounded-lg hover:bg-[var(--dp-card)] text-[var(--dp-text-secondary)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAnchorDate(todayIST);
                setSelectedDay(todayIST);
              }}
              className="px-3 py-1 text-xs font-mono font-medium text-[var(--dp-text)] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              className="p-1.5 rounded-lg hover:bg-[var(--dp-card)] text-[var(--dp-text-secondary)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Calendar Grid */}
        <div className="lg:col-span-8 dp-card rounded-2xl p-4">
          <div className="grid grid-cols-7 gap-2 mb-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => (
              <div
                key={d}
                className={`text-center text-[11px] font-semibold uppercase py-1 ${
                  i >= 5 ? 'text-[#52A683]' : 'text-[var(--dp-text-secondary)]'
                }`}
              >
                {d}
              </div>
            ))}
          </div>

          {isLoading && !data ? (
            <div className="h-80 rounded-xl dp-card-alt animate-pulse" />
          ) : (
            <div className="grid grid-cols-7 gap-2">
              {bounds.days.map((dateStr) => {
                const bucket = byDate.get(dateStr);
                const dow = getClientISTDayOfWeek(dateStr);
                const isWeekend = dow >= 6;
                const isCurrentMonth =
                  viewMode === 'week' || dateStr.startsWith(monthKey);
                const isToday = dateStr === todayIST;
                const isSelected = dateStr === selectedDay;

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDay(dateStr)}
                    className={`min-h-[82px] p-2 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#52A683] bg-[#3B8266]/15'
                        : isToday
                          ? 'border-[#3B8266]/60 dp-card-alt'
                          : 'border-[var(--dp-border)] dp-card-alt/40 hover:border-[#3B8266]/40'
                    } ${!isCurrentMonth ? 'opacity-40' : ''}`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-mono font-semibold ${
                          isToday ? 'text-[#52A683]' : 'text-[var(--dp-text)]'
                        }`}
                      >
                        {Number(dateStr.slice(-2))}
                      </span>
                      {bucket?.restDay && (
                        <Coffee className="w-3 h-3 text-[#D99B42]" />
                      )}
                      {bucket?.freeze && !bucket?.restDay && (
                        <ShieldCheck className="w-3 h-3 text-[#52A683]" />
                      )}
                      {isWeekend && !bucket?.restDay && (
                        <span className="text-[9px] font-mono text-[#52A683]">
                          {dow === 6 ? 'REC' : 'ASM'}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 mt-1">
                      {bucket?.roadmapTasks?.length > 0 && (
                        <div className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#3B8266]/20 text-[#52A683] truncate">
                          {bucket.roadmapTasks.filter((t) => t.isCompleted).length}/
                          {bucket.roadmapTasks.length} tasks
                        </div>
                      )}
                      {bucket?.dueRevisions?.length > 0 && (
                        <div className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#D99B42]/20 text-[#D99B42] truncate">
                          {bucket.dueRevisions.length} rev
                        </div>
                      )}
                      {bucket?.personalTasks?.length > 0 && (
                        <div className="text-[10px] font-mono px-1.5 py-0.5 rounded dp-card text-[var(--dp-text-secondary)] truncate">
                          {bucket.personalTasks.length} personal
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Day Details */}
        <div className="lg:col-span-4 dp-card rounded-2xl p-5 space-y-4">
          <div>
            <p className="text-xs font-mono text-[#52A683]">{selectedDay}</p>
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              {formatISTDisplayDate(selectedDay)}
            </h2>
          </div>

          {selectedDow >= 6 && (
            <div className="p-3 rounded-xl bg-[#3B8266]/10 border border-[#3B8266]/30 text-xs text-[#52A683] flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              {selectedDow === 6
                ? 'Saturday Weekly Recollection Day'
                : 'Sunday Weekly Self-Assessment Day'}
            </div>
          )}

          {selectedBucket.restDay && (
            <div className="p-3 rounded-xl bg-[#D99B42]/10 border border-[#D99B42]/30 text-xs text-[#D99B42] flex items-center gap-2">
              <Coffee className="w-4 h-4 shrink-0" />
              Planned Rest Day {selectedBucket.restDay.note ? `— ${selectedBucket.restDay.note}` : ''}
            </div>
          )}

          {selectedBucket.freeze && (
            <div className="p-3 rounded-xl dp-card-alt text-xs text-[#52A683] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Streak Freeze Applied
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
              Scheduled Roadmap Tasks ({isLoading && !data ? '…' : selectedBucket.roadmapTasks.length})
            </h3>
            {isLoading && !data ? (
              <div className="h-24 rounded-xl dp-card-alt animate-pulse" />
            ) : selectedBucket.roadmapTasks.length === 0 ? (
              <p className="text-xs text-[var(--dp-text-secondary)]">
                None scheduled.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {selectedBucket.roadmapTasks.map((t) => (
                  <div key={t.id} className="p-2.5 rounded-xl dp-card-alt text-xs">
                    <p
                      className={`font-medium ${
                        t.isCompleted
                          ? 'line-through text-[var(--dp-text-secondary)]'
                          : 'text-[var(--dp-text)]'
                      }`}
                    >
                      {t.title}
                    </p>
                    <p className="text-[10px] text-[var(--dp-text-secondary)]">
                      {t.roadmapTitle} • Day {t.dayNumber}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
              Due Revisions ({selectedBucket.dueRevisions.length})
            </h3>
            {selectedBucket.dueRevisions.length === 0 ? (
              <p className="text-xs text-[var(--dp-text-secondary)]">
                No revisions due.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {selectedBucket.dueRevisions.map((r) => (
                  <div
                    key={r.id}
                    className="p-2 rounded-xl dp-card-alt text-xs flex items-center gap-2 text-[#D99B42]"
                  >
                    <Repeat className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{r.topicTitle}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
