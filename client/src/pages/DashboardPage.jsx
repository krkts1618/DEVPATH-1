import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CalendarArrowUp,
  CheckCircle2,
  Code2,
  Coffee,
  ExternalLink,
  FileJson,
  Flame,
  FolderKanban,
  Lock,
  Play,
  Plus,
  Repeat,
  ShieldCheck,
  Sparkles,
  Sprout,
  Timer,
} from 'lucide-react';
import {
  AnimatedCheckbox,
  AnimatedProgressBar,
  AnimatedProgressRing,
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
  TactileCard,
} from '../components/MotionPrimitives.jsx';
import ActivityHeatmap from '../components/ActivityHeatmap.jsx';
import DailyVocabWidget from '../components/DailyVocabWidget.jsx';
import SolveProblemDrawer from '../components/SolveProblemDrawer.jsx';
import SyllabusImportModal from '../components/SyllabusImportModal.jsx';
import TaskCheckupRow from '../components/TaskCheckupRow.jsx';
import { useTimer } from '../context/TimerContext.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import {
  formatISTDisplayDate,
  getClientISTDateString,
  getClientISTDayOfWeek,
  getClientISTGreeting,
} from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

export default function DashboardPage() {
  const navigate = useNavigate();
  const istDate = getClientISTDateString();
  const isWeekend = getClientISTDayOfWeek(istDate) >= 6;
  const { startTaskFocus, linkedTask, isRunning, isPaused } = useTimer();

  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState('visual');
  const [solveDrawerOpen, setSolveDrawerOpen] = useState(false);

  const { data, isLoading, mutate, refetch } = useSWRQuery(
    `/workspace/today?date=${istDate}`,
    async () => (await api.get(`/workspace/today?date=${istDate}`)).data.data
  );

  const { data: categories = [] } = useSWRQuery(
    '/roadmaps/categories',
    async () => (await api.get('/roadmaps/categories')).data.data
  );

  const handleToggleRoadmapTask = async (roadmapId, task) => {
    const nextCompleted = !task.isCompleted;
    const previous = data;

    mutate((curr) => {
      if (!curr) return curr;
      const delta = nextCompleted ? 1 : -1;
      return {
        ...curr,
        streak: curr.streak
          ? {
              ...curr.streak,
              completedToday: Math.max(0, (curr.streak.completedToday || 0) + delta),
            }
          : curr.streak,
        activeRoadmaps: (curr.activeRoadmaps || []).map((rm) => {
          if (rm.id !== roadmapId || !rm.nextDay) return rm;
          const updatedTasks = rm.nextDay.tasks.map((t) =>
            t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
          );
          const allDone =
            updatedTasks.length > 0 && updatedTasks.every((t) => t.isCompleted);
          return {
            ...rm,
            nextDay: {
              ...rm.nextDay,
              isCompleted: allDone,
              isCompletedToday: allDone,
              tasks: updatedTasks,
            },
          };
        }),
      };
    });

    try {
      await api.post(`/tasks/${task.id}/toggle`, {
        isCompleted: nextCompleted,
      });
      refetch();
    } catch (err) {
      mutate(previous);
      toastBus.emit({
        type: 'error',
        title: 'Task Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handlePostponeTask = async (roadmapId, task) => {
    const previous = data;

    mutate((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        activeRoadmaps: (curr.activeRoadmaps || []).map((rm) => {
          if (rm.id !== roadmapId || !rm.nextDay) return rm;
          return {
            ...rm,
            nextDay: {
              ...rm.nextDay,
              isCarriedForward: true,
              tasks: rm.nextDay.tasks.map((t) =>
                t.id === task.id
                  ? {
                      ...t,
                      isCarriedForward: true,
                      carryForwardCount: (t.carryForwardCount || 0) + 1,
                    }
                  : t
              ),
            },
          };
        }),
      };
    });

    try {
      await api.post(`/tasks/${task.id}/postpone`, {});
      refetch();
      toastBus.emit({
        type: 'info',
        title: 'Task Postponed',
        message: "Moved to tomorrow's queue — finish strong!",
      });
    } catch (err) {
      mutate(previous);
      toastBus.emit({
        type: 'error',
        title: 'Postpone Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handlePostponeDay = async (dayId) => {
    try {
      await api.post(`/days/${dayId}/postpone`, {});
      refetch();
      toastBus.emit({
        type: 'info',
        title: 'Day Postponed',
        message: "Moved to tomorrow's queue — finish strong!",
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Postpone Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleTogglePersonalTask = async (task) => {
    const nextCompleted = !task.isCompleted;
    const previous = data;

    mutate((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        personalTasks: (curr.personalTasks || []).map((pt) =>
          pt.id === task.id ? { ...pt, isCompleted: nextCompleted } : pt
        ),
      };
    });

    try {
      await api.patch(`/planner/personal-tasks/${task.id}`, {
        isCompleted: nextCompleted,
      });
    } catch (err) {
      mutate(previous);
      toastBus.emit({
        type: 'error',
        title: 'Failed to Update Task',
        message: extractErrorMessage(err),
      });
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 rounded-2xl dp-card" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-2xl dp-card" />
          <div className="h-80 rounded-2xl dp-card" />
        </div>
      </div>
    );
  }

  const streak = data?.streak ?? {
    currentStreak: 0,
    longestStreak: 0,
    totalQualifyingDays: 0,
    completedToday: 0,
    requiredToday: isWeekend ? 0 : 3,
    freezes: { used: 0, remaining: 4, limit: 4 },
  };
  const activeRoadmaps = data?.activeRoadmaps ?? [];
  const personalTasks = data?.personalTasks ?? [];
  const dueRevisionsCount = data?.dueRevisionsCount ?? 0;
  const recentCompletions = data?.recentCompletions ?? [];
  const todayPotd = data?.todayPotd ?? null;
  const activeProject = data?.activeProject ?? null;

  const handleCompleteActiveProjectTask = async (projTask) => {
    if (!projTask?.id) return;
    const prev = data;
    mutate((curr) => {
      if (!curr?.activeProject) return curr;
      const mTotal = curr.activeProject.milestonesTotal || 0;
      const mDone = curr.activeProject.milestonesCompleted || 0;
      const tTotal = curr.activeProject.tasksTotal || 0;
      const tDone = Math.min(tTotal || 1, (curr.activeProject.tasksCompleted || 0) + 1);
      const mRatio = mTotal > 0 ? mDone / mTotal : null;
      const tRatio = tTotal > 0 ? tDone / tTotal : null;
      const nextProgress =
        mRatio !== null && tRatio !== null
          ? Math.round((mRatio * 0.5 + tRatio * 0.5) * 100)
          : Math.round((mRatio ?? tRatio ?? 0) * 100);
      return {
        ...curr,
        activeProject: {
          ...curr.activeProject,
          tasksCompleted: tDone,
          nextTask: null,
          weightedProgress: nextProgress,
        },
      };
    });

    try {
      await api.patch(`/projects/tasks/${projTask.id}`, { isCompleted: true });
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Build Task Completed',
        message: `"${projTask.title}" checked off!`,
      });
    } catch (err) {
      mutate(prev);
      toastBus.emit({
        type: 'error',
        title: 'Task Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const POTD_REASON_LABELS = {
    carry_forward: 'Carried Forward',
    spaced_revision: 'Spaced Revision',
    weakest_pattern: 'Weakest Pattern',
    manual_pick: 'Manual Pick',
  };

  const openModalWithTab = (tabName) => {
    setModalInitialTab(tabName);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <TactileCard hoverLift={false} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <AnimatedProgressRing
            completed={streak.completedToday}
            required={streak.requiredToday}
          />
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[#3B8266]/15 text-[#52A683] border border-[#3B8266]/30 whitespace-nowrap">
                {formatISTDisplayDate(istDate)} • IST
              </span>
              {data?.isRestDay && (
                <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-[#D99B42]/15 text-[#D99B42] border border-[#D99B42]/30">
                  <Coffee className="w-3 h-3" /> Planned Rest Day
                </span>
              )}
              {isWeekend && !data?.isRestDay && (
                <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-[#52A683]/15 text-[#52A683] border border-[#52A683]/30">
                  <Sparkles className="w-3 h-3" /> Weekend Review Mode
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--dp-text)]">
              {getClientISTGreeting()}, Ravi
            </h1>
            <p className="text-sm text-[var(--dp-text-secondary)] mt-1">
              {streak.requiredToday === 0
                ? 'Weekends never break your streak. Extra completions count as bonus qualifying days.'
                : streak.completedToday >= streak.requiredToday
                  ? 'Daily learning target achieved! Keep the momentum going or review flashcards.'
                  : `Complete ${streak.requiredToday - streak.completedToday} more roadmap task(s) today to lock in your weekday streak.`}
            </p>
          </div>
        </div>

        {/* Streak & Monthly Freezes Pill */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
          <div className="dp-card-alt rounded-2xl px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#3B8266]/20 flex items-center justify-center text-[#52A683]">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <p className="text-lg font-bold font-mono text-[var(--dp-text)] leading-tight">
                {streak.currentStreak}d
              </p>
              <p className="text-[11px] text-[var(--dp-text-secondary)]">
                Best {streak.longestStreak}d • {streak.totalQualifyingDays} total
              </p>
            </div>
          </div>

          <div className="dp-card-alt rounded-2xl px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#52A683]/15 flex items-center justify-center text-[#52A683]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-lg font-bold font-mono text-[var(--dp-text)] leading-tight">
                {streak.freezes?.remaining ?? 4}/4
              </p>
              <p className="text-[11px] text-[var(--dp-text-secondary)]">
                Freezes left
              </p>
            </div>
          </div>
        </div>
      </TactileCard>

      {/* Due Revisions Alert Card */}
      <AnimatePresence>
        {dueRevisionsCount > 0 && (
          <motion.section
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="rounded-2xl p-4 border border-[#D99B42]/45 bg-[#D99B42]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#D99B42]/20 flex items-center justify-center text-[#D99B42] shrink-0">
                <Repeat className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--dp-text)]">
                  {dueRevisionsCount} Spaced-Repetition Card{dueRevisionsCount > 1 ? 's' : ''} Due Today
                </p>
                <p className="text-xs text-[var(--dp-text-secondary)]">
                  Run a quick 2-minute flashcard drill to lock in Telugu vocabulary and core CS concepts.
                </p>
              </div>
            </div>
            <Link
              to="/revision"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D99B42] text-[#0E1210] text-xs font-bold hover:opacity-90 transition-opacity shrink-0"
            >
              Start Quick Drill <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Problem of the Day (POTD) Spotlight Card */}
      {todayPotd?.problem ? (
        <TactileCard
          hoverLift={false}
          className={`p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            todayPotd.isCompleted
              ? 'border-[#3B8266]/45 bg-[#3B8266]/[0.06]'
              : 'border-[#D99B42]/35'
          }`}
        >
          <div className="flex items-start gap-4 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                todayPotd.isCompleted
                  ? 'bg-[#3B8266]/20 text-[#52A683]'
                  : 'bg-[#D99B42]/18 text-[#D99B42]'
              }`}
            >
              {todayPotd.isCompleted ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <Code2 className="w-6 h-6" />
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#D99B42]">
                  {todayPotd.isCompleted
                    ? '✓ POTD Cracked Today'
                    : 'Problem of the Day (POTD)'}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full dp-card-alt text-[var(--dp-text)]">
                  {todayPotd.problem.platform}
                </span>
                <span
                  className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full ${
                    todayPotd.problem.difficulty === 'Easy'
                      ? 'bg-[#3B8266]/20 text-[#52A683]'
                      : todayPotd.problem.difficulty === 'Medium'
                        ? 'bg-[#D99B42]/20 text-[#D99B42]'
                        : 'bg-[#D46A5E]/20 text-[#D46A5E]'
                  }`}
                >
                  {todayPotd.problem.difficulty}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#3B8266]/15 text-[#52A683]">
                  {todayPotd.problem.pattern}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#D99B42]/15 text-[#D99B42]">
                  {POTD_REASON_LABELS[todayPotd.sourceReason] || 'Daily Pick'}
                </span>
              </div>

              <h2 className="text-base font-bold text-[var(--dp-text)] break-words">
                {todayPotd.problem.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {todayPotd.problem.problemUrl && (
              <a
                href={todayPotd.problem.problemUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text)] hover:border-[#3B8266]/50"
              >
                Problem Link <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setSolveDrawerOpen(true)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                todayPotd.isCompleted
                  ? 'dp-card-alt text-[#52A683] border border-[#3B8266]/40'
                  : 'bg-[#3B8266] hover:bg-[#52A683] text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              {todayPotd.isCompleted ? 'Review Solution' : 'Solve in Workspace'}
            </button>
          </div>
        </TactileCard>
      ) : (
        <TactileCard hoverLift={false} className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Code2 className="w-5 h-5 text-[#52A683]" />
            <p className="text-xs text-[var(--dp-text-secondary)]">
              Import your curated DSA problems in the DSA Vault to unlock your daily Problem of the Day (POTD).
            </p>
          </div>
          <Link
            to="/dsa-vault"
            className="text-xs font-semibold text-[#52A683] hover:underline shrink-0"
          >
            Open DSA Vault →
          </Link>
        </TactileCard>
      )}

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Today's Learning Queue */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Today&apos;s Learning Queue
            </h2>
            <Link
              to="/planner"
              className="text-xs font-medium text-[#52A683] hover:underline flex items-center gap-1"
            >
              Open Full Planner <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {activeRoadmaps.length === 0 ? (
            <TactileCard
              hoverLift={false}
              className="p-8 sm:p-10 text-center space-y-4 border-dashed border-[#3B8266]/35"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#3B8266]/15 border border-[#3B8266]/30 flex items-center justify-center mx-auto text-[#52A683]">
                <Sprout className="w-7 h-7" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-base font-bold text-[var(--dp-text)]">
                  Clean Slate — Ready to Build
                </h3>
                <p className="text-sm text-[var(--dp-text-secondary)] leading-relaxed">
                  Your engineering workspace is ready. Add your first roadmap or import a custom syllabus to start tracking your 5-day IST streak.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => openModalWithTab('visual')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Create Roadmap
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => openModalWithTab('json')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl dp-card-alt border border-[var(--dp-border)] hover:border-[#3B8266]/50 text-[var(--dp-text)] text-sm font-semibold transition-colors cursor-pointer"
                >
                  <FileJson className="w-4 h-4 text-[#52A683]" /> Import JSON Syllabus
                </motion.button>
              </div>
            </TactileCard>
          ) : (
            <StaggerContainer className="space-y-4">
              {activeRoadmaps.map((rm) => {
                const dayCompletedToday = Boolean(rm.nextDay?.isCompletedToday);
                const nextDayNum =
                  rm.nextDay?.nextDayNumber ??
                  (rm.nextDay?.dayNumber ? rm.nextDay.dayNumber + 1 : null);
                const hasIncompleteTasks = Boolean(
                  rm.nextDay?.tasks?.some((t) => !t.isCompleted)
                );

                return (
                  <StaggerItem key={rm.id}>
                    <TactileCard
                      className={`p-5 space-y-3.5 ${
                        dayCompletedToday
                          ? 'border-[#3B8266]/45 bg-[#3B8266]/[0.05] dark:bg-[#151B18]/80'
                          : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md dp-card-alt text-[#52A683]">
                              {rm.categoryName}
                            </span>
                            {rm.nextDay && (
                              <span className="text-[11px] font-mono text-[var(--dp-text-secondary)]">
                                Day {rm.nextDay.dayNumber} • ~{rm.nextDay.estimatedMinutes}m
                              </span>
                            )}
                            {dayCompletedToday && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#3B8266]/20 text-[#52A683] border border-[#3B8266]/35">
                                Completed today • Day {nextDayNum} unlocks tomorrow
                              </span>
                            )}
                            {!dayCompletedToday && rm.nextDay?.isCarriedForward && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#D99B42]/18 text-[#D99B42] border border-[#D99B42]/35">
                                Carried Forward
                              </span>
                            )}
                          </div>
                          <Link
                            to={`/roadmaps/${rm.id}`}
                            className="block text-base font-bold text-[var(--dp-text)] hover:text-[#52A683] transition-colors mt-1"
                          >
                            {rm.title}
                          </Link>
                          {rm.nextDay && (
                            <p className="text-xs text-[var(--dp-text-secondary)] mt-0.5">
                              {rm.nextDay.moduleTitle} — {rm.nextDay.title}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!dayCompletedToday && hasIncompleteTasks && rm.nextDay && (
                            <button
                              type="button"
                              onClick={() => handlePostponeDay(rm.nextDay.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg dp-card-alt text-[11px] font-medium text-[var(--dp-text-secondary)] hover:text-[#D99B42] hover:border-[#D99B42]/45 transition-colors cursor-pointer"
                              title="Postpone remaining tasks to tomorrow's queue"
                            >
                              <CalendarArrowUp className="w-3 h-3" />
                              Postpone
                            </button>
                          )}
                          <span className="text-xs font-mono font-semibold text-[#52A683]">
                            {rm.progressPercent}%
                          </span>
                        </div>
                      </div>

                      {rm.nextDay?.tasks?.length > 0 ? (
                        <div className="space-y-2 pt-1">
                          <AnimatePresence initial={false}>
                            {rm.nextDay.tasks.map((task) => (
                              <TaskCheckupRow
                                key={task.id}
                                task={task}
                                isFocusing={
                                  (isRunning || isPaused) && linkedTask?.id === task.id
                                }
                                onFocus={(clickedTask) =>
                                  startTaskFocus(
                                    {
                                      id: clickedTask.id,
                                      title: clickedTask.title,
                                      roadmapId: rm.id,
                                      roadmapTitle: rm.title,
                                      taskSource: 'roadmap',
                                    },
                                    25
                                  )
                                }
                                onToggle={(clickedTask) =>
                                  handleToggleRoadmapTask(rm.id, clickedTask)
                                }
                                onPostpone={
                                  !dayCompletedToday
                                    ? (clickedTask) =>
                                        handlePostponeTask(rm.id, clickedTask)
                                    : null
                                }
                              />
                            ))}
                          </AnimatePresence>

                          {dayCompletedToday && (
                            <div className="mt-2 p-3 rounded-xl bg-[#3B8266]/12 border border-[#3B8266]/35 flex items-center justify-between gap-2 text-xs text-[#52A683]">
                              <span className="font-medium flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                {rm.nextDay.hasNextDay === false
                                  ? `✓ Day ${rm.nextDay.dayNumber} mastered today — Roadmap complete!`
                                  : `✓ Day ${rm.nextDay.dayNumber} mastered today — Day ${nextDayNum} unlocks tomorrow`}
                              </span>
                              {rm.nextDay.hasNextDay !== false && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] opacity-85 shrink-0">
                                  <Lock className="w-3 h-3" /> Day {nextDayNum} locked
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : rm.nextDay ? (
                        <div className="p-3 rounded-xl dp-card-alt flex items-center justify-between gap-2 text-xs text-[var(--dp-text-secondary)]">
                          <span>No tasks added for Day {rm.nextDay.dayNumber} yet.</span>
                          <Link
                            to={`/roadmaps/${rm.id}`}
                            className="text-[#52A683] font-semibold hover:underline shrink-0"
                          >
                            + Add Tasks
                          </Link>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl dp-card-alt text-xs text-[#52A683] flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          All scheduled days completed for this roadmap!
                        </div>
                      )}
                    </TactileCard>
                  </StaggerItem>
                );
              })}
            </StaggerContainer>
          )}

          {/* Personal Tasks for Today */}
          {personalTasks.length > 0 && (
            <TactileCard hoverLift={false} className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-[var(--dp-text)]">
                Today&apos;s Personal Tasks
              </h3>
              <div className="space-y-2">
                {personalTasks.map((pt) => (
                  <div
                    key={pt.id}
                    onClick={() => handleTogglePersonalTask(pt)}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl dp-card-alt hover:border-[#3B8266]/45 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AnimatedCheckbox
                        checked={pt.isCompleted}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTogglePersonalTask(pt);
                        }}
                      />
                      <span
                        className={`text-sm truncate ${
                          pt.isCompleted
                            ? 'line-through text-[var(--dp-text-secondary)]'
                            : 'text-[var(--dp-text)]'
                        }`}
                      >
                        {pt.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!pt.isCompleted && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startTaskFocus(
                              {
                                id: pt.id,
                                title: pt.title,
                                roadmapId: null,
                                roadmapTitle: 'Personal Task',
                                taskSource: 'personal',
                              },
                              25
                            );
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            (isRunning || isPaused) && linkedTask?.id === pt.id
                              ? 'bg-[#3B8266]/25 text-[#52A683] border border-[#52A683]/45'
                              : 'dp-card text-[var(--dp-text-secondary)] hover:text-[#52A683]'
                          }`}
                          title="Start 25m Focus Session bound to this task"
                        >
                          {(isRunning || isPaused) && linkedTask?.id === pt.id ? (
                            <Timer className="w-3 h-3 animate-pulse" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          {(isRunning || isPaused) && linkedTask?.id === pt.id
                            ? 'Focusing'
                            : 'Focus'}
                        </button>
                      )}
                      <span
                        className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded ${
                          pt.priority === 'high'
                            ? 'bg-[#D46A5E]/15 text-[#D46A5E]'
                            : 'dp-card text-[var(--dp-text-secondary)]'
                        }`}
                      >
                        {pt.priority}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </TactileCard>
          )}
        </div>

        {/* Right Column: Active Roadmaps Progress + Recent Activity */}
        <div className="space-y-6 min-w-0">
          <TactileCard hoverLift={false} className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[var(--dp-text)]">
                Active Roadmaps
              </h2>
              <Link
                to="/roadmaps"
                className="text-xs font-medium text-[#52A683] hover:underline"
              >
                Manage
              </Link>
            </div>

            {activeRoadmaps.length === 0 ? (
              <p className="text-xs text-[var(--dp-text-secondary)]">
                No active roadmaps yet.
              </p>
            ) : (
              <div className="space-y-3.5">
                {activeRoadmaps.map((rm) => (
                  <Link
                    key={rm.id}
                    to={`/roadmaps/${rm.id}`}
                    className="block group"
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-[var(--dp-text)] group-hover:text-[#52A683] transition-colors truncate pr-2">
                        {rm.title}
                      </span>
                      <span className="font-mono text-[var(--dp-text-secondary)] shrink-0">
                        {rm.completedDays}/{rm.totalDays}d
                      </span>
                    </div>
                    <AnimatedProgressBar percent={rm.progressPercent || 0} />
                  </Link>
                ))}
              </div>
            )}
          </TactileCard>

          <TactileCard hoverLift={false} className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-[#52A683]" />
                <h2 className="text-base font-bold text-[var(--dp-text)]">
                  Active Build Spotlight
                </h2>
              </div>
              <Link
                to={activeProject ? `/projects/${activeProject.id}` : '/projects'}
                className="text-xs font-medium text-[#52A683] hover:underline"
              >
                {activeProject ? 'Open Studio' : 'Projects'}
              </Link>
            </div>

            {!activeProject ? (
              <div className="p-3.5 rounded-xl dp-card-alt text-xs text-[var(--dp-text-secondary)] space-y-2">
                <p>No active in-progress project build yet.</p>
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-1 font-semibold text-[#52A683] hover:underline"
                >
                  Launch a Project Blueprint <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/projects/${activeProject.id}`}
                    className="text-sm font-bold text-[var(--dp-text)] hover:text-[#52A683] transition-colors truncate"
                  >
                    {activeProject.title}
                  </Link>
                  <span className="text-xs font-mono font-bold text-[#52A683] shrink-0">
                    {activeProject.weightedProgress ?? 0}%
                  </span>
                </div>

                <AnimatedProgressBar percent={activeProject.weightedProgress || 0} />

                {(activeProject.techStack || []).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {activeProject.techStack.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-mono px-2 py-0.5 rounded dp-card-alt text-[var(--dp-text-secondary)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {activeProject.nextTask ? (
                  <button
                    type="button"
                    onClick={() => handleCompleteActiveProjectTask(activeProject.nextTask)}
                    className="w-full flex items-center gap-2.5 p-2.5 rounded-xl dp-card-alt border border-[var(--dp-border)] hover:border-[#3B8266]/55 text-left transition-colors cursor-pointer group"
                    title="Mark next project task complete"
                  >
                    <AnimatedCheckbox
                      size="sm"
                      checked={false}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCompleteActiveProjectTask(activeProject.nextTask);
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-mono uppercase text-[#52A683]">
                        Next Build Task
                      </p>
                      <p className="text-xs font-medium text-[var(--dp-text)] group-hover:text-[#52A683] truncate">
                        {activeProject.nextTask.title}
                      </p>
                    </div>
                  </button>
                ) : (
                  <p className="text-xs text-[#52A683] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    All queued build tasks completed!
                  </p>
                )}
              </div>
            )}
          </TactileCard>

          <TactileCard hoverLift={false} className="p-5 space-y-4">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Recent Activity
            </h2>
            {recentCompletions.length === 0 ? (
              <div className="text-center py-6">
                <AlertTriangle className="w-6 h-6 text-[var(--dp-text-secondary)] mx-auto mb-2 opacity-60" />
                <p className="text-xs text-[var(--dp-text-secondary)]">
                  Complete your first task today to build your activity log.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentCompletions.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 text-xs pb-2.5 border-b border-[var(--dp-border)] last:border-b-0 last:pb-0"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#52A683] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--dp-text)] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[var(--dp-text-secondary)] truncate">
                        {item.roadmapTitle} • Day {item.dayNumber}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TactileCard>

          <DailyVocabWidget />
        </div>
      </div>

      {/* Compact Consistency Heatmap */}
      <ActivityHeatmap compact />

      <SyllabusImportModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTab={modalInitialTab}
        existingCategories={categories.map((c) => c.name)}
        onSuccess={(created) => {
          refetch();
          if (created?.id) {
            navigate(`/roadmaps/${created.id}`);
          }
        }}
      />

      <SolveProblemDrawer
        isOpen={solveDrawerOpen}
        onClose={() => setSolveDrawerOpen(false)}
        problem={todayPotd?.problem}
        potdId={todayPotd?.potdId}
        onSuccess={() => refetch()}
      />
    </div>
  );
}
