import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckSquare,
  Code2,
  FileText,
  Repeat,
  X,
  Zap,
} from 'lucide-react';
import { EASE_OUT_EXPO } from './MotionPrimitives.jsx';
import { useQuickLog } from '../context/QuickLogContext.jsx';
import useEscapeKey from '../hooks/useEscapeKey.js';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import cacheStore, { getClientISTDateString } from '../lib/cacheStore.js';

const TABS = [
  { id: 'dsa', label: 'DSA Problem', icon: Code2 },
  { id: 'note', label: 'Scratch Note', icon: FileText },
  { id: 'task', label: 'Personal Task', icon: CheckSquare },
];

export default function QuickLogModal() {
  const {
    isOpen,
    activeTab,
    quickLogContext,
    setActiveTab,
    closeQuickLog,
  } = useQuickLog();
  const todayIST = getClientISTDateString();

  const [submitting, setSubmitting] = useState(false);
  const [roadmaps, setRoadmaps] = useState([]);
  const [projects, setProjects] = useState([]);

  // Tab 1: DSA Problem
  const [dsaTitle, setDsaTitle] = useState('');
  const [dsaPlatform, setDsaPlatform] = useState('LeetCode');
  const [dsaUrl, setDsaUrl] = useState('');
  const [dsaDifficulty, setDsaDifficulty] = useState('Medium');
  const [dsaPattern, setDsaPattern] = useState('');
  const [dsaStatus, setDsaStatus] = useState('solved');
  const [dsaComplexity, setDsaComplexity] = useState('O(N)');

  // Tab 2: Quick Note
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTemplate, setNoteTemplate] = useState('blank');
  const [noteRoadmapId, setNoteRoadmapId] = useState('');
  const [noteProjectId, setNoteProjectId] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [sendToRevision, setSendToRevision] = useState(false);

  // Tab 3: Personal Task
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDate, setTaskDate] = useState(todayIST);
  const [taskPriority, setTaskPriority] = useState('medium');

  useEscapeKey(isOpen, closeQuickLog);

  useEffect(() => {
    if (!isOpen) return undefined;

    setNoteProjectId(quickLogContext?.projectId || '');

    const cachedRoadmaps = cacheStore.getSync('/roadmaps') || cacheStore.getSync('/roadmaps?status=active');
    if (Array.isArray(cachedRoadmaps)) {
      setRoadmaps(cachedRoadmaps);
    } else {
      api
        .get('/roadmaps')
        .then((res) => {
          if (Array.isArray(res.data?.data)) {
            setRoadmaps(res.data.data);
          }
        })
        .catch(() => null);
    }

    const cachedProjects = cacheStore.getSync('/projects');
    if (Array.isArray(cachedProjects)) {
      setProjects(cachedProjects);
    } else {
      api
        .get('/projects')
        .then((res) => {
          if (Array.isArray(res.data?.data)) {
            setProjects(res.data.data);
          }
        })
        .catch(() => null);
    }

    return undefined;
  }, [isOpen, quickLogContext]);

  const handleSubmitDsa = async (e) => {
    e.preventDefault();
    if (!dsaTitle.trim() || !dsaPattern.trim()) return;
    setSubmitting(true);
    try {
      await api.post('/dsa-vault', {
        title: dsaTitle.trim(),
        platform: dsaPlatform,
        problemUrl: dsaUrl.trim() || null,
        difficulty: dsaDifficulty,
        pattern: dsaPattern.trim(),
        status: dsaStatus,
        needsResolve: dsaStatus === 'needs_resolve',
        timeComplexity: dsaComplexity.trim() || null,
        solvedAt: dsaStatus === 'solved' ? todayIST : undefined,
      });

      toastBus.emit({
        type: 'success',
        title: 'DSA Problem Logged',
        message: `"${dsaTitle.trim()}" saved to your DSA Vault.`,
      });

      setDsaTitle('');
      setDsaUrl('');
      setDsaPattern('');
      closeQuickLog();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Log DSA Problem',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNote = async (e) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.post('/notes', {
        title: noteTitle.trim(),
        content: noteContent.trim() || `# ${noteTitle.trim()}\n\n`,
        templateType: noteTemplate,
        roadmapId: noteRoadmapId || null,
        projectId: noteProjectId || quickLogContext?.projectId || null,
      });
      const createdNote = res.data?.data;

      if (sendToRevision && createdNote?.id) {
        await api.post(`/notes/${createdNote.id}/to-revision`, {});
      }

      toastBus.emit({
        type: 'success',
        title: sendToRevision ? 'Note Saved & Queued' : 'Quick Note Saved',
        message: sendToRevision
          ? `"${noteTitle.trim()}" added to Notes and Spaced Repetition.`
          : `"${noteTitle.trim()}" saved to your Notes.`,
      });

      setNoteTitle('');
      setNoteContent('');
      setNoteRoadmapId('');
      setNoteProjectId('');
      setSendToRevision(false);
      closeQuickLog();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Save Note',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitTask = async (e) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSubmitting(true);
    try {
      await api.post('/planner/personal-tasks', {
        title: taskTitle.trim(),
        scheduledDate: taskDate || todayIST,
        priority: taskPriority,
      });

      toastBus.emit({
        type: 'success',
        title: 'Personal Task Scheduled',
        message: `"${taskTitle.trim()}" added for ${taskDate || todayIST}.`,
      });

      setTaskTitle('');
      setTaskDate(todayIST);
      setTaskPriority('medium');
      closeQuickLog();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Add Task',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={closeQuickLog}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-log-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="w-full max-w-lg dp-card rounded-2xl shadow-2xl overflow-hidden border border-[#3B8266]/40"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--dp-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#3B8266]/20 flex items-center justify-center text-[#52A683]">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="quick-log-modal-title"
                    className="text-base font-bold text-[var(--dp-text)]"
                  >
                    Quick Log
                  </h2>
                  <p className="text-[11px] text-[var(--dp-text-secondary)]">
                    Capture DSA solves, notes, or tasks without losing context
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeQuickLog}
                className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
                aria-label="Close Quick Log"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-3 flex gap-2 border-b border-[var(--dp-border)] pb-3">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#3B8266] text-white'
                        : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Quick Log DSA Problem */}
            {activeTab === 'dsa' && (
              <form onSubmit={handleSubmitDsa} className="p-5 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                    Problem Title *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={dsaTitle}
                    onChange={(e) => setDsaTitle(e.target.value)}
                    placeholder="e.g. Subarray Sum Equals K"
                    className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Platform
                    </label>
                    <select
                      value={dsaPlatform}
                      onChange={(e) => setDsaPlatform(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="LeetCode">LeetCode</option>
                      <option value="CodeChef">CodeChef</option>
                      <option value="GeeksforGeeks">GeeksforGeeks</option>
                      <option value="AtCoder">AtCoder</option>
                      <option value="Codeforces">Codeforces</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Difficulty
                    </label>
                    <select
                      value={dsaDifficulty}
                      onChange={(e) => setDsaDifficulty(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Pattern Tag *
                    </label>
                    <input
                      type="text"
                      required
                      value={dsaPattern}
                      onChange={(e) => setDsaPattern(e.target.value)}
                      placeholder="e.g. Sliding Window"
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Status
                    </label>
                    <select
                      value={dsaStatus}
                      onChange={(e) => setDsaStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="solved">Solved</option>
                      <option value="needs_resolve">Needs Re-solve</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Problem URL
                    </label>
                    <input
                      type="url"
                      value={dsaUrl}
                      onChange={(e) => setDsaUrl(e.target.value)}
                      placeholder="https://leetcode.com/..."
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Complexity
                    </label>
                    <input
                      type="text"
                      value={dsaComplexity}
                      onChange={(e) => setDsaComplexity(e.target.value)}
                      placeholder="O(N)"
                      className="w-full px-3 py-2 rounded-xl dp-card-alt font-mono text-sm text-[var(--dp-text)]"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeQuickLog}
                    className="px-4 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text-secondary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Saving...' : 'Log DSA Problem'}
                  </button>
                </div>
              </form>
            )}

            {/* Tab 2: Quick Scratch Note */}
            {activeTab === 'note' && (
              <form onSubmit={handleSubmitNote} className="p-5 space-y-3.5">
                {quickLogContext?.projectTitle && (
                  <div className="px-3 py-1.5 rounded-xl bg-[#3B8266]/15 border border-[#3B8266]/35 text-[11px] font-mono text-[#52A683]">
                    Linking note to Project: {quickLogContext.projectTitle}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                    Note Title *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="e.g. CAP Theorem & Quorum Reads"
                    className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Template
                    </label>
                    <select
                      value={noteTemplate}
                      onChange={(e) => setNoteTemplate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="blank">Blank</option>
                      <option value="dsa_pattern">DSA Pattern</option>
                      <option value="system_design">Core CS / System Design</option>
                      <option value="vocab">Vocab</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Link Roadmap
                    </label>
                    <select
                      value={noteRoadmapId}
                      onChange={(e) => setNoteRoadmapId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="">None</option>
                      {roadmaps.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Link Project
                    </label>
                    <select
                      value={noteProjectId}
                      onChange={(e) => setNoteProjectId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="">None</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                    Markdown Body
                  </label>
                  <textarea
                    rows={5}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Write concise takeaways, code snippets, or interview triggers..."
                    className="w-full px-3 py-2 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-[var(--dp-text)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sendToRevision}
                    onChange={(e) => setSendToRevision(e.target.checked)}
                    className="rounded accent-[#3B8266] w-4 h-4 cursor-pointer"
                  />
                  <span className="inline-flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5 text-[#D99B42]" />
                    Also send to Spaced Repetition
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeQuickLog}
                    className="px-4 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text-secondary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Saving...' : 'Save Quick Note'}
                  </button>
                </div>
              </form>
            )}

            {/* Tab 3: Quick Personal Task */}
            {activeTab === 'task' && (
              <form onSubmit={handleSubmitTask} className="p-5 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                    Task Title *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="e.g. Revise B-Tree indexing notes before mock"
                    className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      IST Date
                    </label>
                    <input
                      type="date"
                      value={taskDate}
                      onChange={(e) => setTaskDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt font-mono text-sm text-[var(--dp-text)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Priority
                    </label>
                    <select
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeQuickLog}
                    className="px-4 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text-secondary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Scheduling...' : 'Add Personal Task'}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
