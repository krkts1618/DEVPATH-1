import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useTimer } from '../context/TimerContext.jsx';
import { AMBIENT_MODES } from '../lib/ambientAudio.js';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import { getClientISTDateString } from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const CUSTOM_TOPIC_PRESETS = [
  'DSA Practice',
  'Watching Tutorials',
  'Project Work',
  'Revision',
];

function formatTimerClock(sec) {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function FocusTimerPage() {
  const istDate = getClientISTDateString();
  const {
    timer,
    linkedTask,
    customTopic,
    ambientMode,
    ambientVolume,
    lastCompletedTask,
    remainingSeconds,
    progressPercent,
    isRunning,
    isPaused,
    startSession,
    pauseSession,
    resumeSession,
    resetSession,
    completeSession,
    configurePreset,
    setAmbientMode,
    setAmbientVolume,
    dismissCompletedTaskPrompt,
    playGentleChime,
  } = useTimer();

  const [customMinutes, setCustomMinutes] = useState(35);
  const [markingTaskDone, setMarkingTaskDone] = useState(false);
  const [customTopicMode, setCustomTopicMode] = useState(() =>
    Boolean(customTopic && !linkedTask?.id && !timer.roadmapId)
  );
  const [customTopicDraft, setCustomTopicDraft] = useState(() => customTopic || '');
  const [customTopicError, setCustomTopicError] = useState('');
  const customTopicInputRef = useRef(null);

  useEffect(() => {
    if (linkedTask?.id || timer.roadmapId) {
      setCustomTopicMode(false);
    } else if (customTopic) {
      setCustomTopicMode(true);
      setCustomTopicDraft((prev) =>
        prev.trim() === customTopic.trim() ? prev : customTopic
      );
    }
  }, [customTopic, linkedTask?.id, timer.roadmapId]);

  const { data: roadmaps = [] } = useSWRQuery(
    '/roadmaps?status=active',
    async () => (await api.get('/roadmaps?status=active')).data.data
  );

  const { data: workspace, refetch: refetchWorkspace } = useSWRQuery(
    `/workspace/today?date=${istDate}`,
    async () => (await api.get(`/workspace/today?date=${istDate}`)).data.data
  );

  const { data: sessions = [], refetch: refetchSessions } = useSWRQuery(
    `/focus/sessions?istDate=${istDate}`,
    async () => (await api.get(`/focus/sessions?istDate=${istDate}`)).data.data
  );

  const todayTasks = useMemo(() => {
    const items = [];
    for (const rm of workspace?.activeRoadmaps || []) {
      for (const task of rm.nextDay?.tasks || []) {
        if (!task.isCompleted) {
          items.push({
            id: task.id,
            title: task.title,
            roadmapId: rm.id,
            roadmapTitle: rm.title,
            dayNumber: rm.nextDay.dayNumber,
            taskSource: 'roadmap',
          });
        }
      }
    }
    for (const pt of workspace?.personalTasks || []) {
      if (!pt.isCompleted) {
        items.push({
          id: pt.id,
          title: pt.title,
          roadmapId: null,
          roadmapTitle: 'Personal Task',
          dayNumber: null,
          taskSource: 'personal',
        });
      }
    }
    return items;
  }, [workspace]);

  const presets = [
    { label: 'Pomodoro 25/5', mode: 'pomodoro', targetSeconds: 1500, breakSeconds: 300 },
    { label: 'Deep Focus 50/10', mode: 'pomodoro', targetSeconds: 3000, breakSeconds: 600 },
    { label: 'Custom', mode: 'custom', targetSeconds: Math.max(60, customMinutes * 60), breakSeconds: 0 },
    { label: 'Stopwatch', mode: 'stopwatch', targetSeconds: 3600, breakSeconds: 0 },
  ];

  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    timer.mode === 'stopwatch'
      ? circumference * 0.25
      : circumference * (1 - progressPercent / 100);

  const selectedSelectorValue = linkedTask?.id
    ? `task:${linkedTask.id}`
    : timer.roadmapId
      ? `roadmap:${timer.roadmapId}`
      : customTopicMode || Boolean(customTopic?.trim())
        ? '__custom__'
        : '';

  const handleSelectorChange = (value) => {
    if (!value) {
      setCustomTopicMode(false);
      setCustomTopicDraft('');
      setCustomTopicError('');
      configurePreset({
        roadmapId: null,
        roadmapTitle: null,
        linkedTask: null,
        customTopic: null,
      });
      return;
    }

    if (value === '__custom__') {
      setCustomTopicMode(true);
      setCustomTopicError('');
      configurePreset({
        roadmapId: null,
        roadmapTitle: null,
        linkedTask: null,
        customTopic: customTopicDraft.trim() || null,
      });
      requestAnimationFrame(() => customTopicInputRef.current?.focus());
      return;
    }

    setCustomTopicMode(false);
    setCustomTopicError('');

    if (value.startsWith('task:')) {
      const taskId = value.slice(5);
      const found = todayTasks.find((t) => t.id === taskId);
      if (found) {
        configurePreset({
          roadmapId: found.roadmapId || null,
          roadmapTitle: found.roadmapTitle || null,
          linkedTask: {
            id: found.id,
            title: found.title,
            roadmapId: found.roadmapId || null,
            roadmapTitle: found.roadmapTitle || null,
            taskSource: found.taskSource,
          },
          customTopic: null,
        });
      }
      return;
    }

    if (value.startsWith('roadmap:')) {
      const rmId = value.slice(8);
      const found = roadmaps.find((r) => r.id === rmId);
      configurePreset({
        roadmapId: found?.id || null,
        roadmapTitle: found?.title || null,
        linkedTask: null,
        customTopic: null,
      });
    }
  };

  const handleComplete = async () => {
    await completeSession('manual');
    refetchSessions();
  };

  const handleStartFocus = () => {
    if (isPaused) {
      resumeSession();
      return;
    }

    if (selectedSelectorValue === '__custom__' && !customTopicDraft.trim()) {
      setCustomTopicError('Enter a custom topic name or tap a preset chip below.');
      toastBus.emit({
        type: 'error',
        title: 'Custom Topic Required',
        message: 'Type what you are focusing on or select a quick preset.',
      });
      customTopicInputRef.current?.focus();
      return;
    }

    setCustomTopicError('');
    startSession({
      mode: timer.mode,
      targetSeconds: timer.targetSeconds,
      breakSeconds: timer.breakSeconds,
      presetLabel: timer.presetLabel,
      roadmapId: timer.roadmapId,
      roadmapTitle: timer.roadmapTitle,
      linkedTask,
      customTopic:
        linkedTask?.id || timer.roadmapId
          ? null
          : customTopicDraft.trim() || customTopic?.trim() || null,
    });
  };

  const handleMarkLinkedTaskComplete = async () => {
    if (!lastCompletedTask?.id) return;
    setMarkingTaskDone(true);
    try {
      if (lastCompletedTask.taskSource === 'personal') {
        await api.patch(`/planner/personal-tasks/${lastCompletedTask.id}`, {
          isCompleted: true,
        });
      } else if (lastCompletedTask.taskSource === 'project') {
        await api.patch(`/projects/tasks/${lastCompletedTask.id}`, {
          isCompleted: true,
        });
      } else {
        await api.post(`/tasks/${lastCompletedTask.id}/toggle`, {
          isCompleted: true,
        });
      }
      toastBus.emit({
        type: 'success',
        title: 'Task Completed!',
        message: `"${lastCompletedTask.title}" marked done.`,
      });
      dismissCompletedTaskPrompt();
      refetchWorkspace();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Task Update Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setMarkingTaskDone(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            Focus Timer
          </h1>
          <p className="text-sm text-[var(--dp-text-secondary)]">
            Task-bound focus sessions with procedural Web Audio soundscapes &amp; completion bell.
          </p>
        </div>

        <button
          type="button"
          onClick={playGentleChime}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl dp-card text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[#52A683] cursor-pointer self-start"
        >
          <Volume2 className="w-4 h-4" /> Test Chime
        </button>
      </div>

      {/* Optional Post-Focus Task Completion Prompt */}
      {lastCompletedTask && (
        <div className="rounded-2xl p-4 border border-[#3B8266]/50 bg-[#3B8266]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#3B8266]/20 flex items-center justify-center text-[#52A683] shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--dp-text)] truncate">
                Finished focus block for &ldquo;{lastCompletedTask.title}&rdquo;
              </p>
              <p className="text-xs text-[var(--dp-text-secondary)]">
                Ready to check this task off your IST queue?
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={markingTaskDone}
              onClick={handleMarkLinkedTaskComplete}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {markingTaskDone ? 'Marking...' : 'Mark linked task complete'}
            </button>
            <button
              type="button"
              onClick={dismissCompletedTaskPrompt}
              className="p-2 rounded-xl dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              aria-label="Dismiss prompt"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Timer Circle */}
        <div className="lg:col-span-7 dp-card rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center gap-6">
          {/* Preset Selector */}
          <div className="flex flex-wrap justify-center gap-2">
            {presets.map((p) => {
              const active = timer.presetLabel === p.label;
              return (
                <button
                  key={p.label}
                  type="button"
                  disabled={timer.status !== 'idle'}
                  onClick={() => configurePreset(p)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    active
                      ? 'bg-[#3B8266] text-white'
                      : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {timer.mode === 'custom' && timer.status === 'idle' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--dp-text-secondary)]">Duration (min):</span>
              <input
                type="number"
                min={1}
                max={240}
                value={customMinutes}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  setCustomMinutes(val);
                  configurePreset({
                    mode: 'custom',
                    presetLabel: 'Custom',
                    targetSeconds: val * 60,
                    breakSeconds: 0,
                  });
                }}
                className="w-20 px-2.5 py-1 rounded-lg dp-card-alt font-mono text-[var(--dp-text)]"
              />
            </div>
          )}

          {/* SVG Circular Timer */}
          <div className="relative w-64 h-64 flex items-center justify-center">
            <svg className="w-64 h-64 -rotate-90" viewBox="0 0 256 256">
              <circle
                cx="128"
                cy="128"
                r={radius}
                fill="none"
                stroke="var(--dp-border)"
                strokeWidth="10"
              />
              <circle
                cx="128"
                cy="128"
                r={radius}
                fill="none"
                stroke={timer.phase === 'break' ? '#D99B42' : '#52A683'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="text-xs font-mono uppercase tracking-widest text-[#52A683] mb-1">
                {timer.phase === 'break' ? 'Break' : timer.presetLabel}
              </span>
              <span className="text-4xl sm:text-5xl font-bold font-mono text-[var(--dp-text)]">
                {formatTimerClock(remainingSeconds)}
              </span>
              {(linkedTask?.title || customTopic?.trim() || timer.roadmapTitle) && (
                <span className="text-xs text-[var(--dp-text-secondary)] mt-2 max-w-[180px] truncate">
                  {linkedTask?.title || customTopic?.trim() || timer.roadmapTitle}
                </span>
              )}
            </div>
          </div>

          {/* Task / Roadmap Selector */}
          <div className="w-full max-w-md space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[var(--dp-text-secondary)]">
              <Target className="w-3.5 h-3.5 text-[#52A683]" />
              Working On (Task / Roadmap / Custom)
            </label>
            <select
              disabled={timer.status !== 'idle'}
              value={selectedSelectorValue}
              onChange={(e) => handleSelectorChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)] disabled:opacity-60"
            >
              <option value="">General Focus (Unbound)</option>
              <option value="__custom__">Custom Topic (Off-Roadmap)...</option>
              {linkedTask?.id && !todayTasks.some((t) => t.id === linkedTask.id) && (
                <option value={`task:${linkedTask.id}`}>
                  {linkedTask.title}
                  {linkedTask.roadmapTitle ? ` (${linkedTask.roadmapTitle})` : ''}
                </option>
              )}
              {!linkedTask?.id &&
                timer.roadmapId &&
                !roadmaps.some((rm) => rm.id === timer.roadmapId) && (
                  <option value={`roadmap:${timer.roadmapId}`}>
                    {timer.roadmapTitle || 'Active Roadmap'}
                  </option>
                )}
              {todayTasks.length > 0 && (
                <optgroup label="Today's Learning Queue">
                  {todayTasks.map((t) => (
                    <option key={t.id} value={`task:${t.id}`}>
                      {t.dayNumber ? `[D${t.dayNumber}] ` : ''}
                      {t.title} ({t.roadmapTitle})
                    </option>
                  ))}
                </optgroup>
              )}
              {roadmaps.length > 0 && (
                <optgroup label="Active Roadmaps">
                  {roadmaps.map((rm) => (
                    <option key={rm.id} value={`roadmap:${rm.id}`}>
                      {rm.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <AnimatePresence initial={false}>
              {(customTopicMode || Boolean(customTopic?.trim())) && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pt-1 space-y-2">
                    <input
                      ref={customTopicInputRef}
                      type="text"
                      maxLength={120}
                      disabled={timer.status !== 'idle'}
                      value={customTopicDraft}
                      onChange={(e) => {
                        const next = e.target.value.slice(0, 120);
                        setCustomTopicDraft(next);
                        if (next.trim()) setCustomTopicError('');
                        configurePreset({
                          roadmapId: null,
                          roadmapTitle: null,
                          linkedTask: null,
                          customTopic: next || null,
                        });
                      }}
                      onBlur={() => {
                        const trimmed = customTopicDraft.trim().slice(0, 120);
                        setCustomTopicDraft(trimmed);
                        if (timer.status === 'idle') {
                          configurePreset({
                            roadmapId: null,
                            roadmapTitle: null,
                            linkedTask: null,
                            customTopic: trimmed || null,
                          });
                        }
                      }}
                      placeholder="e.g., Solving DSA Problems, Watching Tutorials..."
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-[var(--dp-card)] border text-xs text-[var(--dp-text)] placeholder:text-[var(--dp-text-secondary)]/60 focus:outline-none focus:ring-2 focus:ring-[#52A683]/45 focus:border-[#52A683] transition-all disabled:opacity-60 ${
                        customTopicError
                          ? 'border-[#D46A5E] ring-2 ring-[#D46A5E]/30'
                          : 'border-[var(--dp-border)]'
                      }`}
                    />
                    {customTopicError && (
                      <p className="text-[11px] font-medium text-[#D46A5E]">
                        {customTopicError}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CUSTOM_TOPIC_PRESETS.map((preset) => {
                        const isSelected = customTopicDraft.trim() === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            disabled={timer.status !== 'idle'}
                            onClick={() => {
                              setCustomTopicDraft(preset);
                              setCustomTopicError('');
                              configurePreset({
                                roadmapId: null,
                                roadmapTitle: null,
                                linkedTask: null,
                                customTopic: preset,
                              });
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                              isSelected
                                ? 'bg-[#3B8266]/20 border-[#52A683] text-[#52A683]'
                                : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] hover:border-[#3B8266]/50'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {isRunning ? (
              <button
                type="button"
                onClick={pauseSession}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#D99B42] text-[#0E1210] text-sm font-bold cursor-pointer"
              >
                <Pause className="w-4 h-4" /> Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartFocus}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-bold cursor-pointer"
              >
                <Play className="w-4 h-4" /> {isPaused ? 'Resume' : 'Start Focus'}
              </button>
            )}

            {(isRunning || isPaused) && (
              <>
                <button
                  type="button"
                  onClick={handleComplete}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl dp-card-alt text-sm font-semibold text-[#52A683] hover:border-[#3B8266]/50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Complete
                </button>
                <button
                  type="button"
                  onClick={resetSession}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl dp-card-alt text-sm font-medium text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Reset
                </button>
              </>
            )}
          </div>

          {/* Ambient Soundscape Control Pill */}
          <div className="w-full max-w-md dp-card-alt rounded-2xl p-3.5 space-y-3 border border-[var(--dp-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dp-text)]">
                <AudioLines className="w-4 h-4 text-[#52A683]" />
                Ambient Soundscape
              </span>
              <span className="text-[10px] font-mono text-[var(--dp-text-secondary)]">
                Auto-pauses on stop
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {AMBIENT_MODES.map((m) => {
                const active = ambientMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setAmbientMode(m.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#3B8266] text-white shadow-sm'
                        : 'dp-card text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 pt-0.5">
              {ambientVolume <= 0.01 || ambientMode === 'off' ? (
                <VolumeX className="w-4 h-4 text-[var(--dp-text-secondary)] shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#52A683] shrink-0" />
              )}
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={ambientVolume}
                onChange={(e) => setAmbientVolume(Number(e.target.value))}
                aria-label="Ambient soundscape volume"
                className="w-full accent-[#3B8266] cursor-pointer"
              />
              <span className="text-[11px] font-mono text-[var(--dp-text-secondary)] w-9 text-right shrink-0">
                {Math.round(ambientVolume * 100)}%
              </span>
            </div>
          </div>
        </div>

        {/* Today's Focus Sessions Log */}
        <div className="lg:col-span-5 dp-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Today&apos;s Focus Sessions{' '}
              <span className="whitespace-nowrap">({istDate})</span>
            </h2>
            <span className="text-xs font-mono text-[#52A683] whitespace-nowrap shrink-0">
              {Math.round(
                sessions
                  .filter((s) => s.status === 'completed')
                  .reduce((sum, s) => sum + (s.durationSeconds || 0), 0) / 60
              )}{' '}
              min total
            </span>
          </div>

          {sessions.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--dp-text-secondary)]">
              No focus sessions recorded today yet. Start a timer block to log deep work.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="dp-card-alt rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--dp-text)] truncate">
                      {s.taskTitle || s.customTopic || s.roadmap?.title || 'General Focus'}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--dp-text-secondary)] truncate">
                      {s.taskTitle && s.roadmap?.title
                        ? `${s.roadmap.title} • `
                        : !s.taskTitle && s.customTopic
                          ? 'Custom Topic • '
                          : ''}
                      {s.mode} • {s.status}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#52A683] shrink-0">
                    {Math.round((s.durationSeconds || 0) / 60)}m
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
