import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  FolderPlus,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import {
  AnimatedCheckbox,
  AnimatedProgressBar,
  TactileCard,
} from '../components/MotionPrimitives.jsx';
import TaskCheckupRow from '../components/TaskCheckupRow.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import useSWRQuery from '../lib/useSWRQuery.js';

export default function RoadmapDetailPage() {
  const { id } = useParams();
  const [expandedModules, setExpandedModules] = useState({});
  const [expandedCompletedDays, setExpandedCompletedDays] = useState({});
  const [openAddTaskDays, setOpenAddTaskDays] = useState({});
  const initializedRoadmapIdRef = useRef(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  // Quick-Add Module state
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [addingModule, setAddingModule] = useState(false);

  // Quick-Add Day state (per module)
  const [dayTitleByModule, setDayTitleByModule] = useState({});
  const [dayMinutesByModule, setDayMinutesByModule] = useState({});
  const dayInputRefs = useRef({});

  // Quick-Add Task state (per day)
  const [taskTitleByDay, setTaskTitleByDay] = useState({});
  const [taskDescByDay, setTaskDescByDay] = useState({});
  const [taskTypeByDay, setTaskTypeByDay] = useState({});
  const [taskMinutesByDay, setTaskMinutesByDay] = useState({});
  const taskInputRefs = useRef({});

  const { data: roadmap, isLoading, mutate, refetch } = useSWRQuery(
    `/roadmaps/${id}`,
    async () => (await api.get(`/roadmaps/${id}`)).data.data
  );

  // Reset inline title editor when navigating between roadmaps
  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft('');
  }, [id]);

  // Collapse large roadmaps cleanly: auto-expand only the active/first module once per roadmap load
  useEffect(() => {
    if (!roadmap?.id || !Array.isArray(roadmap.modules) || roadmap.modules.length === 0) return;
    if (initializedRoadmapIdRef.current === roadmap.id) return;
    initializedRoadmapIdRef.current = roadmap.id;

    const firstIncompleteMod =
      roadmap.modules.find((mod) => (mod.days || []).some((d) => !d.isCompleted)) ||
      roadmap.modules[0];

    setExpandedModules(firstIncompleteMod ? { [firstIncompleteMod.id]: true } : {});
    setExpandedCompletedDays({});
    setOpenAddTaskDays({});
  }, [roadmap]);

  const handleStartEditTitle = () => {
    setTitleDraft(roadmap?.title || '');
    setEditingTitle(true);
  };

  const handleCancelEditTitle = () => {
    if (savingTitle) return;
    setEditingTitle(false);
    setTitleDraft(roadmap?.title || '');
  };

  const handleSaveTitle = async (e) => {
    e?.preventDefault();
    if (!roadmap?.id || savingTitle) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      toastBus.emit('Roadmap title cannot be empty.', 'error');
      return;
    }
    if (trimmed === roadmap.title) {
      setEditingTitle(false);
      return;
    }

    const previousTitle = roadmap.title;
    setSavingTitle(true);
    mutate((prev) => (prev ? { ...prev, title: trimmed } : prev), false);

    try {
      const res = await api.patch(`/roadmaps/${id}`, { title: trimmed });
      const updatedTitle = res.data?.data?.title || trimmed;
      mutate((prev) => (prev ? { ...prev, title: updatedTitle } : prev), false);
      setEditingTitle(false);
      toastBus.emit('Roadmap renamed.', 'success');
      refetch();
    } catch (err) {
      mutate((prev) => (prev ? { ...prev, title: previousTitle } : prev), false);
      toastBus.emit(extractErrorMessage(err), 'error');
    } finally {
      setSavingTitle(false);
    }
  };

  const toggleModuleExpand = (moduleId) => {
    setExpandedModules((prev) => ({
      ...prev,
      [moduleId]: !prev[moduleId],
    }));
  };

  const handleExpandAllModules = () => {
    const next = {};
    (roadmap?.modules || []).forEach((m) => {
      next[m.id] = true;
    });
    setExpandedModules(next);
  };

  const handleCollapseAllModules = () => {
    setExpandedModules({});
  };

  const handleToggleDayAddForm = (dayId) => {
    setOpenAddTaskDays((prev) => {
      const nextOpen = !prev[dayId];
      if (nextOpen) {
        requestAnimationFrame(() => taskInputRefs.current[dayId]?.focus());
      }
      return { ...prev, [dayId]: nextOpen };
    });
  };

  const handleToggleTask = async (dayId, task) => {
    const nextCompleted = !task.isCompleted;
    const prev = roadmap;

    mutate((curr) => {
      if (!curr) return curr;
      let totalDays = 0;
      let completedDays = 0;
      const nextModules = curr.modules.map((mod) => ({
        ...mod,
        days: mod.days.map((d) => {
          totalDays += 1;
          if (d.id !== dayId) {
            if (d.isCompleted) completedDays += 1;
            return d;
          }
          const nextTasks = d.tasks.map((t) =>
            t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
          );
          const allDone = nextTasks.length > 0 && nextTasks.every((t) => t.isCompleted);
          if (allDone) completedDays += 1;
          return { ...d, isCompleted: allDone, tasks: nextTasks };
        }),
      }));

      return {
        ...curr,
        modules: nextModules,
        totalDays,
        completedDays,
        progressPercent:
          totalDays > 0 ? Number(((completedDays / totalDays) * 100).toFixed(1)) : 0,
      };
    });

    try {
      await api.patch(`/roadmaps/tasks/${task.id}/toggle`, {
        isCompleted: nextCompleted,
      });
      refetch();
    } catch (err) {
      mutate(prev);
      toastBus.emit({
        type: 'error',
        title: 'Task Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleToggleDay = async (day) => {
    const nextCompleted = !day.isCompleted;
    const prev = roadmap;

    mutate((curr) => {
      if (!curr) return curr;
      let totalDays = 0;
      let completedDays = 0;
      const nextModules = curr.modules.map((mod) => ({
        ...mod,
        days: mod.days.map((d) => {
          totalDays += 1;
          const updated =
            d.id === day.id
              ? {
                  ...d,
                  isCompleted: nextCompleted,
                  tasks: d.tasks.map((t) => ({ ...t, isCompleted: nextCompleted })),
                }
              : d;
          if (updated.isCompleted) completedDays += 1;
          return updated;
        }),
      }));

      return {
        ...curr,
        modules: nextModules,
        totalDays,
        completedDays,
        progressPercent:
          totalDays > 0 ? Number(((completedDays / totalDays) * 100).toFixed(1)) : 0,
      };
    });

    try {
      await api.patch(`/roadmaps/days/${day.id}/toggle`, {
        isCompleted: nextCompleted,
      });
      refetch();
    } catch (err) {
      mutate(prev);
      toastBus.emit({
        type: 'error',
        title: 'Day Toggle Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleQuickAddModule = async (e) => {
    e.preventDefault();
    const trimmed = newModuleTitle.trim();
    if (!trimmed) return;
    setAddingModule(true);
    try {
      await api.post(`/roadmaps/${id}/modules`, { title: trimmed });
      setNewModuleTitle('');
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Module Added',
        message: `"${trimmed}" added to roadmap.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Add Module',
        message: extractErrorMessage(err),
      });
    } finally {
      setAddingModule(false);
    }
  };

  const handleQuickAddDay = async (e, moduleId) => {
    e.preventDefault();
    const title = (dayTitleByModule[moduleId] || '').trim();
    if (!title) return;
    const est = Number(dayMinutesByModule[moduleId]) || roadmap?.dailyTargetMinutes || 45;

    try {
      await api.post(`/roadmaps/${id}/days`, {
        moduleId,
        title,
        estimatedMinutes: est,
      });
      setDayTitleByModule((prev) => ({ ...prev, [moduleId]: '' }));
      refetch();
      setTimeout(() => dayInputRefs.current[moduleId]?.focus(), 10);
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Add Day',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleQuickAddTask = async (e, dayId) => {
    e.preventDefault();
    const title = (taskTitleByDay[dayId] || '').trim();
    if (!title) return;
    const description = (taskDescByDay[dayId] || '').trim() || null;
    const taskType = taskTypeByDay[dayId] || 'code';
    const estimatedMinutes = Number(taskMinutesByDay[dayId]) || 25;

    try {
      await api.post(`/roadmaps/days/${dayId}/tasks`, {
        title,
        description,
        taskType,
        estimatedMinutes,
      });
      setTaskTitleByDay((prev) => ({ ...prev, [dayId]: '' }));
      setTaskDescByDay((prev) => ({ ...prev, [dayId]: '' }));
      refetch();
      // Keep focus in the input so multiple tasks can be entered rapidly with Enter
      setTimeout(() => taskInputRefs.current[dayId]?.focus(), 10);
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Add Task',
        message: extractErrorMessage(err),
      });
    }
  };

  if (isLoading && !roadmap) {
    return <div className="h-96 rounded-2xl dp-card animate-pulse" />;
  }

  if (!roadmap) {
    return (
      <TactileCard hoverLift={false} className="p-10 text-center">
        <p className="text-sm font-semibold text-[var(--dp-text)]">
          Roadmap not found
        </p>
        <Link
          to="/roadmaps"
          className="inline-flex items-center gap-1.5 mt-4 text-xs text-[#52A683] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Roadmaps
        </Link>
      </TactileCard>
    );
  }

  const nextAutoDayNumber =
    (roadmap.modules || []).reduce(
      (max, m) => Math.max(max, ...m.days.map((d) => d.dayNumber)),
      0
    ) + 1;

  return (
    <div className="space-y-6">
      <TactileCard hoverLift={false} className="p-6 space-y-4">
        <Link
          to="/roadmaps"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[#52A683]"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> All Roadmaps
        </Link>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs px-2.5 py-0.5 rounded-full dp-card-alt text-[#52A683]">
                {roadmap.category?.name}
              </span>
              <span className="text-xs font-mono text-[var(--dp-text-secondary)]">
                {roadmap.durationDays} days • {roadmap.dailyTargetMinutes}m/day
              </span>
            </div>
            {editingTitle ? (
              <form
                onSubmit={handleSaveTitle}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-0.5"
              >
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      handleCancelEditTitle();
                    }
                  }}
                  maxLength={200}
                  autoFocus
                  disabled={savingTitle}
                  aria-label="Roadmap title"
                  placeholder="Enter roadmap title..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl dp-card-alt border border-[#3B8266]/60 text-xl font-bold text-[var(--dp-text)] placeholder:text-[var(--dp-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[#52A683]/40"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="submit"
                    disabled={savingTitle || !titleDraft.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingTitle ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditTitle}
                    disabled={savingTitle}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center gap-2 group">
                <h1 className="text-2xl font-bold text-[var(--dp-text)] break-words">
                  {roadmap.title}
                </h1>
                <button
                  type="button"
                  onClick={handleStartEditTitle}
                  aria-label="Rename roadmap"
                  title="Rename roadmap"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683] hover:border-[#3B8266]/50 transition-colors cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span className="text-[11px] font-medium hidden sm:inline">Rename</span>
                </button>
              </div>
            )}
            {roadmap.description && (
              <p className="text-sm text-[var(--dp-text-secondary)]">
                {roadmap.description}
              </p>
            )}
          </div>

          <div className="dp-card-alt rounded-2xl px-5 py-3 text-right shrink-0 space-y-1.5 min-w-[160px]">
            <p className="text-2xl font-bold font-mono text-[#52A683]">
              {roadmap.progressPercent}%
            </p>
            <AnimatedProgressBar percent={roadmap.progressPercent || 0} />
            <p className="text-xs text-[var(--dp-text-secondary)]">
              {roadmap.completedDays} / {roadmap.totalDays} days done
            </p>
          </div>
        </div>
      </TactileCard>

      {/* Inline Quick-Add Module Bar */}
      <form
        onSubmit={handleQuickAddModule}
        className="dp-card rounded-2xl p-3.5 flex flex-wrap sm:flex-nowrap items-center gap-2.5"
      >
        <FolderPlus className="w-4 h-4 text-[#52A683] ml-1.5 shrink-0" />
        <input
          type="text"
          value={newModuleTitle}
          onChange={(e) => setNewModuleTitle(e.target.value)}
          placeholder="Quick-Add Module (e.g. Module 2: Spring Security & JWT) — press Enter..."
          className="flex-1 min-w-[200px] bg-transparent text-sm text-[var(--dp-text)] placeholder:text-[var(--dp-text-secondary)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={addingModule || !newModuleTitle.trim()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add Module
        </button>
      </form>

      {/* Collapsible Modules Header + Controls */}
      {(roadmap.modules || []).length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <p className="text-xs text-[var(--dp-text-secondary)]">
            Showing {Object.values(expandedModules).filter(Boolean).length} of{' '}
            {roadmap.modules.length} modules expanded (active module opens automatically)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExpandAllModules}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl dp-card text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[#52A683] cursor-pointer"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" /> Expand All
            </button>
            <button
              type="button"
              onClick={handleCollapseAllModules}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl dp-card text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" /> Collapse All
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Modules */}
      <div className="space-y-4">
        {(roadmap.modules || []).map((mod) => {
          const isExpanded = Boolean(expandedModules[mod.id]);
          const isCollapsed = !isExpanded;
          const modCompleted = mod.days.filter((d) => d.isCompleted).length;

          return (
            <TactileCard
              key={mod.id}
              hoverLift={false}
              className="overflow-hidden"
            >
              <div className="px-5 py-4 flex items-center justify-between gap-3 bg-[var(--dp-card-alt)]/40 border-b border-[var(--dp-border)]">
                <button
                  type="button"
                  onClick={() => toggleModuleExpand(mod.id)}
                  className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                  aria-expanded={isExpanded}
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-[#52A683] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#52A683] shrink-0" />
                  )}
                  <span className="text-sm font-bold text-[var(--dp-text)] truncate">
                    {mod.title}
                  </span>
                </button>

                <span className="text-xs font-mono text-[var(--dp-text-secondary)] shrink-0">
                  {modCompleted}/{mod.days.length} days
                </span>
              </div>

              {isExpanded && (
                <div>
                  <div className="divide-y divide-[var(--dp-border)]">
                    {mod.days.map((day) => {
                      const showTasks =
                        !day.isCompleted || Boolean(expandedCompletedDays[day.id]);
                      const isAddFormOpen = Boolean(openAddTaskDays[day.id]);

                      return (
                        <div key={day.id} className="p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                              onClick={() => handleToggleDay(day)}
                              className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
                            >
                              <AnimatedCheckbox
                                checked={day.isCompleted}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleDay(day);
                                }}
                              />
                              <span className="text-xs font-mono px-2 py-0.5 rounded dp-card-alt text-[#52A683] shrink-0">
                                Day {day.dayNumber}
                              </span>
                              <span
                                className={`text-sm font-semibold break-words ${
                                  day.isCompleted
                                    ? 'line-through text-[var(--dp-text-secondary)]'
                                    : 'text-[var(--dp-text)]'
                                }`}
                              >
                                {day.title}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md dp-card-alt text-[var(--dp-text-secondary)]">
                                {day.tasks.filter((t) => t.isCompleted).length}/
                                {day.tasks.length} checkups
                              </span>
                              {day.isCompleted && day.tasks.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedCompletedDays((prev) => ({
                                      ...prev,
                                      [day.id]: !prev[day.id],
                                    }))
                                  }
                                  className="px-2.5 py-1 rounded-lg dp-card-alt text-xs text-[#52A683] hover:underline cursor-pointer"
                                >
                                  {showTasks ? 'Hide checkups' : 'Show checkups'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleDayAddForm(day.id)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                                  isAddFormOpen
                                    ? 'bg-[#3B8266]/20 text-[#52A683] border border-[#3B8266]/40'
                                    : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683]'
                                }`}
                              >
                                <Plus className="w-3.5 h-3.5" /> Add checkup
                              </button>
                              <Link
                                to={`/notes?roadmapId=${roadmap.id}&dayId=${day.id}&new=1&title=${encodeURIComponent(day.title)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg dp-card-alt text-xs text-[var(--dp-text-secondary)] hover:text-[#52A683]"
                              >
                                <FileText className="w-3.5 h-3.5" /> Notes
                              </Link>
                            </div>
                          </div>

                          {(showTasks || isAddFormOpen) && (
                            <div className="pl-7 space-y-2">
                              {showTasks && (
                                <AnimatePresence initial={false}>
                                  {day.tasks.map((task) => (
                                    <TaskCheckupRow
                                      key={task.id}
                                      task={task}
                                      showScheduledDate
                                      onToggle={(clickedTask) =>
                                        handleToggleTask(day.id, clickedTask)
                                      }
                                    />
                                  ))}
                                </AnimatePresence>
                              )}

                              {isAddFormOpen && (
                                <form
                                  onSubmit={(e) => handleQuickAddTask(e, day.id)}
                                  className="dp-card rounded-xl p-2.5 space-y-2"
                                >
                                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                    <input
                                      ref={(el) => {
                                        taskInputRefs.current[day.id] = el;
                                      }}
                                      type="text"
                                      value={taskTitleByDay[day.id] || ''}
                                      onChange={(e) =>
                                        setTaskTitleByDay((prev) => ({
                                          ...prev,
                                          [day.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="+ Quick-add checkup title (press Enter to add next)..."
                                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg dp-card-alt text-xs text-[var(--dp-text)] placeholder:text-[var(--dp-text-secondary)] focus:outline-none focus:border-[#3B8266]"
                                    />
                                    <select
                                      value={taskTypeByDay[day.id] || 'code'}
                                      onChange={(e) =>
                                        setTaskTypeByDay((prev) => ({
                                          ...prev,
                                          [day.id]: e.target.value,
                                        }))
                                      }
                                      className="px-2.5 py-1.5 rounded-lg dp-card-alt text-xs text-[var(--dp-text)]"
                                    >
                                      <option value="code">code</option>
                                      <option value="practice">practice</option>
                                      <option value="learn">learn</option>
                                      <option value="study">study</option>
                                      <option value="project">project</option>
                                      <option value="vocab">vocab</option>
                                    </select>
                                    <input
                                      type="number"
                                      min={5}
                                      max={240}
                                      value={taskMinutesByDay[day.id] ?? 25}
                                      onChange={(e) =>
                                        setTaskMinutesByDay((prev) => ({
                                          ...prev,
                                          [day.id]: e.target.value,
                                        }))
                                      }
                                      className="w-16 px-2 py-1.5 rounded-lg dp-card-alt text-xs font-mono text-[var(--dp-text)]"
                                      title="Estimated minutes"
                                    />
                                    <button
                                      type="submit"
                                      disabled={!(taskTitleByDay[day.id] || '').trim()}
                                      className="px-3 py-1.5 rounded-lg bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                                    >
                                      Add
                                    </button>
                                  </div>
                                  <input
                                    type="text"
                                    value={taskDescByDay[day.id] || ''}
                                    onChange={(e) =>
                                      setTaskDescByDay((prev) => ({
                                        ...prev,
                                        [day.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Optional checkup context / acceptance criteria..."
                                    className="w-full px-3 py-1.5 rounded-lg dp-card-alt text-xs text-[var(--dp-text-secondary)] placeholder:text-[var(--dp-text-secondary)]/70 focus:outline-none focus:border-[#3B8266]"
                                  />
                                </form>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Inline Quick-Add Day Bar inside each module */}
                  <form
                    onSubmit={(e) => handleQuickAddDay(e, mod.id)}
                    className="p-3.5 bg-[var(--dp-card-alt)]/25 border-t border-[var(--dp-border)] flex flex-wrap sm:flex-nowrap items-center gap-2"
                  >
                    <span className="text-[11px] font-mono px-2 py-1 rounded dp-card text-[#52A683] shrink-0">
                      Day {nextAutoDayNumber}
                    </span>
                    <input
                      ref={(el) => {
                        dayInputRefs.current[mod.id] = el;
                      }}
                      type="text"
                      value={dayTitleByModule[mod.id] || ''}
                      onChange={(e) =>
                        setDayTitleByModule((prev) => ({
                          ...prev,
                          [mod.id]: e.target.value,
                        }))
                      }
                      placeholder="+ Quick-add Day title (auto-increments day number)..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl dp-card text-xs text-[var(--dp-text)] placeholder:text-[var(--dp-text-secondary)] focus:outline-none focus:border-[#3B8266]"
                    />
                    <input
                      type="number"
                      min={5}
                      max={480}
                      value={
                        dayMinutesByModule[mod.id] ??
                        roadmap.dailyTargetMinutes ??
                        45
                      }
                      onChange={(e) =>
                        setDayMinutesByModule((prev) => ({
                          ...prev,
                          [mod.id]: e.target.value,
                        }))
                      }
                      className="w-20 px-2.5 py-1.5 rounded-xl dp-card text-xs font-mono text-[var(--dp-text)]"
                      title="Estimated minutes"
                    />
                    <button
                      type="submit"
                      disabled={!(dayTitleByModule[mod.id] || '').trim()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Day
                    </button>
                  </form>
                </div>
              )}
            </TactileCard>
          );
        })}
      </div>
    </div>
  );
}
