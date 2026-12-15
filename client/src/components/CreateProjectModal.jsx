import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Database,
  FileCode2,
  Layers,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import { EASE_OUT_EXPO } from './MotionPrimitives.jsx';
import useEscapeKey from '../hooks/useEscapeKey.js';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import cacheStore from '../lib/cacheStore.js';

const BLUEPRINTS = [
  {
    id: 'blank',
    title: 'Blank Project',
    subtitle: 'Clean slate — add milestones & tasks yourself',
    icon: FileCode2,
  },
  {
    id: 'fullstack_web',
    title: 'Full-Stack Web App',
    subtitle: '4 milestones • 12 tasks (Schema → API → UI → Deploy)',
    icon: Layers,
  },
  {
    id: 'backend_api',
    title: 'Backend / Microservice API',
    subtitle: '4 milestones • 10 tasks (Models → REST → Cache → Docs)',
    icon: Server,
  },
  {
    id: 'data_pipeline',
    title: 'Data Pipeline',
    subtitle: '4 milestones • 10 tasks (Ingest → Transform → Quality → Ops)',
    icon: Database,
  },
  {
    id: 'roadmap_capstone',
    title: 'Import from Roadmap Capstone',
    subtitle: 'Pull project tasks directly from an existing roadmap',
    icon: BookOpen,
  },
];

const QUICK_STACK_CHIPS = [
  'Java',
  'Spring Boot',
  'React',
  'Node.js',
  'Express',
  'FastAPI',
  'PostgreSQL',
  'MongoDB',
  'Redis',
  'Docker',
];

export default function CreateProjectModal({ isOpen, onClose, onSuccess }) {
  const [template, setTemplate] = useState('fullstack_web');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('in_progress');
  const [selectedChips, setSelectedChips] = useState(['React', 'Node.js', 'PostgreSQL']);
  const [customStackInput, setCustomStackInput] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [roadmapId, setRoadmapId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [roadmaps, setRoadmaps] = useState([]);
  const [roadmapModules, setRoadmapModules] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return undefined;

    const cached = cacheStore.getSync('/roadmaps');
    if (Array.isArray(cached)) {
      setRoadmaps(cached);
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

    return undefined;
  }, [isOpen]);

  useEffect(() => {
    if (!roadmapId) {
      setRoadmapModules([]);
      setModuleId('');
      return;
    }
    api
      .get(`/roadmaps/${roadmapId}`)
      .then((res) => {
        setRoadmapModules(res.data?.data?.modules || []);
      })
      .catch(() => setRoadmapModules([]));
  }, [roadmapId]);

  const toggleChip = (chip) => {
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  };

  const mergedTechStack = () => {
    const customTags = customStackInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return [...new Set([...selectedChips, ...customTags])];
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (template !== 'roadmap_capstone' && !title.trim()) return;
    if (template === 'roadmap_capstone' && !roadmapId) {
      toastBus.emit({
        type: 'warning',
        title: 'Select a Roadmap',
        message: 'Choose a source roadmap to import capstone tasks.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/projects/from-template', {
        template,
        title: title.trim(),
        description: description.trim() || null,
        status,
        techStack: mergedTechStack(),
        githubUrl: githubUrl.trim() || null,
        liveUrl: liveUrl.trim() || null,
        targetDate: targetDate || null,
        roadmapId: roadmapId || null,
        moduleId: moduleId || null,
      });

      const created = res.data?.data;
      toastBus.emit({
        type: 'success',
        title: 'Project Created',
        message: `"${created.title}" initialized in your Project Studio.`,
      });

      setTitle('');
      setDescription('');
      setCustomStackInput('');
      setGithubUrl('');
      setLiveUrl('');
      setTargetDate('');
      setRoadmapId('');
      setModuleId('');
      onClose();
      if (onSuccess) onSuccess(created);
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Create Project Failed',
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="w-full max-w-2xl dp-card rounded-2xl shadow-2xl overflow-hidden border border-[#3B8266]/40 my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[var(--dp-border)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#3B8266]/20 flex items-center justify-center text-[#52A683]">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--dp-text)]">
                    Create Engineering Project
                  </h2>
                  <p className="text-[11px] text-[var(--dp-text-secondary)]">
                    Pick a blueprint or import capstone milestones from a roadmap
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
              {/* Blueprint Picker */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
                  Project Blueprint
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {BLUEPRINTS.map((bp) => {
                    const Icon = bp.icon;
                    const active = template === bp.id;
                    return (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => setTemplate(bp.id)}
                        className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#3B8266]/15 border-[#3B8266] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]'
                            : 'dp-card-alt border-[var(--dp-border)] hover:border-[#3B8266]/45'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            active ? 'text-[#52A683]' : 'text-[var(--dp-text-secondary)]'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--dp-text)]">
                            {bp.title}
                          </p>
                          <p className="text-[11px] text-[var(--dp-text-secondary)] leading-snug mt-0.5">
                            {bp.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Roadmap Capstone Selector */}
              {(template === 'roadmap_capstone' || roadmaps.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      {template === 'roadmap_capstone'
                        ? 'Source Roadmap *'
                        : 'Link Parent Roadmap (Optional)'}
                    </label>
                    <select
                      required={template === 'roadmap_capstone'}
                      value={roadmapId}
                      onChange={(e) => setRoadmapId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    >
                      <option value="">
                        {template === 'roadmap_capstone'
                          ? 'Select roadmap...'
                          : 'Standalone project'}
                      </option>
                      {roadmaps.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  {template === 'roadmap_capstone' && roadmapModules.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Filter Module (Optional)
                      </label>
                      <select
                        value={moduleId}
                        onChange={(e) => setModuleId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                      >
                        <option value="">All modules</option>
                        {roadmapModules.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Title & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                    Project Title {template === 'roadmap_capstone' ? '(Optional)' : '*'}
                  </label>
                  <input
                    type="text"
                    required={template !== 'roadmap_capstone'}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      template === 'roadmap_capstone'
                        ? 'Auto-named from roadmap if blank'
                        : 'e.g. Distributed Task Queue & Rate Limiter'
                    }
                    className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                  >
                    <option value="planning">Planning</option>
                    <option value="in_progress">In Progress</option>
                    <option value="deployed">Deployed</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                  Description / Goal
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Concise pitch or problem solved by this build..."
                  className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                />
              </div>

              {/* Tech Stack Chips + Custom Comma Input */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--dp-text-secondary)]">
                  Tech Stack
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_STACK_CHIPS.map((chip) => {
                    const active = selectedChips.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => toggleChip(chip)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#3B8266] text-white'
                            : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={customStackInput}
                  onChange={(e) => setCustomStackInput(e.target.value)}
                  placeholder="Additional comma-separated stack tags (e.g. Tailwind, Prisma, Kafka)"
                  className="w-full px-3 py-2 rounded-xl dp-card-alt text-xs font-mono text-[var(--dp-text)]"
                />
              </div>

              {/* URLs & Target Date */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="GitHub repo URL"
                  className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
                />
                <input
                  type="url"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="Live demo URL"
                  className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
                />
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  title="Target IST completion date"
                  className="px-3 py-2 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--dp-border)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Creating Studio...' : 'Launch Project Studio'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
