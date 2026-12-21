import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  FolderKanban,
  Github,
  Globe,
  Layers,
  Link2,
  Pencil,
  Play,
  Plus,
  Save,
  Timer,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import {
  AnimatedCheckbox,
  AnimatedProgressBar,
  EASE_OUT_EXPO,
  TactileCard,
} from '../components/MotionPrimitives.jsx';
import { useQuickLog } from '../context/QuickLogContext.jsx';
import { useTimer } from '../context/TimerContext.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const TABS = [
  { id: 'tasks', label: 'Roadmap & Tasks' },
  { id: 'architecture', label: 'Architecture & Linked Notes' },
  { id: 'resources', label: 'Resources & Links' },
];

function computeWeightedRatio(milestones = [], tasks = []) {
  const mTotal = milestones.length;
  const tTotal = tasks.length;
  if (mTotal === 0 && tTotal === 0) return 0;
  const mDone = milestones.filter((m) => m.isCompleted).length;
  const tDone = tasks.filter((t) => t.isCompleted).length;
  const mRatio = mTotal > 0 ? mDone / mTotal : null;
  const tRatio = tTotal > 0 ? tDone / tTotal : null;
  if (mRatio !== null && tRatio !== null) {
    return Math.round((mRatio * 0.5 + tRatio * 0.5) * 100);
  }
  return Math.round((mRatio ?? tRatio ?? 0) * 100);
}

const RESOURCE_TYPES = [
  { value: 'link', label: 'General Link' },
  { value: 'figma', label: 'Figma Wireframe' },
  { value: 'postman', label: 'Postman Collection' },
  { value: 'swagger', label: 'Swagger / OpenAPI' },
  { value: 'erd', label: 'ERD Diagram' },
  { value: 'dashboard', label: 'Deployment Dashboard' },
  { value: 'docs', label: 'Documentation' },
  { value: 'repo', label: 'Repository' },
];

export default function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { startTaskFocus, linkedTask, isRunning, isPaused } = useTimer();
  const { openQuickLog } = useQuickLog();

  const [activeTab, setActiveTab] = useState('tasks');
  const [collapsedMilestones, setCollapsedMilestones] = useState({});

  // Editable Hero Fields
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [editingUrls, setEditingUrls] = useState(false);
  const [githubDraft, setGithubDraft] = useState('');
  const [liveDraft, setLiveDraft] = useState('');
  const [targetDateDraft, setTargetDateDraft] = useState('');
  const [newTagInput, setNewTagInput] = useState('');

  // Architecture Summary Draft
  const [archDraft, setArchDraft] = useState('');
  const [savingArch, setSavingArch] = useState(false);

  // Tasks & Milestones Inline Creators
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [milestoneTaskInputs, setMilestoneTaskInputs] = useState({});
  const [ungroupedTaskInput, setUngroupedTaskInput] = useState('');

  // Note Linking
  const [selectedLinkNoteId, setSelectedLinkNoteId] = useState('');

  // Resources Form
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resType, setResType] = useState('figma');

  const { data: project, isLoading, mutate, refetch } = useSWRQuery(
    `/projects/${id}`,
    async () => (await api.get(`/projects/${id}`)).data.data
  );

  const { data: allNotes = [] } = useSWRQuery(
    '/notes?isArchived=false',
    async () => (await api.get('/notes?isArchived=false')).data.data
  );

  useEffect(() => {
    if (!project) return;
    setTitleDraft(project.title || '');
    setDescDraft(project.description || '');
    setGithubDraft(project.githubUrl || '');
    setLiveDraft(project.liveUrl || '');
    setTargetDateDraft(project.targetDate || '');
    setArchDraft(project.architectureSummary || '');
  }, [project]);

  const patchProject = async (payload, toastTitle = 'Project Updated') => {
    try {
      const res = await api.patch(`/projects/${id}`, payload);
      mutate(res.data?.data);
      toastBus.emit({
        type: 'success',
        title: toastTitle,
        message: 'Changes saved.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleSaveHeroText = async () => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(project.title);
      return;
    }
    if (
      trimmed !== project.title ||
      (descDraft.trim() || null) !== (project.description || null)
    ) {
      await patchProject({
        title: trimmed,
        description: descDraft.trim() || null,
      });
    }
  };

  const handleSaveUrls = async (e) => {
    e.preventDefault();
    await patchProject({
      githubUrl: githubDraft.trim() || null,
      liveUrl: liveDraft.trim() || null,
      targetDate: targetDateDraft || null,
    });
    setEditingUrls(false);
  };

  const handleAddTechTag = async (e) => {
    e.preventDefault();
    const tag = newTagInput.trim();
    if (!tag) return;
    const current = project.techStack || [];
    if (current.includes(tag)) {
      setNewTagInput('');
      return;
    }
    setNewTagInput('');
    await patchProject({ techStack: [...current, tag] }, 'Tech Stack Updated');
  };

  const handleRemoveTechTag = async (tag) => {
    const next = (project.techStack || []).filter((t) => t !== tag);
    await patchProject({ techStack: next }, 'Tech Stack Updated');
  };

  const handleAddMilestone = async (e) => {
    e.preventDefault();
    const val = newMilestoneTitle.trim();
    if (!val) return;
    try {
      await api.post(`/projects/${id}/milestones`, { title: val });
      setNewMilestoneTitle('');
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Add Milestone Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleToggleMilestone = async (milestone) => {
    const nextCompleted = !milestone.isCompleted;
    const prev = project;
    mutate((curr) => {
      if (!curr) return curr;
      const nextMilestones = (curr.milestones || []).map((m) =>
        m.id === milestone.id ? { ...m, isCompleted: nextCompleted } : m
      );
      return {
        ...curr,
        milestones: nextMilestones,
        milestonesCompleted: nextMilestones.filter((m) => m.isCompleted).length,
        weightedProgress: computeWeightedRatio(nextMilestones, curr.tasks || []),
      };
    });
    try {
      await api.patch(`/projects/milestones/${milestone.id}`, {
        isCompleted: nextCompleted,
      });
      refetch();
    } catch (err) {
      mutate(prev);
      toastBus.emit({
        type: 'error',
        title: 'Milestone Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleDeleteMilestone = async (milestoneId) => {
    try {
      await api.delete(`/projects/milestones/${milestoneId}`);
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleAddTask = async (e, milestoneId = null) => {
    e.preventDefault();
    const raw = milestoneId
      ? milestoneTaskInputs[milestoneId] || ''
      : ungroupedTaskInput;
    const val = raw.trim();
    if (!val) return;

    try {
      await api.post(`/projects/${id}/tasks`, {
        title: val,
        milestoneId,
      });
      if (milestoneId) {
        setMilestoneTaskInputs((prev) => ({ ...prev, [milestoneId]: '' }));
      } else {
        setUngroupedTaskInput('');
      }
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Add Task Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleToggleTask = async (task) => {
    const nextCompleted = !task.isCompleted;
    const prev = project;
    mutate((curr) => {
      if (!curr) return curr;
      const nextTasks = (curr.tasks || []).map((t) =>
        t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
      );
      return {
        ...curr,
        milestones: (curr.milestones || []).map((m) => ({
          ...m,
          tasks: (m.tasks || []).map((t) =>
            t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
          ),
        })),
        ungroupedTasks: (curr.ungroupedTasks || []).map((t) =>
          t.id === task.id ? { ...t, isCompleted: nextCompleted } : t
        ),
        tasks: nextTasks,
        tasksCompleted: nextTasks.filter((t) => t.isCompleted).length,
        weightedProgress: computeWeightedRatio(curr.milestones || [], nextTasks),
      };
    });

    try {
      await api.patch(`/projects/tasks/${task.id}`, {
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

  const handleDeleteTask = async (taskId) => {
    try {
      await api.delete(`/projects/tasks/${taskId}`);
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleAssignTaskMilestone = async (taskId, nextMilestoneId) => {
    try {
      await api.patch(`/projects/tasks/${taskId}`, {
        milestoneId: nextMilestoneId || null,
      });
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Move Task Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleSaveArchitecture = async () => {
    setSavingArch(true);
    await patchProject(
      { architectureSummary: archDraft.trim() || null },
      'Architecture Notes Saved'
    );
    setSavingArch(false);
  };

  const handleLinkExistingNote = async (e) => {
    e.preventDefault();
    if (!selectedLinkNoteId) return;
    try {
      await api.post(`/projects/${id}/notes/link`, {
        noteId: selectedLinkNoteId,
      });
      setSelectedLinkNoteId('');
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Note Linked',
        message: 'Note attached to this project workspace.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Link Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleUnlinkNote = async (noteId) => {
    try {
      await api.post(`/projects/${id}/notes/link`, {
        noteId,
        unlink: true,
      });
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Unlink Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleAddResource = async (e) => {
    e.preventDefault();
    if (!resTitle.trim() || !resUrl.trim()) return;
    try {
      await api.post(`/projects/${id}/resources`, {
        title: resTitle.trim(),
        url: resUrl.trim(),
        resourceType: resType,
      });
      setResTitle('');
      setResUrl('');
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Resource Added',
        message: 'Link saved to project resources.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Add Resource Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleDeleteResource = async (resourceId) => {
    try {
      await api.delete(`/projects/resources/${resourceId}`);
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Resource Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  if (isLoading && !project) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-40 rounded-2xl dp-card" />
        <div className="h-80 rounded-2xl dp-card" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="dp-card rounded-2xl p-10 text-center space-y-3">
        <p className="text-sm text-[var(--dp-text-secondary)]">
          Project not found.
        </p>
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52A683] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Project Studio
        </Link>
      </div>
    );
  }

  const linkedNoteIds = new Set((project.notes || []).map((n) => n.id));
  const linkableNotes = allNotes.filter((n) => !linkedNoteIds.has(n.id));
  const milestones = project.milestones || [];
  const ungroupedTasks = project.ungroupedTasks || [];

  const renderTaskRow = (task) => {
    const isFocusing = (isRunning || isPaused) && linkedTask?.id === task.id;
    return (
      <div
        key={task.id}
        onClick={() => handleToggleTask(task)}
        className={`flex items-center justify-between gap-3 p-3 rounded-xl dp-card border transition-all cursor-pointer ${
          isFocusing
            ? 'border-[#52A683]/70 bg-[#3B8266]/[0.08]'
            : 'border-[var(--dp-border)] hover:border-[#3B8266]/45'
        } ${task.isCompleted ? 'opacity-70' : ''}`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <AnimatedCheckbox
            size="sm"
            checked={task.isCompleted}
            onClick={(e) => {
              e.stopPropagation();
              handleToggleTask(task);
            }}
          />
          <span
            className={`text-sm truncate ${
              task.isCompleted
                ? 'line-through text-[var(--dp-text-secondary)]'
                : 'text-[var(--dp-text)]'
            }`}
          >
            {task.title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {milestones.length > 0 && (
            <select
              value={task.milestoneId || ''}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => handleAssignTaskMilestone(task.id, e.target.value)}
              title="Assign task to milestone"
              className="hidden md:block w-[168px] shrink-0 whitespace-nowrap overflow-hidden text-ellipsis px-2.5 py-1 rounded-lg dp-card-alt text-[11px] text-[var(--dp-text-secondary)] cursor-pointer"
            >
              <option value="">General</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          )}
          <span className="text-[11px] font-mono text-[var(--dp-text-secondary)] hidden sm:inline">
            {task.estimatedMinutes || 45}m
          </span>
          {!task.isCompleted && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                startTaskFocus(
                  {
                    id: task.id,
                    title: `${project.title}: ${task.title}`,
                    roadmapId: project.roadmapId || null,
                    roadmapTitle: project.title,
                    taskSource: 'project',
                  },
                  25
                );
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                isFocusing
                  ? 'bg-[#3B8266]/25 text-[#52A683] border border-[#52A683]/45'
                  : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683] hover:border-[#3B8266]/50'
              }`}
              title="Start 25m Focus Session for this build task"
            >
              {isFocusing ? (
                <Timer className="w-3 h-3 animate-pulse" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              {isFocusing ? 'Focusing' : 'Focus 25m'}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteTask(task.id);
            }}
            className="p-1 text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
            title="Delete task"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[#52A683]"
        >
          <ArrowLeft className="w-4 h-4" /> All Projects
        </Link>

        {project.roadmap && (
          <Link
            to={`/roadmaps/${project.roadmap.id}`}
            className="text-xs font-mono px-2.5 py-1 rounded-full dp-card-alt text-[#52A683] hover:underline"
          >
            Roadmap: {project.roadmap.title}
          </Link>
        )}
      </div>

      {/* Hero Header */}
      <TactileCard hoverLift={false} className="p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-2.5">
            {editingTitle ? (
              <div className="space-y-2 max-w-2xl">
                <input
                  type="text"
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveHeroText();
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl dp-card-alt text-lg font-bold text-[var(--dp-text)]"
                />
                <input
                  type="text"
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  placeholder="Project summary..."
                  className="w-full px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveHeroText}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3B8266] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTitle(false);
                      setTitleDraft(project.title);
                      setDescDraft(project.description || '');
                    }}
                    className="px-3 py-1.5 rounded-lg dp-card-alt text-xs text-[var(--dp-text-secondary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-[var(--dp-text)] truncate">
                    {project.title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683] cursor-pointer shrink-0"
                    title="Edit title & description"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
                {project.description && (
                  <p className="text-sm text-[var(--dp-text-secondary)] mt-1">
                    {project.description}
                  </p>
                )}
              </div>
            )}

            {/* Tech Stack Tag Editor */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {(project.techStack || []).map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg dp-card-alt text-[11px] font-mono text-[#52A683] border border-[#3B8266]/25"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTechTag(tag)}
                    className="text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                    aria-label={`Remove ${tag}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <form onSubmit={handleAddTechTag} className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder="+ Add tag"
                  className="w-24 focus:w-32 transition-all px-2.5 py-1 rounded-lg dp-card-alt text-[11px] font-mono text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                />
              </form>
            </div>
          </div>

          {/* Right Controls: Status, Links & Weighted Meter */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={project.status}
                onChange={(e) =>
                  patchProject({ status: e.target.value }, 'Status Updated')
                }
                className="px-3 py-1.5 rounded-xl dp-card-alt text-xs font-mono font-semibold text-[#52A683]"
              >
                <option value="planning">Planning</option>
                <option value="in_progress">In Progress</option>
                <option value="deployed">Deployed</option>
                <option value="completed">Completed</option>
              </select>

              {project.githubUrl && (
                <a
                  href={project.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text)] hover:border-[#3B8266]/50"
                >
                  <Github className="w-3.5 h-3.5" /> GitHub
                </a>
              )}
              {project.liveUrl && (
                <a
                  href={project.liveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3B8266]/18 border border-[#3B8266]/40 text-xs font-semibold text-[#52A683]"
                >
                  <Globe className="w-3.5 h-3.5" /> Live Demo
                </a>
              )}
              <button
                type="button"
                onClick={() => setEditingUrls((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl dp-card-alt text-[11px] text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              >
                {editingUrls ? 'Close' : 'Edit Links & Date'}
              </button>
            </div>

            <div className="text-left lg:text-right">
              <p className="text-2xl font-bold font-mono text-[#52A683]">
                {project.weightedProgress ?? 0}%
              </p>
              <p className="text-[11px] font-mono text-[var(--dp-text-secondary)]">
                {project.milestonesCompleted ?? 0}/{project.milestonesTotal ?? 0} Milestones •{' '}
                {project.tasksCompleted ?? 0}/{project.tasksTotal ?? 0} Tasks (50/50)
                {project.targetDate ? ` • Target ${project.targetDate}` : ''}
              </p>
            </div>
          </div>
        </div>

        {editingUrls && (
          <form
            onSubmit={handleSaveUrls}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--dp-border)]"
          >
            <input
              type="url"
              value={githubDraft}
              onChange={(e) => setGithubDraft(e.target.value)}
              placeholder="GitHub repository URL"
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            />
            <input
              type="url"
              value={liveDraft}
              onChange={(e) => setLiveDraft(e.target.value)}
              placeholder="Live deployment URL"
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            />
            <input
              type="date"
              value={targetDateDraft}
              onChange={(e) => setTargetDateDraft(e.target.value)}
              title="Target IST completion date"
              className="px-3 py-2 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#3B8266] text-white text-xs font-semibold cursor-pointer"
            >
              Save Links &amp; Target
            </button>
          </form>
        )}

        <AnimatedProgressBar percent={project.weightedProgress ?? 0} heightClass="h-2.5" />
      </TactileCard>

      {/* 3 Studio Tabs */}
      <div className="flex flex-wrap gap-2 dp-card p-1.5 rounded-2xl w-fit">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#3B8266] text-white'
                  : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
              }`}
            >
              {tab.label}
              {tab.id === 'architecture' && (project.notes?.length || 0) > 0 && (
                <span className="ml-1.5 font-mono text-[10px] opacity-80">
                  ({project.notes.length})
                </span>
              )}
              {tab.id === 'resources' && (project.resources?.length || 0) > 0 && (
                <span className="ml-1.5 font-mono text-[10px] opacity-80">
                  ({project.resources.length})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Roadmap & Tasks */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          {/* Add Milestone Creator */}
          <form onSubmit={handleAddMilestone} className="dp-card rounded-2xl p-4 flex gap-2.5">
            <input
              type="text"
              value={newMilestoneTitle}
              onChange={(e) => setNewMilestoneTitle(e.target.value)}
              placeholder="Add new milestone (e.g. 5. Observability & Load Testing) — press Enter..."
              className="flex-1 px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Milestone
            </button>
          </form>

          {milestones.length === 0 && ungroupedTasks.length === 0 && (
            <div className="dp-card rounded-2xl p-8 text-center space-y-2">
              <FolderKanban className="w-7 h-7 text-[#52A683] mx-auto opacity-80" />
              <p className="text-sm font-semibold text-[var(--dp-text)]">
                No milestones or tasks yet
              </p>
              <p className="text-xs text-[var(--dp-text-secondary)]">
                Create your first milestone above or add quick general tasks below.
              </p>
            </div>
          )}

          {/* Collapsible Milestone Cards */}
          {milestones.map((m) => {
            const isCollapsed = Boolean(collapsedMilestones[m.id]);
            const mTasks = m.tasks || [];
            const mTasksDone = mTasks.filter((t) => t.isCompleted).length;

            return (
              <div
                key={m.id}
                className="dp-card rounded-2xl overflow-hidden border border-[var(--dp-border)]"
              >
                <div className="p-4 flex items-center justify-between gap-3 bg-[var(--dp-card-alt)]/55">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <AnimatedCheckbox
                      checked={m.isCompleted}
                      onClick={() => handleToggleMilestone(m)}
                      ariaLabel={`Toggle milestone ${m.title}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedMilestones((prev) => ({
                          ...prev,
                          [m.id]: !prev[m.id],
                        }))
                      }
                      className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-[var(--dp-text-secondary)] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#52A683] shrink-0" />
                      )}
                      <span
                        className={`text-sm font-bold truncate ${
                          m.isCompleted
                            ? 'line-through text-[var(--dp-text-secondary)]'
                            : 'text-[var(--dp-text)]'
                        }`}
                      >
                        {m.title}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-mono text-[#52A683]">
                      {mTasksDone}/{mTasks.length} tasks
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteMilestone(m.id)}
                      className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                      title="Delete milestone"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {!isCollapsed && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="p-4 space-y-2.5 border-t border-[var(--dp-border)]"
                    >
                      {mTasks.map(renderTaskRow)}

                      <form
                        onSubmit={(e) => handleAddTask(e, m.id)}
                        className="flex gap-2 pt-1"
                      >
                        <input
                          type="text"
                          value={milestoneTaskInputs[m.id] || ''}
                          onChange={(e) =>
                            setMilestoneTaskInputs((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          placeholder={`+ Add task inside "${m.title}" (press Enter)...`}
                          className="flex-1 px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                        />
                        <button
                          type="submit"
                          className="px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}

          {/* Ungrouped / General Tasks */}
          <div className="dp-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
                <Layers className="w-3.5 h-3.5 text-[#52A683]" />
                General Build Tasks ({ungroupedTasks.length})
              </span>
            </div>

            {ungroupedTasks.map(renderTaskRow)}

            <form onSubmit={(e) => handleAddTask(e, null)} className="flex gap-2">
              <input
                type="text"
                value={ungroupedTaskInput}
                onChange={(e) => setUngroupedTaskInput(e.target.value)}
                placeholder="+ Add general project task (press Enter)..."
                className="flex-1 px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
              >
                Add Task
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tab 2: Architecture & Linked Notes */}
      {activeTab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 dp-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--dp-text)]">
                  Architecture &amp; System Decisions
                </h2>
                <p className="text-xs text-[var(--dp-text-secondary)]">
                  Document schema trade-offs, auth strategy, caching, and scaling notes.
                </p>
              </div>
              <button
                type="button"
                disabled={savingArch}
                onClick={handleSaveArchitecture}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingArch ? 'Saving...' : 'Save Summary'}
              </button>
            </div>

            <textarea
              rows={12}
              value={archDraft}
              onChange={(e) => setArchDraft(e.target.value)}
              placeholder="Write system overview, data flow, key trade-offs, or deployment topology..."
              className="w-full px-3.5 py-3 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)] leading-relaxed focus:outline-none focus:border-[#3B8266]"
            />
          </div>

          <div className="lg:col-span-5 dp-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--dp-text)]">
                Linked Notes ({project.notes?.length || 0})
              </h2>
              <button
                type="button"
                onClick={() =>
                  openQuickLog('note', {
                    projectId: project.id,
                    projectTitle: project.title,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Project Note
              </button>
            </div>

            {linkableNotes.length > 0 && (
              <form onSubmit={handleLinkExistingNote} className="flex gap-2">
                <select
                  value={selectedLinkNoteId}
                  onChange={(e) => setSelectedLinkNoteId(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
                >
                  <option value="">Link an existing note...</option>
                  {linkableNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!selectedLinkNoteId}
                  className="px-3 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[#52A683] hover:border-[#3B8266]/50 disabled:opacity-40 cursor-pointer"
                >
                  Link
                </button>
              </form>
            )}

            {(project.notes || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--dp-text-secondary)] space-y-1">
                <FileText className="w-5 h-5 mx-auto text-[#52A683] opacity-70" />
                <p>No engineering notes linked to this project yet.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {project.notes.map((n) => (
                  <div
                    key={n.id}
                    className="dp-card-alt rounded-xl p-3 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/notes?id=${n.id}`)}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer group"
                    >
                      <FileText className="w-4 h-4 text-[#52A683] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--dp-text)] group-hover:text-[#52A683] truncate">
                          {n.title}
                        </p>
                        <p className="text-[10px] font-mono text-[var(--dp-text-secondary)]">
                          {n.templateType}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUnlinkNote(n.id)}
                      className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                      title="Unlink note from project"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Resources & Links */}
      {activeTab === 'resources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddResource}
            className="lg:col-span-5 dp-card rounded-2xl p-5 space-y-3.5 h-fit"
          >
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Add Project Resource
            </h2>
            <div>
              <label className="block text-xs text-[var(--dp-text-secondary)] mb-1">
                Resource Label *
              </label>
              <input
                type="text"
                required
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="e.g. Figma System Wireframes"
                className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--dp-text-secondary)] mb-1">
                Category
              </label>
              <select
                value={resType}
                onChange={(e) => setResType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
              >
                {RESOURCE_TYPES.map((rt) => (
                  <option key={rt.value} value={rt.value}>
                    {rt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[var(--dp-text-secondary)] mb-1">
                URL *
              </label>
              <input
                type="url"
                required
                value={resUrl}
                onChange={(e) => setResUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
            >
              Add Resource Link
            </button>
          </form>

          <div className="lg:col-span-7 dp-card rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Saved Artifacts &amp; Links ({project.resources?.length || 0})
            </h2>

            {(project.resources || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--dp-text-secondary)]">
                Add Figma wireframes, Postman collections, Swagger docs, ERD links, or deployment dashboards.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {project.resources.map((r) => (
                  <div
                    key={r.id}
                    className="dp-card-alt rounded-xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 min-w-0 flex-1 group"
                    >
                      <Link2 className="w-4 h-4 text-[#52A683] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--dp-text)] group-hover:text-[#52A683] truncate">
                          {r.title}
                        </p>
                        <p className="text-[10px] font-mono uppercase text-[var(--dp-text-secondary)]">
                          {r.resourceType}
                        </p>
                      </div>
                      <ExternalLink className="w-3 h-3 text-[var(--dp-text-secondary)] shrink-0" />
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDeleteResource(r.id)}
                      className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                      title="Delete resource"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
