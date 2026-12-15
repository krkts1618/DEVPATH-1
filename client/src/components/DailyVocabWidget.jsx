import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  ChevronDown,
  Languages,
  Plus,
} from 'lucide-react';
import { EASE_OUT_EXPO } from './MotionPrimitives.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import { getClientISTDateString } from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

export default function DailyVocabWidget() {
  const istDate = getClientISTDateString();
  const [expandedId, setExpandedId] = useState(null);
  const [queuingId, setQueuingId] = useState(null);

  const { data, isLoading, mutate, refetch } = useSWRQuery(
    `/workspace/daily-vocab?date=${istDate}`,
    async () => (await api.get('/workspace/daily-vocab')).data.data
  );

  const words = data?.words || [];

  const handleQueueFlashcard = async (e, word) => {
    e.stopPropagation();
    if (word.isQueued || queuingId === word.id) return;

    const prev = data;
    setQueuingId(word.id);

    mutate((curr) =>
      curr
        ? {
            ...curr,
            words: (curr.words || []).map((w) =>
              w.id === word.id ? { ...w, isQueued: true } : w
            ),
          }
        : curr
    );

    try {
      await api.post(`/workspace/daily-vocab/${word.id}/queue`, {});
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Queued for Revision',
        message: `"${word.word}" added as a Stage 1 English–Telugu flashcard.`,
      });
    } catch (err) {
      mutate(prev);
      toastBus.emit({
        type: 'error',
        title: 'Queue Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setQueuingId(null);
    }
  };

  return (
    <div className="dp-card rounded-2xl p-5 space-y-3.5 border border-[var(--dp-border)] dark:border-[#1E2622] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#3B8266]/18 flex items-center justify-center text-[#52A683] shrink-0">
            <Languages className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--dp-text)] truncate">
              Daily English–Telugu Vocab (5 Words)
            </h2>
            <p className="text-[11px] text-[var(--dp-text-secondary)]">
              Tap a word to reveal Telugu meaning &amp; practice active recall
            </p>
          </div>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full dp-card-alt text-[#52A683] shrink-0">
          {words.filter((w) => w.isQueued).length}/{words.length} queued
        </span>
      </div>

      {isLoading && !data ? (
        <div className="space-y-2 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-11 rounded-xl dp-card-alt" />
          ))}
        </div>
      ) : words.length === 0 ? (
        <div className="p-4 rounded-xl dp-card-alt text-center text-xs text-[var(--dp-text-secondary)] space-y-1">
          <BookOpen className="w-4 h-4 mx-auto text-[#52A683] opacity-75" />
          <p>No vocabulary words seeded yet. Run <code className="font-mono">npm run db:seed</code> to load 30 words.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {words.map((item) => {
            const isExpanded = expandedId === item.id;
            return (
              <div
                key={item.id}
                onClick={() => setExpandedId(isExpanded ? null : item.id)}
                className={`rounded-xl dp-card-alt border transition-colors cursor-pointer ${
                  isExpanded
                    ? 'border-[#3B8266]/55 bg-[#3B8266]/[0.05]'
                    : 'border-[var(--dp-border)] hover:border-[#3B8266]/45'
                }`}
              >
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[var(--dp-text-secondary)] transition-transform shrink-0 ${
                        isExpanded ? 'rotate-180 text-[#52A683]' : ''
                      }`}
                    />
                    <span className="text-sm font-semibold text-[var(--dp-text)] truncate">
                      {item.word}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded dp-card text-[var(--dp-text-secondary)] shrink-0">
                      {item.partOfSpeech}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={item.isQueued || queuingId === item.id}
                    onClick={(e) => handleQueueFlashcard(e, item)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors shrink-0 ${
                      item.isQueued
                        ? 'bg-[#3B8266]/20 text-[#52A683] border border-[#3B8266]/35 cursor-default'
                        : 'dp-card border border-[var(--dp-border)] text-[var(--dp-text)] hover:border-[#3B8266]/55 hover:text-[#52A683] cursor-pointer'
                    }`}
                  >
                    {item.isQueued ? (
                      <>
                        <Check className="w-3 h-3" /> Queued
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" /> Flashcard
                      </>
                    )}
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="overflow-hidden"
                    >
                      <div className="px-3.5 pb-3 pt-1.5 border-t border-[var(--dp-border)] space-y-1.5 text-xs">
                        <p className="font-semibold text-[#D99B42]">
                          {item.teluguMeaning}
                        </p>
                        <p className="text-[var(--dp-text)] leading-relaxed">
                          {item.englishDefinition}
                        </p>
                        <p className="text-[11px] italic text-[var(--dp-text-secondary)] leading-relaxed">
                          &ldquo;{item.exampleSentence}&rdquo;
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
