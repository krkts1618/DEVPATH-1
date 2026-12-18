import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Clock,
  Menu,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Sun,
  Timer,
} from 'lucide-react';
import { useQuickLog } from '../context/QuickLogContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useTimer } from '../context/TimerContext.jsx';

function formatClockSeconds(sec) {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getCurrentISTTimeLabel() {
  const shifted = new Date(Date.now() + 330 * 60 * 1000);
  const h = String(shifted.getUTCHours()).padStart(2, '0');
  const m = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m} IST`;
}

export default function TopHeader({ onOpenSidebar, onOpenCommandPalette }) {
  const navigate = useNavigate();
  const { openQuickLog } = useQuickLog();
  const { isDark, toggleTheme } = useTheme();
  const {
    timer,
    linkedTask,
    customTopic,
    remainingSeconds,
    isRunning,
    isPaused,
    pauseSession,
    resumeSession,
  } = useTimer();

  const activeFocusLabel = linkedTask?.title || customTopic || timer?.roadmapTitle || null;

  const [istClock, setIstClock] = useState(getCurrentISTTimeLabel);

  useEffect(() => {
    const id = setInterval(() => {
      setIstClock(getCurrentISTTimeLabel());
    }, 15000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="sticky top-0 z-30 h-16 dp-header-glass px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 flex-nowrap overflow-hidden">
      <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="lg:hidden p-2 rounded-xl dp-card text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] hover:border-[#3B8266]/50 transition-colors cursor-pointer shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <motion.button
          type="button"
          whileHover={{ scale: 1.008 }}
          whileTap={{ scale: 0.985 }}
          onClick={onOpenCommandPalette}
          aria-label="Search workspace (Ctrl+K)"
          className="flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-2 rounded-xl dp-card text-sm text-[var(--dp-text-secondary)] hover:border-[#3B8266]/55 hover:text-[var(--dp-text)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)] transition-colors cursor-pointer sm:w-full sm:max-w-md min-w-0 shrink sm:shrink"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 text-[#52A683] shrink-0" />
            <span className="hidden md:inline truncate">
              Search roadmaps, notes, DSA, or run action...
            </span>
            <span className="hidden sm:inline md:hidden truncate">
              Search workspace...
            </span>
          </span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-mono rounded dp-card-alt text-[var(--dp-text-secondary)] shrink-0">
            ⌘K
          </kbd>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => openQuickLog('dsa')}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          title="Quick Log DSA Problem, Note, or Personal Task"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Quick Log</span>
        </motion.button>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {(isRunning || isPaused) && (
          <div className="flex items-center gap-1 sm:gap-1.5 pl-2 sm:pl-2.5 pr-1 sm:pr-1.5 py-1 rounded-full bg-[#3B8266]/15 border border-[#3B8266]/40 text-[#52A683] max-w-[160px] sm:max-w-[260px] md:max-w-[320px]">
            <button
              type="button"
              onClick={() => navigate('/focus')}
              className="flex items-center gap-1 sm:gap-1.5 text-xs font-mono font-semibold hover:underline cursor-pointer min-w-0"
              title={activeFocusLabel ? `Focusing on: ${activeFocusLabel}` : 'Open Focus Timer'}
            >
              <Timer className={`w-3.5 h-3.5 shrink-0 ${isRunning ? 'animate-pulse' : ''}`} />
              <span className="shrink-0">{formatClockSeconds(remainingSeconds)}</span>
              {activeFocusLabel && (
                <span className="hidden sm:inline font-sans font-medium text-[11px] text-[var(--dp-text)] truncate max-w-[140px]">
                  • {activeFocusLabel}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => (isRunning ? pauseSession() : resumeSession())}
              className="p-1 rounded-full hover:bg-[#3B8266]/25 transition-colors cursor-pointer shrink-0"
              aria-label={isRunning ? 'Pause timer' : 'Resume timer'}
            >
              {isRunning ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
            </button>
          </div>
        )}

        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl dp-card text-xs font-mono text-[var(--dp-text-secondary)] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-[#52A683]" />
          <span>{istClock}</span>
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.92 }}
          onClick={toggleTheme}
          className="p-2 rounded-xl dp-card text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] hover:border-[#3B8266]/50 transition-colors cursor-pointer shrink-0"
          aria-label="Toggle color theme"
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </motion.button>
      </div>
    </header>
  );
}
