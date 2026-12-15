import { motion } from 'framer-motion';
import { CalendarArrowUp, Play, Timer } from 'lucide-react';
import { AnimatedCheckbox, EASE_OUT_EXPO } from './MotionPrimitives.jsx';

const TYPE_BADGE_STYLES = {
  code: 'bg-[#3B8266]/20 text-[#52A683] border-[#3B8266]/35',
  study: 'bg-[#3B8266]/15 text-[#52A683] border-[#3B8266]/30',
  practice: 'bg-[#D99B42]/18 text-[#D99B42] border-[#D99B42]/35',
  learn: 'bg-[#52A683]/15 text-[#7DB89E] border-[#52A683]/30',
  project: 'bg-[#D46A5E]/15 text-[#D46A5E] border-[#D46A5E]/35',
  vocab: 'bg-[#D99B42]/15 text-[#D99B42] border-[#D99B42]/30',
};

export default function TaskCheckupRow({
  task,
  onToggle,
  onPostpone = null,
  onFocus = null,
  isFocusing = false,
  subtitleMeta = null,
  showScheduledDate = false,
}) {
  const badgeStyle =
    TYPE_BADGE_STYLES[task.taskType] ||
    'dp-card text-[var(--dp-text-secondary)] border-[var(--dp-border)]';
  const minutes = task.estimatedMinutes || 20;
  const isCarriedForward = Boolean(task.isCarriedForward && !task.isCompleted);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
      onClick={() => onToggle(task)}
      className={`w-full flex items-start gap-3 p-3.5 rounded-xl dp-card-alt border transition-all text-left cursor-pointer ${
        isFocusing
          ? 'border-[#52A683]/70 bg-[#3B8266]/[0.08]'
          : 'border-[var(--dp-border)] hover:border-[#3B8266]/50'
      } ${task.isCompleted ? 'opacity-70' : ''}`}
    >
      <div className="pt-0.5">
        <AnimatedCheckbox
          size="sm"
          checked={task.isCompleted}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(task);
          }}
        />
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <p
            className={`text-sm font-semibold leading-snug break-words min-w-0 ${
              task.isCompleted
                ? 'line-through text-[var(--dp-text-secondary)]'
                : 'text-[var(--dp-text)]'
            }`}
          >
            {task.title}
          </p>

          <div className="flex items-center gap-1.5 shrink-0">
            {(showScheduledDate || subtitleMeta) && (
              <span className="text-[11px] font-mono text-[var(--dp-text-secondary)] mr-0.5">
                {subtitleMeta || task.scheduledDate}
              </span>
            )}
            {!task.isCompleted && onFocus && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFocus(task);
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  isFocusing
                    ? 'bg-[#3B8266]/25 text-[#52A683] border border-[#52A683]/45'
                    : 'dp-card text-[var(--dp-text-secondary)] hover:text-[#52A683] hover:border-[#3B8266]/50'
                }`}
                title="Start 25m Focus Session bound to this task"
              >
                {isFocusing ? (
                  <Timer className="w-3 h-3 animate-pulse" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                {isFocusing ? 'Focusing' : 'Focus'}
              </button>
            )}
            {!task.isCompleted && onPostpone && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPostpone(task);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md dp-card text-[11px] font-medium text-[var(--dp-text-secondary)] hover:text-[#D99B42] hover:border-[#D99B42]/45 transition-colors cursor-pointer"
                title="Postpone to tomorrow's IST learning queue"
              >
                <CalendarArrowUp className="w-3 h-3" />
                Postpone
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-[10px] font-mono font-semibold lowercase px-2 py-0.5 rounded-md border ${badgeStyle}`}
          >
            {task.taskType}
          </span>
          <span className="text-[11px] font-mono text-[var(--dp-text-secondary)]">
            {minutes}m
          </span>
          {isCarriedForward && (
            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[#D99B42]/18 text-[#D99B42] border border-[#D99B42]/35">
              Carried Forward
            </span>
          )}
        </div>

        {task.description && (
          <p className="text-xs text-[var(--dp-text-secondary)] leading-relaxed break-words">
            {task.description}
          </p>
        )}
      </div>
    </motion.div>
  );
}
