import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileJson, Layers, Upload, X } from 'lucide-react';
import useEscapeKey from '../hooks/useEscapeKey.js';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import { getClientISTDateString } from '../lib/cacheStore.js';
import { EASE_OUT_EXPO } from './MotionPrimitives.jsx';

const DEFAULT_CATEGORIES = [
  'Full Stack Development',
  'Database Engineering',
  'Computer Science Fundamentals',
  'Developer Tools',
  'Placement Preparation',
  'Advanced Engineering',
];

const SAMPLE_SYLLABUS = {
  title: 'System Design & Distributed Caching',
  categoryName: 'Advanced Engineering',
  durationDays: 10,
  dailyTargetMinutes: 60,
  modules: [
    {
      title: 'Module 1: Caching Patterns & Eviction',
      days: [
        {
          dayNumber: 1,
          title: 'Cache-Aside, Write-Through & Write-Behind',
          estimatedMinutes: 60,
          tasks: [
            { title: 'Compare cache consistency trade-offs', taskType: 'study' },
            { title: 'Implement LRU cache with O(1) operations', taskType: 'practice' },
          ],
        },
      ],
    },
  ],
};

export default function SyllabusImportModal({
  isOpen,
  onClose,
  existingCategories = [],
  initialTab = 'visual',
  onSuccess,
}) {
  const [tab, setTab] = useState(initialTab);
  const [submitting, setSubmitting] = useState(false);

  // Visual Form State
  const [title, setTitle] = useState('');
  const [categoryName, setCategoryName] = useState(
    existingCategories[0] || DEFAULT_CATEGORIES[0]
  );
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState(30);
  const [dailyTargetMinutes, setDailyTargetMinutes] = useState(60);
  const [initialModuleTitle, setInitialModuleTitle] = useState(
    'Module 1: Foundations'
  );
  const [initialDayTitle, setInitialDayTitle] = useState(
    'Day 1: Kickoff & Environment Setup'
  );

  // JSON Importer State
  const [jsonText, setJsonText] = useState('');

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (existingCategories.length > 0 && !categoryName) {
      setCategoryName(existingCategories[0]);
    }
  }, [existingCategories, categoryName]);

  const categoryChoices = useMemo(
    () => [...new Set([...DEFAULT_CATEGORIES, ...existingCategories])],
    [existingCategories]
  );

  const parsedPreview = useMemo(() => {
    if (!jsonText.trim()) return { valid: false, error: null, stats: null };
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed.title || !parsed.categoryName || !Array.isArray(parsed.modules)) {
        return {
          valid: false,
          error: 'JSON must include title, categoryName, and modules array.',
          stats: null,
        };
      }
      let totalDays = 0;
      let totalTasks = 0;
      for (const mod of parsed.modules) {
        const modDays = Array.isArray(mod.days) ? mod.days : [];
        totalDays += modDays.length;
        for (const d of modDays) {
          totalTasks += Array.isArray(d.tasks) ? d.tasks.length : 0;
        }
      }
      return {
        valid: true,
        error: null,
        parsed,
        stats: {
          modules: parsed.modules.length,
          days: totalDays,
          tasks: totalTasks,
        },
      };
    } catch (err) {
      return { valid: false, error: err.message, stats: null };
    }
  }, [jsonText]);

  const handleVisualSubmit = async (e) => {
    e.preventDefault();
    const finalCategory =
      categoryName === '__custom__' ? customCategory.trim() : categoryName.trim();

    if (!title.trim() || !finalCategory) {
      toastBus.emit({
        type: 'warning',
        title: 'Missing Fields',
        message: 'Please provide both a roadmap title and category.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/roadmaps', {
        title: title.trim(),
        description: description.trim() || null,
        categoryName: finalCategory,
        durationDays: Number(durationDays) || 30,
        dailyTargetMinutes: Number(dailyTargetMinutes) || 60,
        startDate: getClientISTDateString(),
        initialModuleTitle: initialModuleTitle.trim() || 'Module 1: Foundations',
        initialDayTitle: initialDayTitle.trim() || 'Day 1: Kickoff & Setup',
      });

      const created = res.data?.data;
      setTitle('');
      setDescription('');
      setCustomCategory('');
      toastBus.emit({
        type: 'success',
        title: 'Roadmap Created',
        message: `"${created?.title || title}" added to ${finalCategory}.`,
      });
      onSuccess?.(created);
      onClose();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Failed to Create Roadmap',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJsonSubmit = async (e) => {
    e.preventDefault();
    if (!parsedPreview.valid) return;

    setSubmitting(true);
    try {
      const res = await api.post('/roadmaps/import-syllabus', {
        ...parsedPreview.parsed,
        startDate: parsedPreview.parsed.startDate || getClientISTDateString(),
      });
      const created = res.data?.data?.roadmap;
      setJsonText('');
      toastBus.emit({
        type: 'success',
        title: 'Syllabus Imported',
        message: `Imported ${parsedPreview.stats.modules} module(s), ${parsedPreview.stats.days} day(s), and ${parsedPreview.stats.tasks} task(s).`,
      });
      onSuccess?.(created);
      onClose();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Import Failed',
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
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="syllabus-import-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="w-full max-w-2xl max-h-[88vh] dp-card rounded-2xl border border-[var(--dp-border)] dark:border-[#1E2622] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[var(--dp-border)] flex items-center justify-between">
              <div>
                <h2
                  id="syllabus-import-modal-title"
                  className="text-lg font-bold text-[var(--dp-text)]"
                >
                  Create New Roadmap
                </h2>
                <p className="text-xs text-[var(--dp-text-secondary)]">
                  Start clean with a single roadmap or bulk-import a JSON syllabus
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 pt-3 border-b border-[var(--dp-border)] flex gap-2">
              <button
                type="button"
                onClick={() => setTab('visual')}
                className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-t-xl border-b-2 transition-colors cursor-pointer ${
                  tab === 'visual'
                    ? 'border-[#3B8266] text-[#52A683]'
                    : 'border-transparent text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                }`}
              >
                <Layers className="w-4 h-4" />
                Visual Form
              </button>
              <button
                type="button"
                onClick={() => setTab('json')}
                className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-t-xl border-b-2 transition-colors cursor-pointer ${
                  tab === 'json'
                    ? 'border-[#3B8266] text-[#52A683]'
                    : 'border-transparent text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                }`}
              >
                <FileJson className="w-4 h-4" />
                Bulk JSON Syllabus Importer
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {tab === 'visual' ? (
                <form onSubmit={handleVisualSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Roadmap Title
                      </label>
                      <input
                        type="text"
                        required
                        autoFocus
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Spring Boot Microservices"
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Category
                      </label>
                      <select
                        value={categoryName}
                        onChange={(e) => setCategoryName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      >
                        {categoryChoices.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                        <option value="__custom__">+ New Category...</option>
                      </select>
                    </div>
                  </div>

                  {categoryName === '__custom__' && (
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        New Category Name
                      </label>
                      <input
                        type="text"
                        required
                        value={customCategory}
                        onChange={(e) => setCustomCategory(e.target.value)}
                        placeholder="e.g. Cloud & DevOps"
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                      Description (Optional)
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short focus goal for this roadmap"
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Target Duration (Days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={durationDays}
                        onChange={(e) => setDurationDays(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm font-mono text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Daily Minutes
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={480}
                        value={dailyTargetMinutes}
                        onChange={(e) => setDailyTargetMinutes(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm font-mono text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Initial Module Name
                      </label>
                      <input
                        type="text"
                        value={initialModuleTitle}
                        onChange={(e) => setInitialModuleTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--dp-text-secondary)] mb-1">
                        Day 1 Title
                      </label>
                      <input
                        type="text"
                        value={initialDayTitle}
                        onChange={(e) => setInitialDayTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                      />
                    </div>
                  </div>

                  <div className="pt-3 flex justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl dp-card-alt text-sm font-medium text-[var(--dp-text-secondary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Creating...' : 'Create Roadmap'}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleJsonSubmit} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--dp-text-secondary)]">
                      Paste JSON Syllabus
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setJsonText(JSON.stringify(SAMPLE_SYLLABUS, null, 2))
                      }
                      className="text-xs font-medium text-[#52A683] hover:underline cursor-pointer"
                    >
                      Load Sample Template
                    </button>
                  </div>

                  <textarea
                    rows={11}
                    value={jsonText}
                    onChange={(e) => setJsonText(e.target.value)}
                    placeholder='{ "title": "...", "categoryName": "...", "durationDays": 14, "dailyTargetMinutes": 60, "modules": [...] }'
                    className="w-full p-3.5 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
                  />

                  {parsedPreview.error && (
                    <div className="p-3 rounded-xl border border-[#D46A5E]/40 bg-[#D46A5E]/10 text-xs text-[#D46A5E]">
                      {parsedPreview.error}
                    </div>
                  )}

                  {parsedPreview.valid && parsedPreview.stats && (
                    <div className="p-3.5 rounded-xl border border-[#3B8266]/40 bg-[#3B8266]/10 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#52A683]">
                        Valid Syllabus Ready: {parsedPreview.parsed.title}
                      </span>
                      <div className="flex items-center gap-3 text-xs font-mono text-[var(--dp-text)]">
                        <span>{parsedPreview.stats.modules} modules</span>
                        <span>{parsedPreview.stats.days} days</span>
                        <span>{parsedPreview.stats.tasks} tasks</span>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl dp-card-alt text-sm font-medium text-[var(--dp-text-secondary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!parsedPreview.valid || submitting}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      {submitting ? 'Importing...' : 'Import Syllabus'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
