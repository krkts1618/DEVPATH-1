import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Grid2x2,
  ListChecks,
  Plus,
  Repeat,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AnimatedProgressBar,
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
  TactileCard,
} from '../components/MotionPrimitives.jsx';
import SolveProblemDrawer, {
  SolveStudioEditor,
} from '../components/SolveProblemDrawer.jsx';
import useEscapeKey from '../hooks/useEscapeKey.js';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import { addClientISTDays, getClientISTDateString } from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const PLATFORMS = ['LeetCode', 'Codeforces', 'GeeksforGeeks', 'CodeChef', 'AtCoder'];
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

const REASON_LABELS = {
  carry_forward: 'Carried Forward',
  spaced_revision: 'Spaced Revision',
  weakest_pattern: 'Weakest Pattern',
  manual_pick: 'Manual Pick',
};

export default function DsaVaultPage() {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('matrix'); // 'matrix' | 'bank' | 'studio'

  // Import / Add Modal
  const [importModalOpen, setImportModalOpen] = useState(
    () => searchParams.get('new') === '1'
  );
  const [importTab, setImportTab] = useState('single'); // 'single' | 'bulk'

  // Slide-over Solve Drawer
  const [drawerState, setDrawerState] = useState({
    open: false,
    problem: null,
    potdId: null,
  });

  // Studio selected problem (defaults to POTD)
  const [studioTarget, setStudioTarget] = useState(null);

  // Filters for Problem Bank
  const [search, setSearch] = useState('');
  const [patternFilter, setPatternFilter] = useState('all');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Single problem form
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('LeetCode');
  const [problemUrl, setProblemUrl] = useState('');
  const [difficulty, setDifficulty] = useState('Medium');
  const [pattern, setPattern] = useState('Sliding Window');
  const [singleStatus, setSingleStatus] = useState('unsolved');
  const [submitting, setSubmitting] = useState(false);

  // Bulk paste importer
  const [bulkText, setBulkText] = useState('');

  useEscapeKey(importModalOpen && !drawerState.open, () =>
    setImportModalOpen(false)
  );

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setImportModalOpen(true);
    }
  }, [searchParams]);

  const { data: potd, refetch: refetchPotd } = useSWRQuery(
    '/dsa-vault/potd',
    async () => (await api.get('/dsa-vault/potd')).data.data
  );

  const { data: matrix = [], isLoading: matrixLoading, refetch: refetchMatrix } =
    useSWRQuery('/dsa-vault/matrix', async () =>
      (await api.get('/dsa-vault/matrix')).data.data
    );

  const { data: problems = [], isLoading: problemsLoading, refetch: refetchProblems } =
    useSWRQuery('/dsa-vault', async () => (await api.get('/dsa-vault')).data.data);

  const { data: stats, refetch: refetchStats } = useSWRQuery(
    '/dsa-vault/stats',
    async () => (await api.get('/dsa-vault/stats')).data.data
  );

  const refreshAll = () => {
    refetchPotd();
    refetchMatrix();
    refetchProblems();
    refetchStats();
  };

  const patterns = useMemo(() => {
    const set = new Set(matrix.map((m) => m.pattern));
    problems.forEach((p) => {
      if (p.pattern) set.add(p.pattern);
    });
    return Array.from(set).sort();
  }, [matrix, problems]);

  const filteredProblems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return problems.filter((p) => {
      if (patternFilter !== 'all' && p.pattern !== patternFilter) return false;
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
      if (difficultyFilter !== 'all' && p.difficulty !== difficultyFilter) {
        return false;
      }
      if (statusFilter === 'unsolved' && p.status !== 'unsolved') return false;
      if (
        statusFilter === 'needs_resolve' &&
        p.status !== 'needs_resolve' &&
        !p.needsResolve
      ) {
        return false;
      }
      if (statusFilter === 'mastered' && p.masteryLevel !== 3) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.pattern.toLowerCase().includes(q) &&
        !(p.approachNotes || p.notes || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    problems,
    search,
    patternFilter,
    platformFilter,
    difficultyFilter,
    statusFilter,
  ]);

  const parsedBulkPreview = useMemo(() => {
    return bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => l.includes('|')).length;
  }, [bulkText]);

  const handleSingleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !pattern.trim()) return;
    setSubmitting(true);
    try {
      await api.post('/dsa-vault', {
        title: title.trim(),
        platform,
        problemUrl: problemUrl.trim() || null,
        difficulty,
        pattern: pattern.trim(),
        status: singleStatus,
      });
      setTitle('');
      setProblemUrl('');
      setImportModalOpen(false);
      refreshAll();
      toastBus.emit({
        type: 'success',
        title: 'Problem Added',
        message: 'Saved to your DSA Vault.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Save Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.post('/dsa-vault/bulk-import', { rawText: bulkText });
      const { insertedCount, skippedDuplicates } = res.data?.data || {};
      setBulkText('');
      setImportModalOpen(false);
      refreshAll();
      toastBus.emit({
        type: 'success',
        title: 'Bulk Import Complete',
        message: `Added ${insertedCount ?? 0} problem(s) (${skippedDuplicates ?? 0} duplicate(s) skipped).`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Bulk Import Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetPotd = async (payload, label) => {
    try {
      await api.post('/dsa-vault/potd/assign', payload);
      refreshAll();
      toastBus.emit({
        type: 'success',
        title: "Today's POTD Updated",
        message: label || 'New Problem of the Day assigned.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'POTD Assignment Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleScheduleResolve = async (problem) => {
    try {
      const todayIST = getClientISTDateString();
      await api.post('/revisions', {
        topicTitle: `DSA: ${problem.title} (${problem.pattern})`,
        sourceType: 'dsa',
        sourceId: problem.id,
        frontText: `${problem.platform} • ${problem.difficulty} • ${problem.pattern}\n${problem.problemUrl || ''}`.trim(),
        backText:
          problem.approachNotes ||
          problem.notes ||
          `Time: ${problem.timeComplexity || 'N/A'} | Space: ${problem.spaceComplexity || 'N/A'}`,
        stage: 1,
        nextReviewDate: addClientISTDays(todayIST, 1),
      });
      await api.patch(`/dsa-vault/${problem.id}`, {
        needsResolve: true,
        status: 'needs_resolve',
      });
      refreshAll();
      toastBus.emit({
        type: 'success',
        title: 'Re-solve Scheduled',
        message: `"${problem.title}" added to Spaced Repetition.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Schedule Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/dsa-vault/${id}`);
      refreshAll();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const activeStudioProblem = studioTarget?.problem || potd?.problem || null;
  const activeStudioPotdId =
    studioTarget?.potdId ??
    (activeStudioProblem?.id === potd?.problem?.id ? potd?.potdId : null);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            DSA Vault & Pattern Mastery Studio
          </h1>
          <p className="text-sm text-[var(--dp-text-secondary)]">
            Curate your problem bank, crack 1 daily POTD in the built-in scratchpad, and master algorithmic patterns.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setImportModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add / Bulk Import Problems
        </button>
      </div>

      {/* Today's POTD Spotlight Banner */}
      {potd?.problem && (
        <TactileCard
          hoverLift={false}
          className={`p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            potd.isCompleted
              ? 'border-[#3B8266]/45 bg-[#3B8266]/[0.06]'
              : 'border-[#D99B42]/40'
          }`}
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[#D99B42]">
                <Sparkles className="w-3.5 h-3.5" />
                {potd.isCompleted
                  ? '✓ POTD Cracked Today'
                  : "Today's Locked POTD"}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full dp-card-alt text-[var(--dp-text)]">
                {potd.problem.platform}
              </span>
              <span
                className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-full ${
                  potd.problem.difficulty === 'Easy'
                    ? 'bg-[#3B8266]/20 text-[#52A683]'
                    : potd.problem.difficulty === 'Medium'
                      ? 'bg-[#D99B42]/20 text-[#D99B42]'
                      : 'bg-[#D46A5E]/20 text-[#D46A5E]'
                }`}
              >
                {potd.problem.difficulty}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#3B8266]/15 text-[#52A683]">
                {potd.problem.pattern}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#D99B42]/15 text-[#D99B42]">
                {REASON_LABELS[potd.sourceReason] || 'Daily Pick'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-[var(--dp-text)] truncate">
              {potd.problem.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleSetPotd(
                  { randomNew: true },
                  'Swapped in a random unsolved problem for today!'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              title="Swap today's POTD with another random problem"
            >
              <Shuffle className="w-3.5 h-3.5" /> Randomize
            </button>
            {potd.problem.problemUrl && (
              <a
                href={potd.problem.problemUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text)] hover:border-[#3B8266]/50"
              >
                Open Link <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() =>
                setDrawerState({
                  open: true,
                  problem: potd.problem,
                  potdId: potd.potdId,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              {potd.isCompleted ? 'Review Solution' : 'Solve POTD'}
            </button>
          </div>
        </TactileCard>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Bank Total', value: stats?.total ?? problems.length, color: 'text-[var(--dp-text)]' },
          { label: 'Solved', value: stats?.solved ?? 0, color: 'text-[#52A683]' },
          { label: 'Mastered', value: stats?.mastered ?? 0, color: 'text-[#52A683]' },
          { label: 'Unsolved', value: stats?.unsolved ?? 0, color: 'text-[#D99B42]' },
          { label: 'Needs Re-solve', value: stats?.needsResolve ?? 0, color: 'text-[#D46A5E]' },
        ].map((item) => (
          <div key={item.label} className="dp-card rounded-2xl p-4">
            <p className="text-xs text-[var(--dp-text-secondary)]">{item.label}</p>
            <p className={`text-2xl font-bold font-mono mt-1 ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* 3-Tab Studio Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 dp-card p-1.5 rounded-2xl w-fit max-w-full overflow-x-auto">
        {[
          { id: 'matrix', label: 'Pattern Mastery Matrix', icon: Grid2x2 },
          { id: 'bank', label: `Problem Bank (${problems.length})`, icon: ListChecks },
          { id: 'studio', label: 'Solve Studio', icon: Code2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#3B8266] text-white'
                  : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Pattern Mastery Matrix */}
      {activeTab === 'matrix' && (
        <div>
          {matrixLoading && matrix.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-44 rounded-2xl dp-card animate-pulse" />
              ))}
            </div>
          ) : matrix.length === 0 ? (
            <TactileCard hoverLift={false} className="p-12 text-center space-y-3">
              <Code2 className="w-8 h-8 text-[#52A683] mx-auto" />
              <p className="text-sm font-bold text-[var(--dp-text)]">
                Your DSA Problem Bank is empty
              </p>
              <p className="text-xs text-[var(--dp-text-secondary)] max-w-md mx-auto">
                Add problems manually or bulk-import your curated problem list to populate the Pattern Mastery Matrix.
              </p>
              <button
                type="button"
                onClick={() => {
                  setImportTab('bulk');
                  setImportModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Bulk Import Problems
              </button>
            </TactileCard>
          ) : (
            <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {matrix.map((row) => (
                <StaggerItem key={row.pattern}>
                  <TactileCard className="p-5 h-full flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPatternFilter(row.pattern);
                            setActiveTab('bank');
                          }}
                          className="text-left text-sm font-bold text-[var(--dp-text)] hover:text-[#52A683] transition-colors cursor-pointer"
                        >
                          {row.pattern}
                        </button>
                        <span className="text-xs font-mono font-bold text-[#52A683] shrink-0">
                          {row.masteryPercent}%
                        </span>
                      </div>

                      <AnimatedProgressBar percent={row.masteryPercent} />

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#3B8266]/15 text-[#52A683]">
                          E: {row.easyCount}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#D99B42]/15 text-[#D99B42]">
                          M: {row.mediumCount}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#D46A5E]/15 text-[#D46A5E]">
                          H: {row.hardCount}
                        </span>
                        {row.isStale && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-[#D99B42]/18 text-[#D99B42]">
                            <AlertTriangle className="w-2.5 h-2.5" /> Stale
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--dp-border)] flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-[var(--dp-text-secondary)]">
                        {row.masteredCount}/{row.totalProblems} mastered •{' '}
                        {row.unsolvedCount} left
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleSetPotd(
                            { pattern: row.pattern },
                            `Picked a "${row.pattern}" problem as today's POTD.`
                          )
                        }
                        className="text-[11px] font-semibold text-[#52A683] hover:underline shrink-0 cursor-pointer"
                      >
                        Set as Today&apos;s POTD
                      </button>
                    </div>
                  </TactileCard>
                </StaggerItem>
              ))}
            </StaggerContainer>
          )}
        </div>
      )}

      {/* TAB 2: Problem Bank & Filters */}
      {activeTab === 'bank' && (
        <div className="space-y-4">
          <div className="dp-card rounded-2xl p-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-[200px] px-3 py-2 rounded-xl dp-card-alt">
              <Search className="w-4 h-4 text-[#52A683]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, pattern, or approach notes..."
                className="flex-1 bg-transparent text-sm text-[var(--dp-text)] focus:outline-none"
              />
            </div>

            <select
              value={patternFilter}
              onChange={(e) => setPatternFilter(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)] w-full sm:w-auto sm:max-w-[200px]"
            >
              <option value="all">All Patterns</option>
              {patterns.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </select>

            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="all">All Platforms</option>
              {PLATFORMS.map((pl) => (
                <option key={pl} value={pl}>
                  {pl}
                </option>
              ))}
            </select>

            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="all">All Difficulties</option>
              {DIFFICULTIES.map((df) => (
                <option key={df} value={df}>
                  {df}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="all">All Statuses</option>
              <option value="unsolved">Unsolved</option>
              <option value="needs_resolve">Needs Re-solve</option>
              <option value="mastered">Mastered</option>
            </select>
          </div>

          {problemsLoading && problems.length === 0 ? (
            <div className="h-64 rounded-2xl dp-card animate-pulse" />
          ) : filteredProblems.length === 0 ? (
            <div className="dp-card rounded-2xl p-12 text-center text-sm text-[var(--dp-text-secondary)]">
              No problems match your current filters.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredProblems.map((p) => (
                <div
                  key={p.id}
                  className="dp-card rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-[#3B8266]/45 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full ${
                          p.difficulty === 'Easy'
                            ? 'bg-[#3B8266]/20 text-[#52A683]'
                            : p.difficulty === 'Medium'
                              ? 'bg-[#D99B42]/20 text-[#D99B42]'
                              : 'bg-[#D46A5E]/20 text-[#D46A5E]'
                        }`}
                      >
                        {p.difficulty}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded dp-card-alt text-[var(--dp-text-secondary)]">
                        {p.platform}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded dp-card-alt text-[#52A683]">
                        {p.pattern}
                      </span>
                      {p.masteryLevel === 3 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#3B8266]/20 text-[#52A683]">
                          <CheckCircle2 className="w-3 h-3" /> Mastered
                        </span>
                      )}
                      {(p.status === 'needs_resolve' || p.needsResolve) && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#D99B42]/18 text-[#D99B42]">
                          Needs Re-solve
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-sm sm:text-base font-bold text-[var(--dp-text)] break-words min-w-0">
                        {p.title}
                      </h3>
                      {p.problemUrl && (
                        <a
                          href={p.problemUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#52A683] hover:underline shrink-0"
                          title="Open problem link"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {(p.approachNotes || p.notes) && (
                      <p className="text-xs text-[var(--dp-text-secondary)] line-clamp-2 break-words">
                        {p.approachNotes || p.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setDrawerState({
                          open: true,
                          problem: p,
                          potdId: potd?.problem?.id === p.id ? potd.potdId : null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" /> Solve
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleSetPotd(
                          { problemId: p.id },
                          `Set "${p.title}" as today's POTD.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text-secondary)] hover:text-[#D99B42] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Set POTD
                    </button>

                    <button
                      type="button"
                      onClick={() => handleScheduleResolve(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl dp-card-alt text-xs font-medium text-[#52A683] cursor-pointer"
                      title="Schedule spaced re-solve"
                    >
                      <Repeat className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      className="p-2 rounded-xl dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                      aria-label="Delete problem"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Embedded Solve Studio */}
      {activeTab === 'studio' && (
        <div className="dp-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--dp-border)]">
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Solve Studio
            </h2>
            <select
              value={activeStudioProblem?.id || ''}
              onChange={(e) => {
                const found = problems.find((p) => p.id === e.target.value);
                if (found) {
                  setStudioTarget({
                    problem: found,
                    potdId: potd?.problem?.id === found.id ? potd.potdId : null,
                  });
                }
              }}
              className="px-3 py-1.5 rounded-xl dp-card-alt text-xs text-[var(--dp-text)] max-w-xs"
            >
              {problems.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.pattern})
                </option>
              ))}
            </select>
          </div>

          <SolveStudioEditor
            problem={activeStudioProblem}
            potdId={activeStudioPotdId}
            onSuccess={refreshAll}
          />
        </div>
      )}

      {/* Add / Bulk Import Modal */}
      <AnimatePresence>
        {importModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
            onClick={() => setImportModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="w-full max-w-2xl dp-card rounded-2xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-[var(--dp-border)] flex items-center justify-between">
                <h2 className="text-lg font-bold text-[var(--dp-text)]">
                  Add DSA Problems
                </h2>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-6 pt-3 border-b border-[var(--dp-border)] flex gap-2">
                <button
                  type="button"
                  onClick={() => setImportTab('single')}
                  className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer ${
                    importTab === 'single'
                      ? 'border-[#3B8266] text-[#52A683]'
                      : 'border-transparent text-[var(--dp-text-secondary)]'
                  }`}
                >
                  Single Problem
                </button>
                <button
                  type="button"
                  onClick={() => setImportTab('bulk')}
                  className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer ${
                    importTab === 'bulk'
                      ? 'border-[#3B8266] text-[#52A683]'
                      : 'border-transparent text-[var(--dp-text-secondary)]'
                  }`}
                >
                  Bulk Paste Importer
                </button>
              </div>

              <div className="p-6">
                {importTab === 'single' ? (
                  <form onSubmit={handleSingleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Problem title..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                      />
                      <select
                        value={platform}
                        onChange={(e) => setPlatform(e.target.value)}
                        className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                      >
                        {PLATFORMS.map((pl) => (
                          <option key={pl} value={pl}>
                            {pl}
                          </option>
                        ))}
                      </select>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value)}
                        className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                      >
                        {DIFFICULTIES.map((df) => (
                          <option key={df} value={df}>
                            {df}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={pattern}
                        onChange={(e) => setPattern(e.target.value)}
                        placeholder="Pattern (e.g. Sliding Window)"
                        className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                      />
                      <select
                        value={singleStatus}
                        onChange={(e) => setSingleStatus(e.target.value)}
                        className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                      >
                        <option value="unsolved">Unsolved (Queue for POTD)</option>
                        <option value="solved">Solved</option>
                        <option value="needs_resolve">Needs Re-solve</option>
                      </select>
                    </div>

                    <input
                      type="url"
                      value={problemUrl}
                      onChange={(e) => setProblemUrl(e.target.value)}
                      placeholder="https://leetcode.com/problems/..."
                      className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
                    />

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setImportModalOpen(false)}
                        className="px-4 py-2 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text-secondary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
                      >
                        {submitting ? 'Saving...' : 'Add Problem'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleBulkSubmit} className="space-y-4">
                    <p className="text-xs text-[var(--dp-text-secondary)]">
                      Paste one problem per line formatted as:{' '}
                      <code className="font-mono text-[#52A683]">
                        Title | Platform | Difficulty | Pattern | URL
                      </code>
                    </p>
                    <textarea
                      rows={9}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={
                        'Subarray Sum Equals K | LeetCode | Medium | Prefix Sum + Hashing | https://leetcode.com/problems/subarray-sum-equals-k/\nWatermelon | Codeforces | Easy | Math / Parity | https://codeforces.com/problemset/problem/4/A'
                      }
                      className="w-full p-3 rounded-xl dp-card-alt font-mono text-xs text-[var(--dp-text)]"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[#52A683]">
                        {parsedBulkPreview} valid line(s) detected
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setImportModalOpen(false)}
                          className="px-4 py-2 rounded-xl dp-card-alt text-xs font-medium text-[var(--dp-text-secondary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={parsedBulkPreview === 0 || submitting}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {submitting ? 'Importing...' : 'Import Problems'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Slide-Over Solve Studio Drawer */}
      <SolveProblemDrawer
        isOpen={drawerState.open}
        onClose={() =>
          setDrawerState({ open: false, problem: null, potdId: null })
        }
        problem={drawerState.problem}
        potdId={drawerState.potdId}
        onSuccess={refreshAll}
      />
    </div>
  );
}
