import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckSquare,
  Code2,
  Compass,
  FileText,
  FolderKanban,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useQuickLog } from '../context/QuickLogContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import useEscapeKey from '../hooks/useEscapeKey.js';
import { useTimer } from '../context/TimerContext.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import cacheStore from '../lib/cacheStore.js';

export default function CommandPalette({ isOpen, onClose }) {
  const navigate = useNavigate();
  const { openQuickLog } = useQuickLog();
  const { isDark, toggleTheme } = useTheme();
  const { startSession } = useTimer();

  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [catalog, setCatalog] = useState({
    roadmaps: [],
    notes: [],
    dsa: [],
    projects: [],
    tasks: [],
  });

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);

    setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    // Hydrate immediately from cacheStore, then refresh quietly
    const cachedRoadmaps = cacheStore.getSync('/roadmaps') || [];
    const cachedNotes = cacheStore.getSync('/notes') || [];
    const cachedDsa = cacheStore.getSync('/dsa') || [];
    const cachedProjects = cacheStore.getSync('/projects') || [];
    const cachedWorkspace = Object.keys(localStorage)
      .filter((k) => k.startsWith('devpath_v2_swr:/workspace/today'))
      .map((k) => {
        try {
          return JSON.parse(localStorage.getItem(k))?.data;
        } catch {
          return null;
        }
      })
      .find(Boolean);

    const initialTasks = [];
    if (cachedWorkspace?.activeRoadmaps) {
      cachedWorkspace.activeRoadmaps.forEach((rm) => {
        rm.nextDay?.tasks?.forEach((t) => {
          initialTasks.push({ ...t, roadmapTitle: rm.title });
        });
      });
    }

    setCatalog({
      roadmaps: cachedRoadmaps,
      notes: cachedNotes,
      dsa: cachedDsa,
      projects: cachedProjects,
      tasks: initialTasks,
    });

    let active = true;
    Promise.all([
      api.get('/roadmaps').catch(() => null),
      api.get('/notes').catch(() => null),
      api.get('/dsa').catch(() => null),
      api.get('/projects').catch(() => null),
    ]).then(([rRes, nRes, dRes, pRes]) => {
      if (!active) return;
      const roadmaps = rRes?.data?.data || cachedRoadmaps;
      const notes = nRes?.data?.data || cachedNotes;
      const dsa = dRes?.data?.data || cachedDsa;
      const projects = pRes?.data?.data || cachedProjects;

      if (rRes?.data?.data) cacheStore.set('/roadmaps', roadmaps);
      if (nRes?.data?.data) cacheStore.set('/notes', notes);
      if (dRes?.data?.data) cacheStore.set('/dsa', dsa);
      if (pRes?.data?.data) cacheStore.set('/projects', projects);

      setCatalog((prev) => ({
        ...prev,
        roadmaps,
        notes,
        dsa,
        projects,
      }));
    });

    return () => {
      active = false;
    };
  }, [isOpen]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();

    const quickActions = [
      {
        id: 'action-focus',
        group: 'Quick Actions',
        title: 'Start 25m Focus',
        subtitle: 'Launch a 25/5 Pomodoro session',
        icon: Timer,
        onSelect: async () => {
          await startSession({
            mode: 'pomodoro',
            targetSeconds: 1500,
            breakSeconds: 300,
            presetLabel: 'Pomodoro 25/5',
          });
          navigate('/focus');
        },
      },
      {
        id: 'action-dsa',
        group: 'Quick Actions',
        title: 'Log DSA Problem',
        subtitle: 'Open Quick Log modal to record a DSA problem',
        icon: Code2,
        onSelect: () => openQuickLog('dsa'),
      },
      {
        id: 'action-note',
        group: 'Quick Actions',
        title: 'New Quick Note',
        subtitle: 'Open Quick Log modal to capture a Markdown note',
        icon: FileText,
        onSelect: () => openQuickLog('note'),
      },
      {
        id: 'action-task',
        group: 'Quick Actions',
        title: 'Add Personal Task',
        subtitle: 'Open Quick Log modal to schedule a personal task',
        icon: CheckSquare,
        onSelect: () => openQuickLog('task'),
      },
      {
        id: 'action-theme',
        group: 'Quick Actions',
        title: 'Toggle Dark/Light Theme',
        subtitle: `Currently in ${isDark ? 'Dark' : 'Light'} mode`,
        icon: isDark ? Sun : Moon,
        onSelect: () => toggleTheme(),
      },
      {
        id: 'action-rebalance',
        group: 'Quick Actions',
        title: 'Rebalance Queue',
        subtitle: 'Distribute overdue tasks evenly across Mon–Fri IST',
        icon: RefreshCw,
        onSelect: async () => {
          try {
            const res = await api.post('/planner/rebalance', {});
            const count = res.data?.data?.rebalancedCount ?? 0;
            toastBus.emit({
              type: 'success',
              title: 'Queue Rebalanced',
              message:
                count > 0
                  ? `Redistributed ${count} overdue task(s) across upcoming weekdays.`
                  : 'No overdue tasks found on active roadmaps.',
            });
          } catch (err) {
            toastBus.emit({
              type: 'error',
              title: 'Rebalance Failed',
              message: extractErrorMessage(err),
            });
          }
        },
      },
    ];

    const roadmapItems = (catalog.roadmaps || []).map((rm) => ({
      id: `rm-${rm.id}`,
      group: 'Roadmaps',
      title: rm.title,
      subtitle: `${rm.category?.name || 'Roadmap'} • ${rm.progressPercent ?? 0}% complete`,
      icon: Compass,
      onSelect: () => navigate(`/roadmaps/${rm.id}`),
    }));

    const taskItems = (catalog.tasks || []).map((t) => ({
      id: `task-${t.id}`,
      group: 'Tasks',
      title: t.title,
      subtitle: `${t.roadmapTitle} • ${t.scheduledDate}`,
      icon: Sparkles,
      onSelect: () => navigate(`/roadmaps/${t.roadmapId}`),
    }));

    const noteItems = (catalog.notes || []).map((n) => ({
      id: `note-${n.id}`,
      group: 'Notes',
      title: n.title,
      subtitle: `${n.templateType} template`,
      icon: FileText,
      onSelect: () => navigate(`/notes?id=${n.id}`),
    }));

    const dsaItems = (catalog.dsa || []).map((d) => ({
      id: `dsa-${d.id}`,
      group: 'DSA Problems',
      title: d.title,
      subtitle: `${d.platform} • ${d.difficulty} • ${d.pattern}`,
      icon: Code2,
      onSelect: () => navigate('/dsa-vault'),
    }));

    const projectItems = (catalog.projects || []).map((p) => ({
      id: `proj-${p.id}`,
      group: 'Projects',
      title: p.title,
      subtitle: p.status,
      icon: FolderKanban,
      onSelect: () => navigate('/projects'),
    }));

    const all = [
      ...quickActions,
      ...roadmapItems,
      ...taskItems,
      ...noteItems,
      ...dsaItems,
      ...projectItems,
    ];

    if (!q) {
      return all.slice(0, 14);
    }

    return all
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [query, catalog, isDark, navigate, startSession, toggleTheme, openQuickLog]);

  useEscapeKey(isOpen, onClose, { closeInTextarea: true });

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        items.length > 0 ? (prev + 1) % items.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        items.length > 0 ? (prev - 1 + items.length) % items.length : 0
      );
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      const chosen = items[selectedIndex];
      onClose();
      chosen.onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl dp-card rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--dp-border)]">
          <Search className="w-4 h-4 text-[#52A683] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search roadmaps, tasks, notes, DSA, projects, or actions..."
            className="flex-1 bg-transparent text-sm text-[var(--dp-text)] placeholder:text-[var(--dp-text-secondary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--dp-text-secondary)]">
              No matching results for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;

              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    onClose();
                    item.onSelect();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#3B8266]/15 text-[var(--dp-text)]'
                      : 'text-[var(--dp-text-secondary)] hover:bg-[var(--dp-card-alt)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isSelected
                          ? 'text-[#52A683]'
                          : 'text-[var(--dp-text-secondary)]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--dp-text)] truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--dp-text-secondary)] truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded dp-card-alt text-[var(--dp-text-secondary)] shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--dp-border)] flex items-center justify-between text-[11px] text-[var(--dp-text-secondary)]">
          <span>↑↓ Navigate • ↵ Select</span>
          <span>ESC Close</span>
        </div>
      </div>
    </div>
  );
}
