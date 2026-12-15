import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Layers,
  Play,
  Plus,
  Repeat,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import { getClientISTDateString } from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const STAGE_LABELS = {
  1: 'Stage 1 (1d)',
  2: 'Stage 2 (3d)',
  3: 'Stage 3 (7d)',
  4: 'Stage 4 (14d)',
  5: 'Stage 5 (30d)',
};

export default function RevisionPage() {
  const istDate = getClientISTDateString();
  const [tab, setTab] = useState('due'); // 'due' | 'upcoming' | 'all'
  const [sourceFilter, setSourceFilter] = useState('all');

  // Add card form
  const [showAdd, setShowAdd] = useState(false);
  const [topicTitle, setTopicTitle] = useState('');
  const [sourceType, setSourceType] = useState('vocab');
  const [frontText, setFrontText] = useState('');
  const [backText, setBackText] = useState('');

  // 2-Minute Flashcard Quick-Drill Mode
  const [drillOpen, setDrillOpen] = useState(false);
  const [drillQueue, setDrillQueue] = useState([]);
  const [drillIndex, setDrillIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [drillSecondsLeft, setDrillSecondsLeft] = useState(120);
  const cardStartedAtRef = useRef(Date.now());

  const { data: revisions = [], isLoading, refetch } = useSWRQuery(
    '/revisions',
    async () => (await api.get('/revisions')).data.data
  );

  const categorized = useMemo(() => {
    const filteredBySource =
      sourceFilter === 'all'
        ? revisions
        : revisions.filter((r) => r.sourceType === sourceFilter);

    const overdue = filteredBySource.filter((r) => r.nextReviewDate < istDate);
    const dueToday = filteredBySource.filter((r) => r.nextReviewDate === istDate);
    const upcoming = filteredBySource.filter((r) => r.nextReviewDate > istDate);

    return {
      overdue,
      dueToday,
      dueAll: [...overdue, ...dueToday],
      upcoming,
      all: filteredBySource,
    };
  }, [revisions, sourceFilter, istDate]);

  const handleReviewCard = useCallback(
    async (card, rating) => {
      const durationSeconds = Math.max(
        1,
        Math.round((Date.now() - cardStartedAtRef.current) / 1000)
      );
      try {
        await api.post(`/revisions/${card.id}/review`, {
          rating,
          durationSeconds,
        });
        refetch();
      } catch (err) {
        toastBus.emit({
          type: 'error',
          title: 'Review Failed',
          message: extractErrorMessage(err),
        });
      }
    },
    [refetch]
  );

  const startQuickDrill = () => {
    const queue = categorized.dueAll.length > 0 ? categorized.dueAll : categorized.all;
    if (queue.length === 0) {
      toastBus.emit({
        type: 'info',
        title: 'No Flashcards Ready',
        message: 'Add vocabulary or study cards first.',
      });
      return;
    }
    setDrillQueue(queue);
    setDrillIndex(0);
    setIsFlipped(false);
    setDrillSecondsLeft(120);
    cardStartedAtRef.current = Date.now();
    setDrillOpen(true);
  };

  // 2-minute drill countdown
  useEffect(() => {
    if (!drillOpen) return undefined;
    const interval = setInterval(() => {
      setDrillSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [drillOpen]);

  const handleDrillRate = useCallback(
    async (rating) => {
      const current = drillQueue[drillIndex];
      if (!current) return;
      await handleReviewCard(current, rating);

      if (drillIndex + 1 < drillQueue.length) {
        setDrillIndex((i) => i + 1);
        setIsFlipped(false);
        cardStartedAtRef.current = Date.now();
      } else {
        setDrillOpen(false);
        toastBus.emit({
          type: 'success',
          title: 'Quick Drill Complete!',
          message: `Reviewed ${drillQueue.length} flashcard(s).`,
        });
      }
    },
    [drillQueue, drillIndex, handleReviewCard]
  );

  // Keyboard shortcuts in Quick-Drill Mode: Space to flip, 1..4 to rate
  useEffect(() => {
    if (!drillOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.key === '1') {
        handleDrillRate('again');
      } else if (e.key === '2') {
        handleDrillRate('hard');
      } else if (e.key === '3') {
        handleDrillRate('good');
      } else if (e.key === '4') {
        handleDrillRate('easy');
      } else if (e.key === 'Escape') {
        setDrillOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drillOpen, handleDrillRate]);

  const handleCreateCard = async (e) => {
    e.preventDefault();
    if (!topicTitle.trim()) return;
    try {
      await api.post('/revisions', {
        topicTitle: topicTitle.trim(),
        sourceType,
        frontText: frontText.trim() || null,
        backText: backText.trim() || null,
        stage: 1,
        nextReviewDate: istDate,
      });
      setTopicTitle('');
      setFrontText('');
      setBackText('');
      setShowAdd(false);
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Card Created',
        message: 'Added to today’s due queue.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Create Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/revisions/${id}`);
      refetch();
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const visibleList =
    tab === 'due'
      ? categorized.dueAll
      : tab === 'upcoming'
        ? categorized.upcoming
        : categorized.all;

  const currentDrillCard = drillQueue[drillIndex];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            Spaced Repetition
          </h1>
          <p className="text-sm text-[var(--dp-text-secondary)]">
            5-stage retention intervals (1, 3, 7, 14, 30 days) for English–Telugu vocab, CS concepts, and DSA patterns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl dp-card text-sm font-medium text-[var(--dp-text)] hover:border-[#3B8266]/50 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#52A683]" /> Add Card
          </button>

          <button
            type="button"
            onClick={startQuickDrill}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D99B42] hover:opacity-90 text-[#0E1210] text-sm font-bold cursor-pointer"
          >
            <Play className="w-4 h-4" />
            2-Min Quick Drill ({categorized.dueAll.length})
          </button>
        </div>
      </div>

      {/* Summary Pills */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="dp-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[var(--dp-text-secondary)]">Overdue</p>
            <p className="text-2xl font-bold font-mono text-[#D46A5E]">
              {categorized.overdue.length}
            </p>
          </div>
          <Clock className="w-5 h-5 text-[#D46A5E]" />
        </div>
        <div className="dp-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[var(--dp-text-secondary)]">Due Today</p>
            <p className="text-2xl font-bold font-mono text-[#D99B42]">
              {categorized.dueToday.length}
            </p>
          </div>
          <Repeat className="w-5 h-5 text-[#D99B42]" />
        </div>
        <div className="dp-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[var(--dp-text-secondary)]">Upcoming</p>
            <p className="text-2xl font-bold font-mono text-[#52A683]">
              {categorized.upcoming.length}
            </p>
          </div>
          <Layers className="w-5 h-5 text-[#52A683]" />
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleCreateCard} className="dp-card rounded-2xl p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="Card title (e.g. Vocab: Pragmatic)"
              className="sm:col-span-2 px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            />
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            >
              <option value="vocab">English–Telugu Vocab</option>
              <option value="dsa">DSA Pattern</option>
              <option value="note">Concept Note</option>
              <option value="task">Roadmap Task</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <textarea
              rows={3}
              value={frontText}
              onChange={(e) => setFrontText(e.target.value)}
              placeholder="Front of flashcard (Word + Telugu meaning or prompt)..."
              className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            />
            <textarea
              rows={3}
              value={backText}
              onChange={(e) => setBackText(e.target.value)}
              placeholder="Back of flashcard (Example sentence or answer)..."
              className="px-3 py-2 rounded-xl dp-card-alt text-sm text-[var(--dp-text)]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#3B8266] text-white text-sm font-semibold cursor-pointer"
            >
              Create Flashcard
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 dp-card p-1 rounded-xl">
          {[
            { id: 'due', label: `Due & Overdue (${categorized.dueAll.length})` },
            { id: 'upcoming', label: `Upcoming (${categorized.upcoming.length})` },
            { id: 'all', label: `All (${categorized.all.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id
                  ? 'bg-[#3B8266] text-white'
                  : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 rounded-xl dp-card text-xs text-[var(--dp-text)]"
        >
          <option value="all">All Sources</option>
          <option value="vocab">Vocab (Telugu)</option>
          <option value="dsa">DSA</option>
          <option value="note">Notes</option>
          <option value="task">Tasks</option>
        </select>
      </div>

      {/* Cards List */}
      {isLoading && revisions.length === 0 ? (
        <div className="h-64 rounded-2xl dp-card animate-pulse" />
      ) : visibleList.length === 0 ? (
        <div className="dp-card rounded-2xl p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-[#52A683] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[var(--dp-text)]">
            {tab === 'due' ? 'All caught up for today!' : 'No flashcards found'}
          </p>
          <p className="text-xs text-[var(--dp-text-secondary)] mt-1">
            Add cards directly or send notes and DSA problems here for spaced review.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleList.map((item) => {
            const isOverdue = item.nextReviewDate < istDate;
            const isDue = item.nextReviewDate === istDate;

            return (
              <div key={item.id} className="dp-card rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded dp-card-alt text-[#52A683]">
                        {item.sourceType}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded dp-card-alt text-[var(--dp-text-secondary)]">
                        {STAGE_LABELS[item.stage] || `Stage ${item.stage}`}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                          isOverdue
                            ? 'bg-[#D46A5E]/20 text-[#D46A5E]'
                            : isDue
                              ? 'bg-[#D99B42]/20 text-[#D99B42]'
                              : 'dp-card-alt text-[var(--dp-text-secondary)]'
                        }`}
                      >
                        {isOverdue
                          ? `Overdue (${item.nextReviewDate})`
                          : isDue
                            ? 'Due Today'
                            : item.nextReviewDate}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--dp-text)]">
                      {item.topicTitle}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-1.5 text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {item.frontText && (
                  <p className="text-xs text-[var(--dp-text)] whitespace-pre-line dp-card-alt p-2.5 rounded-xl">
                    {item.frontText}
                  </p>
                )}

                {item.backText && (
                  <p className="text-xs text-[var(--dp-text-secondary)] whitespace-pre-line">
                    {item.backText}
                  </p>
                )}

                <div className="pt-2 flex flex-wrap items-center gap-1.5">
                  {[
                    { key: 'again', label: 'Again (1d)', cls: 'hover:border-[#D46A5E] text-[#D46A5E]' },
                    { key: 'hard', label: 'Hard', cls: 'hover:border-[#D99B42] text-[#D99B42]' },
                    { key: 'good', label: 'Good', cls: 'hover:border-[#3B8266] text-[#52A683]' },
                    { key: 'easy', label: 'Easy', cls: 'hover:border-[#52A683] text-[#52A683]' },
                  ].map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => handleReviewCard(item, btn.key)}
                      className={`px-2.5 py-1 rounded-lg dp-card-alt text-xs font-medium transition-colors cursor-pointer ${btn.cls}`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2-Minute Flashcard Quick-Drill Modal */}
      {drillOpen && currentDrillCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg dp-card rounded-3xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-[#D99B42]/20 text-[#D99B42] font-semibold">
                  {Math.floor(drillSecondsLeft / 60)}:
                  {String(drillSecondsLeft % 60).padStart(2, '0')} left
                </span>
                <span className="text-xs font-mono text-[var(--dp-text-secondary)]">
                  Card {drillIndex + 1} / {drillQueue.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrillOpen(false)}
                className="p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3D Flip Card */}
            <div
              className="perspective-1000 h-64 cursor-pointer"
              onClick={() => setIsFlipped((f) => !f)}
            >
              <div
                className={`relative w-full h-full transition-transform duration-500 transform-style-3d ${
                  isFlipped ? 'rotate-y-180' : ''
                }`}
              >
                {/* Front */}
                <div className="absolute inset-0 backface-hidden dp-card-alt rounded-2xl p-6 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs font-mono text-[#52A683]">
                    <span className="uppercase">{currentDrillCard.sourceType}</span>
                    <span>{STAGE_LABELS[currentDrillCard.stage]}</span>
                  </div>
                  <div className="text-center space-y-2 my-auto">
                    <h3 className="text-xl font-bold text-[var(--dp-text)]">
                      {currentDrillCard.topicTitle}
                    </h3>
                    {currentDrillCard.frontText && (
                      <p className="text-sm text-[var(--dp-text-secondary)] whitespace-pre-line">
                        {currentDrillCard.frontText}
                      </p>
                    )}
                  </div>
                  <p className="text-[11px] text-center text-[var(--dp-text-secondary)] flex items-center justify-center gap-1.5">
                    <RotateCw className="w-3.5 h-3.5" /> Click or press Space to flip
                  </p>
                </div>

                {/* Back */}
                <div className="absolute inset-0 backface-hidden rotate-y-180 dp-card-alt rounded-2xl p-6 flex flex-col justify-between border-[#3B8266]/50">
                  <span className="text-xs font-mono text-[#52A683]">
                    ANSWER / EXAMPLE
                  </span>
                  <div className="my-auto text-center space-y-3 overflow-y-auto max-h-40">
                    <p className="text-sm sm:text-base text-[var(--dp-text)] whitespace-pre-line leading-relaxed">
                      {currentDrillCard.backText ||
                        'No back text recorded. Rate your recall confidence below.'}
                    </p>
                  </div>
                  <p className="text-[11px] text-center text-[var(--dp-text-secondary)]">
                    Rate with keys 1–4
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handleDrillRate('again')}
                className="py-2.5 rounded-xl dp-card-alt border-[#D46A5E]/40 text-xs font-semibold text-[#D46A5E] hover:bg-[#D46A5E]/15 cursor-pointer"
              >
                1 • Again
              </button>
              <button
                type="button"
                onClick={() => handleDrillRate('hard')}
                className="py-2.5 rounded-xl dp-card-alt border-[#D99B42]/40 text-xs font-semibold text-[#D99B42] hover:bg-[#D99B42]/15 cursor-pointer"
              >
                2 • Hard
              </button>
              <button
                type="button"
                onClick={() => handleDrillRate('good')}
                className="py-2.5 rounded-xl dp-card-alt border-[#3B8266]/40 text-xs font-semibold text-[#52A683] hover:bg-[#3B8266]/15 cursor-pointer"
              >
                3 • Good
              </button>
              <button
                type="button"
                onClick={() => handleDrillRate('easy')}
                className="py-2.5 rounded-xl bg-[#3B8266] text-white text-xs font-semibold hover:bg-[#52A683] cursor-pointer"
              >
                4 • Easy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
