import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import useEscapeKey from '../hooks/useEscapeKey.js';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import { EASE_OUT_EXPO } from './MotionPrimitives.jsx';

const LANGUAGES = ['Java', 'Python', 'C++', 'JavaScript'];

export function SolveStudioEditor({
  problem,
  potdId = null,
  onSuccess,
  onClose,
}) {
  const [language, setLanguage] = useState(problem?.language || 'Java');
  const [solutionCode, setSolutionCode] = useState(problem?.solutionCode || '');
  const [timeComplexity, setTimeComplexity] = useState(
    problem?.timeComplexity || 'O(N)'
  );
  const [spaceComplexity, setSpaceComplexity] = useState(
    problem?.spaceComplexity || 'O(1)'
  );
  const [approachNotes, setApproachNotes] = useState(
    problem?.approachNotes || problem?.notes || ''
  );
  const [submitting, setSubmitting] = useState(null);

  useEffect(() => {
    if (!problem) return;
    setLanguage(problem.language || 'Java');
    setSolutionCode(problem.solutionCode || '');
    setTimeComplexity(problem.timeComplexity || 'O(N)');
    setSpaceComplexity(problem.spaceComplexity || 'O(1)');
    setApproachNotes(problem.approachNotes || problem.notes || '');
  }, [problem]);

  if (!problem) {
    return (
      <div className="dp-card rounded-2xl p-10 text-center text-sm text-[var(--dp-text-secondary)]">
        Select a problem or today&apos;s POTD to open the Solve Studio.
      </div>
    );
  }

  const handleCodeKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.target;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated =
        solutionCode.slice(0, start) + '  ' + solutionCode.slice(end);
      setSolutionCode(updated);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const handleSubmit = async (confidenceRating) => {
    setSubmitting(confidenceRating);
    try {
      const payload = {
        language,
        solutionCode: solutionCode || null,
        approachNotes: approachNotes.trim() || null,
        timeComplexity: timeComplexity.trim() || null,
        spaceComplexity: spaceComplexity.trim() || null,
        confidenceRating,
      };

      const res = potdId
        ? await api.post(`/dsa-vault/potd/${potdId}/submit`, payload)
        : await api.post(`/dsa-vault/${problem.id}/solve`, payload);

      const labelMap = {
        mastered: 'Mastered! Next review scheduled in 14 days.',
        needed_hint: 'Logged with hint! Next review scheduled in 7 days.',
        struggled: 'Flagged for re-solve! Scheduled in 3 days.',
      };

      toastBus.emit({
        type: confidenceRating === 'struggled' ? 'warning' : 'success',
        title: 'Solution Saved',
        message: labelMap[confidenceRating],
      });

      onSuccess?.(res.data?.data);
      onClose?.();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Submit Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full">
      {/* Left Pane: Problem Details */}
      <div className="lg:col-span-4 dp-card-alt rounded-2xl p-5 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full dp-card text-[var(--dp-text)]">
              {problem.platform}
            </span>
            <span
              className={`text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full ${
                problem.difficulty === 'Easy'
                  ? 'bg-[#3B8266]/20 text-[#52A683]'
                  : problem.difficulty === 'Medium'
                    ? 'bg-[#D99B42]/20 text-[#D99B42]'
                    : 'bg-[#D46A5E]/20 text-[#D46A5E]'
              }`}
            >
              {problem.difficulty}
            </span>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#3B8266]/15 text-[#52A683]">
              {problem.pattern}
            </span>
          </div>

          <div>
            <h3 className="text-lg font-bold text-[var(--dp-text)] leading-snug">
              {problem.title}
            </h3>
            <p className="text-xs font-mono text-[var(--dp-text-secondary)] mt-1">
              Attempts: {problem.solveCount || 0} •{' '}
              {problem.lastPracticedDate
                ? `Last practiced ${problem.lastPracticedDate}`
                : 'Not practiced yet'}
            </p>
          </div>

          {problem.problemUrl && (
            <a
              href={problem.problemUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B8266]/15 border border-[#3B8266]/35 text-xs font-semibold text-[#52A683] hover:bg-[#3B8266]/25 transition-colors"
            >
              Open on {problem.platform} <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          {(problem.timeComplexity || problem.spaceComplexity) && (
            <div className="dp-card rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
                Recorded Complexity
              </p>
              <p className="text-xs font-mono text-[var(--dp-text)]">
                Time: {problem.timeComplexity || '—'} • Space:{' '}
                {problem.spaceComplexity || '—'}
              </p>
            </div>
          )}

          {(problem.approachNotes || problem.notes) && (
            <div className="dp-card rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
                Previous Notes
              </p>
              <p className="text-xs text-[var(--dp-text-secondary)] whitespace-pre-line leading-relaxed">
                {problem.approachNotes || problem.notes}
              </p>
            </div>
          )}
        </div>

        <div className="text-[11px] text-[var(--dp-text-secondary)] border-t border-[var(--dp-border)] pt-3">
          Press <kbd className="font-mono px-1.5 py-0.5 rounded dp-card">Tab</kbd> inside the code scratchpad to indent 2 spaces.
        </div>
      </div>

      {/* Right Pane: Code Scratchpad + Confidence Rating */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[#52A683]" />
            <span className="text-sm font-bold text-[var(--dp-text)]">
              Code Scratchpad
            </span>
          </div>

          <div className="flex items-center gap-1.5 dp-card-alt p-1 rounded-xl">
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-3 py-1 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer ${
                  language === lang
                    ? 'bg-[#3B8266] text-white'
                    : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={12}
          value={solutionCode}
          onChange={(e) => setSolutionCode(e.target.value)}
          onKeyDown={handleCodeKeyDown}
          spellCheck={false}
          placeholder={`// Write your ${language} solution or pseudocode here...`}
          className="w-full flex-1 min-h-[260px] p-4 rounded-2xl dp-card-alt font-mono text-xs leading-relaxed text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-[var(--dp-text-secondary)] mb-1">
              Time Complexity
            </label>
            <input
              type="text"
              value={timeComplexity}
              onChange={(e) => setTimeComplexity(e.target.value)}
              placeholder="e.g. O(N log N)"
              className="w-full px-3 py-2 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--dp-text-secondary)] mb-1">
              Space Complexity
            </label>
            <input
              type="text"
              value={spaceComplexity}
              onChange={(e) => setSpaceComplexity(e.target.value)}
              placeholder="e.g. O(N)"
              className="w-full px-3 py-2 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-[var(--dp-text-secondary)] mb-1">
            Approach Notes & Key Insight
          </label>
          <textarea
            rows={3}
            value={approachNotes}
            onChange={(e) => setApproachNotes(e.target.value)}
            placeholder="Invariant, edge cases, or why your first intuition failed..."
            className="w-full px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            disabled={Boolean(submitting)}
            onClick={() => handleSubmit('struggled')}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#D46A5E]/45 bg-[#D46A5E]/12 text-[#D46A5E] text-xs font-semibold hover:bg-[#D46A5E]/20 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {submitting === 'struggled'
              ? 'Saving...'
              : 'Struggled (Re-solve in 3d)'}
          </button>

          <button
            type="button"
            disabled={Boolean(submitting)}
            onClick={() => handleSubmit('needed_hint')}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#D99B42]/45 bg-[#D99B42]/12 text-[#D99B42] text-xs font-semibold hover:bg-[#D99B42]/20 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            {submitting === 'needed_hint'
              ? 'Saving...'
              : 'Needed Hint (Review in 7d)'}
          </button>

          <button
            type="button"
            disabled={Boolean(submitting)}
            onClick={() => handleSubmit('mastered')}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {submitting === 'mastered'
              ? 'Saving...'
              : 'Mastered Cleanly (14d)'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SolveProblemDrawer({
  isOpen,
  onClose,
  problem,
  potdId = null,
  onSuccess,
}) {
  useEscapeKey(Boolean(isOpen && problem), onClose);

  return (
    <AnimatePresence>
      {isOpen && problem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="w-full max-w-5xl h-full dp-card border-l border-[var(--dp-border)] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[var(--dp-border)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#52A683]" />
                <h2 className="text-base font-bold text-[var(--dp-text)]">
                  {potdId ? 'Problem of the Day — Solve Studio' : 'DSA Solve Studio'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <SolveStudioEditor
                problem={problem}
                potdId={potdId}
                onSuccess={onSuccess}
                onClose={onClose}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
