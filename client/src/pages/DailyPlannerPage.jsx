import { useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Coffee,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import DailyVocabWidget from '../components/DailyVocabWidget.jsx';
import TaskCheckupRow from '../components/TaskCheckupRow.jsx';
import { useTimer } from '../context/TimerContext.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import {
  addClientISTDays,
  formatISTDisplayDate,
  getClientISTDateString,
  getClientISTDayOfWeek,
  getClientISTWeekKey,
} from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

export default function DailyPlannerPage() {
  const todayIST = getClientISTDateString();
  const [selectedDate, setSelectedDate] = useState(getClientISTDateString);
  const { startTaskFocus, linkedTask, isRunning, isPaused } = useTimer();
  const dayOfWeek = getClientISTDayOfWeek(selectedDate);
  const isSaturday = dayOfWeek === 6;
  const isSunday = dayOfWeek === 7;
  const fallbackWeekKey = getClientISTWeekKey(selectedDate);

  // Personal Task form
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('medium');
  const [rebalancing, setRebalancing] = useState(false);
  const [showOverdueTasks, setShowOverdueTasks] = useState(false);

  // Sunday Assessment form
  const [topic, setTopic] = useState('');
  const [rating, setRating] = useState('understood');
  const [mistakes, setMistakes] = useState('');
  const [weakAreas, setWeakAreas] = useState('');
  const [nextWeekGoal, setNextWeekGoal] = useState('');
  const [submittingAssessment, setSubmittingAssessment] = useState(false);

  const { data: planner, mutate: mutatePlanner, refetch: refetchPlanner } =
    useSWRQuery(`/planner/today?date=${selectedDate}`, async () => {
      const res = await api.get(`/planner/today?date=${selectedDate}`);
      return res.data.data;
    });

  const { data: workspace, mutate: mutateWorkspace, refetch: refetchWorkspace } = useSWRQuery(
    `/workspace/today?date=${selectedDate}`,
    async () => (await api.get(`/workspace/today?date=${selectedDate}`)).data.data
  );

  const { data: weekendData, refetch: refetchWeekend } = useSWRQuery(
    `/planner/weekend-review?date=${selectedDate}`,
    async () =>
      (await api.get(`/planner/weekend-review?date=${selectedDate}`)).data.data
  );

  const handleToggleRoadmapTask = async (task) => {
    const nextCompleted = !task.isCompleted;
    const prev = planner;
    const prevWorkspace = workspace;
    mutatePlanner((curr) =>
      curr
        ? {
            ...curr,
            roadmapTasks: (curr.roadmapTasks || []).map((t) =>
              t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
            ),
            overdueTasks: (curr.overdueTasks || []).map((t) =>
              t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
            ),
          }
        : curr
    );
    mutateWorkspace((curr) =>
      curr
        ? {
            ...curr,
            activeRoadmaps: (curr.activeRoadmaps || []).map((rm) =>
              rm.nextDay
                ? {
                    ...rm,
                    nextDay: {
                      ...rm.nextDay,
                      tasks: (rm.nextDay.tasks || []).map((t) =>
                        t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
                      ),
                    },
                  }
                : rm
            ),
          }
        : curr
    );

    try {
      await api.post(`/tasks/${task.id}/toggle`, {
        isCompleted: nextCompleted,
      });
      refetchPlanner();
      refetchWorkspace();
    } catch (err) {
      mutatePlanner(prev);
      mutateWorkspace(prevWorkspace);
      toastBus.emit({
        type: 'error',
        title: 'Toggle Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handlePostponeRoadmapTask = async (task) => {
    const prev = planner;
    const prevWorkspace = workspace;
    mutatePlanner((curr) =>
      curr
        ? {
            ...curr,
            roadmapTasks: (curr.roadmapTasks || []).filter((t) => t.id !== task.id),
            overdueTasks: (curr.overdueTasks || []).filter((t) => t.id !== task.id),
          }
        : curr
    );
    mutateWorkspace((curr) =>
      curr
        ? {
            ...curr,
            activeRoadmaps: (curr.activeRoadmaps || []).map((rm) =>
              rm.nextDay
                ? {
                    ...rm,
                    nextDay: {
                      ...rm.nextDay,
                      isCarriedForward: true,
                      tasks: (rm.nextDay.tasks || []).map((t) =>
                        t.id === task.id
                          ? {
                              ...t,
                              isCarriedForward: true,
                              carryForwardCount: (t.carryForwardCount || 0) + 1,
                            }
                          : t
                      ),
                    },
                  }
                : rm
            ),
          }
        : curr
    );

    try {
      await api.post(`/tasks/${task.id}/postpone`, {});
      refetchPlanner();
      refetchWorkspace();
      toastBus.emit({
        type: 'info',
        title: 'Task Postponed',
        message: "Moved to tomorrow's queue — finish strong!",
      });
    } catch (err) {
      mutatePlanner(prev);
      mutateWorkspace(prevWorkspace);
      toastBus.emit({
        type: 'error',
        title: 'Postpone Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleAddPersonalTask = async (e) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      await api.post('/planner/personal-tasks', {
        title: newTaskTitle.trim(),
        scheduledDate: selectedDate,
        priority: newTaskPriority,
      });
      setNewTaskTitle('');
      refetchPlanner();
      toastBus.emit({
        type: 'success',
        title: 'Task Added',
        message: 'Personal task scheduled for ' + selectedDate,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Add Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleTogglePersonalTask = async (pt) => {
    const nextCompleted = !pt.isCompleted;
    const prev = planner;
    mutatePlanner((curr) =>
      curr
        ? {
            ...curr,
            personalTasks: curr.personalTasks.map((item) =>
              item.id === pt.id ? { ...item, isCompleted: nextCompleted } : item
            ),
          }
        : curr
    );
    try {
      await api.patch(`/planner/personal-tasks/${pt.id}`, {
        isCompleted: nextCompleted,
      });
    } catch (err) {
      mutatePlanner(prev);
      toastBus.emit({
        type: 'error',
        title: 'Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleDeletePersonalTask = async (id) => {
    try {
      await api.delete(`/planner/personal-tasks/${id}`);
      refetchPlanner();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleToggleRestDay = async () => {
    const currentlyRest = Boolean(workspace?.isRestDay);
    try {
      if (currentlyRest) {
        await api.delete(`/planner/rest-days/${selectedDate}`);
        toastBus.emit({
          type: 'info',
          title: 'Rest Day Removed',
          message: `${selectedDate} restored as an active study day.`,
        });
      } else {
        await api.post('/planner/rest-days', {
          restDate: selectedDate,
          note: 'Planned recovery day',
        });
        toastBus.emit({
          type: 'success',
          title: 'Planned Rest Day Saved',
          message: `${selectedDate} will safely preserve your streak.`,
        });
      }
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Rest Day Error',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleRebalance = async () => {
    setRebalancing(true);
    try {
      const res = await api.post('/planner/rebalance', { date: selectedDate });
      const count = res.data?.data?.rebalancedCount ?? 0;
      refetchPlanner();
      toastBus.emit({
        type: 'success',
        title: 'Burnout Shield Applied',
        message:
          count > 0
            ? `Rebalanced ${count} overdue task(s) across Mon–Fri IST (max 6/day).`
            : 'Your queue is already clean — no overdue tasks found.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Rebalance Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setRebalancing(false);
    }
  };

  const handleSubmitAssessment = async (e) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setSubmittingAssessment(true);
    try {
      await api.post('/planner/assessments', {
        topic: topic.trim(),
        rating,
        mistakes: mistakes.trim() || null,
        weakAreas: weakAreas.trim() || null,
        nextWeekGoal: nextWeekGoal.trim() || null,
      });
      setTopic('');
      setMistakes('');
      setWeakAreas('');
      setNextWeekGoal('');
      refetchWeekend();
      toastBus.emit({
        type: 'success',
        title: 'Assessment Saved',
        message: 'Weekly self-assessment logged.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Assessment Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmittingAssessment(false);
    }
  };

  const roadmapTasks = planner?.roadmapTasks ?? [];
  const personalTasks = planner?.personalTasks ?? [];
  const overdueCount = planner?.overdueCount ?? 0;
  const overdueTasks = planner?.overdueTasks ?? [];
  const displayWeekKey = weekendData?.weekKey || fallbackWeekKey;
  const activeProgressionTasks =
    selectedDate === todayIST
      ? (workspace?.activeRoadmaps || []).flatMap((rm) =>
          (rm.nextDay?.tasks || []).map((t) => ({
            ...t,
            roadmap: { id: rm.id, title: rm.title },
            roadmapDay: {
              id: rm.nextDay.id,
              dayNumber: rm.nextDay.dayNumber,
              title: rm.nextDay.title,
            },
          }))
        )
      : [];

  return (
    <div className="space-y-6">
      {/* Header & Date Stepper */}
      <div className="dp-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[var(--dp-text)]">
              Daily Planner
            </h1>
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[#3B8266]/15 text-[#52A683]">
              {isSaturday
                ? 'Saturday Recollection'
                : isSunday
                  ? 'Sunday Self-Assessment'
                  : 'Mon–Fri Learning Mode'}
            </span>
          </div>
          <p className="text-xs text-[var(--dp-text-secondary)] mt-1">
            {formatISTDisplayDate(selectedDate)} (Asia/Kolkata)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center dp-card-alt rounded-xl p-1">
            <button
              type="button"
              onClick={() => setSelectedDate((d) => addClientISTDays(d, -1))}
              className="p-1.5 rounded-lg hover:bg-[var(--dp-card)] text-[var(--dp-text-secondary)] cursor-pointer"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(getClientISTDateString())}
              className="px-3 py-1 text-xs font-mono font-medium text-[var(--dp-text)] hover:text-[#52A683] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate((d) => addClientISTDays(d, 1))}
              className="p-1.5 rounded-lg hover:bg-[var(--dp-card)] text-[var(--dp-text-secondary)] cursor-pointer"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleRestDay}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              workspace?.isRestDay
                ? 'bg-[#D99B42]/20 border-[#D99B42]/50 text-[#D99B42]'
                : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" />
            {workspace?.isRestDay ? 'Rest Day Active' : 'Mark Rest Day'}
          </button>

          <button
            type="button"
            onClick={handleRebalance}
            disabled={rebalancing}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rebalancing ? 'animate-spin' : ''}`} />
            Rebalance Overdue Queue
            {overdueCount > 0 && (
              <span className="ml-1 px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/25 font-mono text-[11px] font-bold">
                {overdueCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Saturday Weekly Recollection Mode */}
      {isSaturday && (
        <div className="dp-card rounded-2xl p-6 space-y-5 border-[#52A683]/40">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-[#52A683]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[var(--dp-text)]">
                  Saturday Weekly Recollection
                </h2>
                {displayWeekKey && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full dp-card-alt text-[#52A683]">
                    {displayWeekKey}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--dp-text-secondary)]">
                Review what you completed Mon–Fri, revisit notes, and tackle difficult items.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="dp-card-alt rounded-xl p-4 space-y-2.5 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#52A683]">
                Mon–Fri Completed ({weekendData?.completedTasks?.length ?? 0})
              </p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(weekendData?.completedTasks || []).length === 0 ? (
                  <p className="text-xs text-[var(--dp-text-secondary)]">
                    No tasks completed Mon–Fri this week.
                  </p>
                ) : (
                  weekendData.completedTasks.map((t) => (
                    <div key={t.id} className="text-xs p-2 rounded-lg dp-card">
                      <p className="font-medium text-[var(--dp-text)]">{t.title}</p>
                      <p className="text-[11px] text-[var(--dp-text-secondary)]">
                        {t.roadmapTitle} • D{t.dayNumber}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="dp-card-alt rounded-xl p-4 space-y-2.5 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#52A683]">
                Notes Updated ({weekendData?.notes?.length ?? 0})
              </p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(weekendData?.notes || []).length === 0 ? (
                  <p className="text-xs text-[var(--dp-text-secondary)]">
                    No notes created or updated this week.
                  </p>
                ) : (
                  weekendData.notes.map((n) => (
                    <div key={n.id} className="text-xs p-2 rounded-lg dp-card">
                      <p className="font-medium text-[var(--dp-text)]">{n.title}</p>
                      <p className="text-[11px] font-mono text-[var(--dp-text-secondary)]">
                        {n.templateType}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="dp-card-alt rounded-xl p-4 space-y-2.5 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D46A5E]">
                Difficult Items ({(weekendData?.difficultTasks?.length ?? 0) + (weekendData?.difficultRevisions?.length ?? 0)})
              </p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(weekendData?.difficultTasks || []).map((item) => (
                  <div key={item.id} className="text-xs p-2 rounded-lg dp-card border-[#D46A5E]/30">
                    <p className="font-medium text-[#D46A5E]">{item.topic}</p>
                    {item.weakAreas && (
                      <p className="text-[11px] text-[var(--dp-text-secondary)]">
                        {item.weakAreas}
                      </p>
                    )}
                  </div>
                ))}
                {(weekendData?.difficultRevisions || []).map((rev) => (
                  <div key={rev.id} className="text-xs p-2 rounded-lg dp-card border-[#D99B42]/30">
                    <p className="font-medium text-[#D99B42]">{rev.topicTitle}</p>
                    <p className="text-[11px] font-mono text-[var(--dp-text-secondary)]">
                      Last rated: {rev.lastRating}
                    </p>
                  </div>
                ))}
                {(weekendData?.difficultTasks?.length ?? 0) === 0 &&
                  (weekendData?.difficultRevisions?.length ?? 0) === 0 && (
                    <p className="text-xs text-[var(--dp-text-secondary)]">
                      No difficult items flagged this week.
                    </p>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sunday Self-Assessment Mode */}
      {isSunday && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSubmitAssessment}
            className="dp-card rounded-2xl p-6 space-y-4 border-[#3B8266]/40"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarCheck2 className="w-5 h-5 text-[#52A683] shrink-0" />
                <h2 className="text-base font-bold text-[var(--dp-text)]">
                  Sunday Topic Self-Assessment
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {displayWeekKey && (
                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full dp-card-alt text-[#52A683] border border-[#3B8266]/30 whitespace-nowrap">
                    {displayWeekKey}
                  </span>
                )}
                {(weekendData?.assessments?.length ?? 0) > 0 && (
                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#3B8266]/15 border border-[#3B8266]/30 text-[#52A683] whitespace-nowrap">
                    {weekendData.assessments.length} logged
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Topic studied this week..."
                className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
              />
              <select
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
              >
                <option value="understood">Understood</option>
                <option value="needs_revision">Needs Revision</option>
                <option value="difficult">Difficult</option>
              </select>
            </div>

            <textarea
              rows={2}
              value={mistakes}
              onChange={(e) => setMistakes(e.target.value)}
              placeholder="Mistakes or misconceptions noticed..."
              className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            />
            <textarea
              rows={2}
              value={weakAreas}
              onChange={(e) => setWeakAreas(e.target.value)}
              placeholder="Weak areas needing extra practice..."
              className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            />
            <input
              type="text"
              value={nextWeekGoal}
              onChange={(e) => setNextWeekGoal(e.target.value)}
              placeholder="Next week concrete goal..."
              className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            />

            <button
              type="submit"
              disabled={submittingAssessment}
              className="px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold cursor-pointer"
            >
              {submittingAssessment ? 'Saving...' : 'Log Weekly Assessment'}
            </button>
          </form>

          <div className="dp-card rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-bold text-[var(--dp-text)]">
              This Week&apos;s Topic Ratings
            </h3>
            {(weekendData?.assessments || []).length === 0 ? (
              <p className="text-xs text-[var(--dp-text-secondary)]">
                No assessments logged {displayWeekKey ? `for ${displayWeekKey} ` : ''}yet.
              </p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {weekendData.assessments.map((a) => (
                  <div key={a.id} className="dp-card-alt rounded-xl p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--dp-text)]">
                        {a.topic}
                      </span>
                      <span
                        className={`text-[11px] font-mono px-2 py-0.5 rounded-full ${
                          a.rating === 'understood'
                            ? 'bg-[#3B8266]/20 text-[#52A683]'
                            : a.rating === 'needs_revision'
                              ? 'bg-[#D99B42]/20 text-[#D99B42]'
                              : 'bg-[#D46A5E]/20 text-[#D46A5E]'
                        }`}
                      >
                        {a.rating.replace('_', ' ')}
                      </span>
                    </div>
                    {a.mistakes && (
                      <p className="text-xs text-[var(--dp-text-secondary)]">
                        <strong className="text-[var(--dp-text)]">Mistakes:</strong> {a.mistakes}
                      </p>
                    )}
                    {a.nextWeekGoal && (
                      <p className="text-xs text-[#52A683]">
                        Next goal: {a.nextWeekGoal}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Queue + Personal Tasks (Always accessible) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="dp-card rounded-2xl p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Scheduled Roadmap Tasks ({roadmapTasks.length})
            </h2>
            {overdueCount > 0 && (
              <button
                type="button"
                onClick={() => setShowOverdueTasks((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D46A5E]/15 border border-[#D46A5E]/35 text-xs font-mono font-semibold text-[#D46A5E] hover:bg-[#D46A5E]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="View carried/overdue tasks"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                {overdueCount} overdue
              </button>
            )}
          </div>

          {roadmapTasks.length === 0 ? (
            <div className="space-y-4">
              {activeProgressionTasks.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-[var(--dp-text-secondary)]">
                    No tasks dated specifically for {selectedDate}. Showing Today&apos;s Active Progression Queue:
                  </p>
                  {activeProgressionTasks.map((task) => (
                    <TaskCheckupRow
                      key={task.id}
                      task={task}
                      subtitleMeta={`${task.roadmap?.title} • Day ${task.roadmapDay?.dayNumber}`}
                      isFocusing={(isRunning || isPaused) && linkedTask?.id === task.id}
                      onFocus={(clickedTask) =>
                        startTaskFocus(
                          {
                            id: clickedTask.id,
                            title: clickedTask.title,
                            roadmapId: clickedTask.roadmapId || clickedTask.roadmap?.id || null,
                            roadmapTitle: clickedTask.roadmap?.title || null,
                            taskSource: 'roadmap',
                          },
                          25
                        )
                      }
                      onToggle={handleToggleRoadmapTask}
                      onPostpone={handlePostponeRoadmapTask}
                    />
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-[var(--dp-text-secondary)]">
                  No roadmap tasks scheduled specifically for {selectedDate}.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {roadmapTasks.map((task) => (
                <TaskCheckupRow
                  key={task.id}
                  task={task}
                  subtitleMeta={`${task.roadmap?.title} • Day ${task.roadmapDay?.dayNumber}`}
                  isFocusing={(isRunning || isPaused) && linkedTask?.id === task.id}
                  onFocus={(clickedTask) =>
                    startTaskFocus(
                      {
                        id: clickedTask.id,
                        title: clickedTask.title,
                        roadmapId: clickedTask.roadmapId || clickedTask.roadmap?.id || null,
                        roadmapTitle: clickedTask.roadmap?.title || null,
                        taskSource: 'roadmap',
                      },
                      25
                    )
                  }
                  onToggle={handleToggleRoadmapTask}
                  onPostpone={handlePostponeRoadmapTask}
                />
              ))}
            </div>
          )}

          {overdueCount > 0 && showOverdueTasks && overdueTasks.length > 0 && (
            <div className="pt-3 border-t border-[var(--dp-border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#D46A5E]">
                  Overdue Queue Preview ({overdueTasks.length} of {overdueCount})
                </p>
                <button
                  type="button"
                  onClick={handleRebalance}
                  disabled={rebalancing}
                  className="text-xs font-semibold text-[#52A683] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Rebalance all →
                </button>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {overdueTasks.map((task) => (
                  <TaskCheckupRow
                    key={task.id}
                    task={task}
                    subtitleMeta={`${task.roadmap?.title} • Day ${task.roadmapDay?.dayNumber} • ${task.scheduledDate}`}
                    onToggle={handleToggleRoadmapTask}
                    onPostpone={handlePostponeRoadmapTask}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="dp-card rounded-2xl p-5 space-y-4 min-w-0">
          <h2 className="text-base font-bold text-[var(--dp-text)]">
            Personal Tasks ({personalTasks.length})
          </h2>

          <form onSubmit={handleAddPersonalTask} className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add personal task for this date..."
              className="flex-1 px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
            />
            <select
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value)}
              className="px-2.5 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          {personalTasks.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--dp-text-secondary)]">
              No personal tasks for {selectedDate}.
            </div>
          ) : (
            <div className="space-y-2">
              {personalTasks.map((pt) => (
                <div
                  key={pt.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl dp-card-alt"
                >
                  <button
                    type="button"
                    onClick={() => handleTogglePersonalTask(pt)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {pt.isCompleted ? (
                      <CheckCircle2 className="w-4 h-4 text-[#52A683] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[var(--dp-text-secondary)] shrink-0" />
                    )}
                    <span
                      className={`text-sm truncate ${
                        pt.isCompleted
                          ? 'line-through text-[var(--dp-text-secondary)]'
                          : 'text-[var(--dp-text)]'
                      }`}
                    >
                      {pt.title}
                    </span>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {!pt.isCompleted && (
                      <button
                        type="button"
                        onClick={() =>
                          startTaskFocus(
                            {
                              id: pt.id,
                              title: pt.title,
                              roadmapId: null,
                              roadmapTitle: 'Personal Task',
                              taskSource: 'personal',
                            },
                            25
                          )
                        }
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
                    <button
                      type="button"
                      onClick={() => handleDeletePersonalTask(pt.id)}
                      className="p-1 text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                      aria-label="Delete personal task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Daily English–Telugu Vocabulary Widget */}
      <DailyVocabWidget />
    </div>
  );
}
