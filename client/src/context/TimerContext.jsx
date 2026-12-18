import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import ambientAudio, { AMBIENT_MODES } from '../lib/ambientAudio.js';
import api, { toastBus } from '../lib/api.js';

const TimerContext = createContext(null);
const TIMER_STORAGE_KEY = 'devpath_v2_timer_state';
const AMBIENT_STORAGE_KEY = 'devpath_v2_ambient_prefs';

const DEFAULT_TIMER_STATE = {
  sessionId: null,
  mode: 'pomodoro', // pomodoro, custom, stopwatch
  presetLabel: 'Pomodoro 25/5',
  phase: 'focus', // focus, break
  targetSeconds: 1500,
  breakSeconds: 300,
  accumulatedSeconds: 0,
  lastResumedAt: null,
  status: 'idle', // idle, active, paused
  roadmapId: null,
  roadmapTitle: null,
  linkedTask: null, // { id, title, roadmapId, roadmapTitle }
  customTopic: null,
};

function loadTimerState() {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return DEFAULT_TIMER_STATE;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_TIMER_STATE, ...parsed };
  } catch {
    return DEFAULT_TIMER_STATE;
  }
}

function saveTimerState(state) {
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

function loadAmbientPrefs() {
  try {
    const raw = localStorage.getItem(AMBIENT_STORAGE_KEY);
    if (!raw) return { mode: 'off', volume: 0.45 };
    const parsed = JSON.parse(raw);
    const validMode = AMBIENT_MODES.some((m) => m.id === parsed.mode)
      ? parsed.mode
      : 'off';
    const vol = Math.max(0, Math.min(1, Number(parsed.volume ?? 0.45)));
    return { mode: validMode, volume: vol };
  } catch {
    return { mode: 'off', volume: 0.45 };
  }
}

function saveAmbientPrefs(prefs) {
  try {
    localStorage.setItem(AMBIENT_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5 soft harmonic bell

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 1.45);
    });
  } catch {
    // Audio playback may be blocked if no user gesture occurred
  }
}

function computeElapsedSeconds(state) {
  if (!state) return 0;
  let total = state.accumulatedSeconds || 0;
  if (state.status === 'active' && state.lastResumedAt) {
    total += Math.max(0, Math.floor((Date.now() - state.lastResumedAt) / 1000));
  }
  return total;
}

export function TimerProvider({ children }) {
  const [timer, setTimer] = useState(loadTimerState);
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    computeElapsedSeconds(loadTimerState())
  );
  const [ambientPrefs, setAmbientPrefs] = useState(loadAmbientPrefs);
  const [lastCompletedTask, setLastCompletedTask] = useState(null);
  const completingRef = useRef(false);

  const persist = useCallback((nextState) => {
    setTimer(nextState);
    saveTimerState(nextState);
    setElapsedSeconds(computeElapsedSeconds(nextState));
  }, []);

  const setAmbientMode = useCallback(
    (nextMode) => {
      const normalized = AMBIENT_MODES.some((m) => m.id === nextMode)
        ? nextMode
        : 'off';
      setAmbientPrefs((prev) => {
        const next = { ...prev, mode: normalized };
        saveAmbientPrefs(next);
        ambientAudio.setVolume(next.volume);
        if (normalized === 'off') {
          ambientAudio.stop();
        } else {
          ambientAudio.setMode(normalized);
        }
        return next;
      });
    },
    []
  );

  const setAmbientVolume = useCallback((nextVol) => {
    const clamped = Math.max(0, Math.min(1, Number(nextVol) || 0));
    setAmbientPrefs((prev) => {
      const next = { ...prev, volume: clamped };
      saveAmbientPrefs(next);
      ambientAudio.setVolume(clamped);
      return next;
    });
  }, []);

  const dismissCompletedTaskPrompt = useCallback(() => {
    setLastCompletedTask(null);
  }, []);

  // Rehydrate from active server session if local state is idle
  useEffect(() => {
    let mounted = true;
    async function syncActiveFromServer() {
      try {
        const res = await api.get('/focus/active');
        const active = res.data?.data;
        if (!mounted || !active) return;

        const current = loadTimerState();
        if (current.sessionId === active.id) return;

        if (current.status === 'idle') {
          const startedMs = new Date(active.startedAt).getTime();
          const serverAccum = active.durationSeconds || 0;
          const isRunning = active.status === 'active';
          const linkedTask =
            active.taskId && active.taskTitle
              ? {
                  id: active.taskId,
                  title: active.taskTitle,
                  roadmapId: active.roadmapId || null,
                  roadmapTitle: active.roadmap?.title || null,
                }
              : null;

          persist({
            sessionId: active.id,
            mode: active.mode,
            presetLabel:
              active.mode === 'stopwatch'
                ? 'Stopwatch'
                : active.targetSeconds === 3000
                  ? 'Deep Focus 50/10'
                  : 'Pomodoro 25/5',
            phase: 'focus',
            targetSeconds: active.targetSeconds || 1500,
            breakSeconds: active.targetSeconds === 3000 ? 600 : 300,
            accumulatedSeconds: serverAccum,
            lastResumedAt: isRunning ? Math.max(startedMs, Date.now() - 1000) : null,
            status: active.status,
            roadmapId: active.roadmapId || null,
            roadmapTitle: active.roadmap?.title || null,
            linkedTask,
            customTopic: active.customTopic || null,
          });
        }
      } catch {
        // Ignore offline/initial startup failures
      }
    }

    syncActiveFromServer();
    return () => {
      mounted = false;
    };
  }, [persist]);

  const completeSession = useCallback(
    async (reason = 'completed') => {
      if (completingRef.current) return;
      completingRef.current = true;

      try {
        ambientAudio.stop();

        const finalElapsed = computeElapsedSeconds(timer);
        if (timer.phase === 'focus') {
          await api
            .post('/focus/complete', {
              sessionId: timer.sessionId || null,
              mode: timer.mode,
              targetSeconds: timer.targetSeconds,
              durationSeconds: finalElapsed,
              roadmapId: timer.roadmapId || timer.linkedTask?.roadmapId || null,
              taskId: timer.linkedTask?.id || null,
              taskTitle: timer.linkedTask?.title || null,
              customTopic: timer.customTopic?.trim() || null,
            })
            .catch(() => null);
        }

        playGentleChime();

        if (timer.phase === 'focus' && timer.linkedTask?.id) {
          setLastCompletedTask({
            ...timer.linkedTask,
            completedAt: Date.now(),
          });
        }

        if (reason === 'auto') {
          const focusSubject =
            timer.linkedTask?.title || timer.customTopic?.trim() || timer.roadmapTitle;
          toastBus.emit({
            type: 'success',
            title:
              timer.phase === 'focus'
                ? 'Focus Session Complete!'
                : 'Break Complete!',
            message:
              timer.phase === 'focus'
                ? `${Math.round(finalElapsed / 60)} min logged${focusSubject ? ` for "${focusSubject}"` : ''}. Take a breather.`
                : 'Ready for your next focus block.',
          });

          if (
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification('DevPath Focus Timer', {
              body:
                timer.phase === 'focus'
                  ? 'Focus session complete! Time for a break.'
                  : 'Break finished! Ready to resume learning.',
            });
          }
        }

        // If Pomodoro focus ended automatically, offer/reset cleanly to break
        if (
          reason === 'auto' &&
          timer.mode === 'pomodoro' &&
          timer.phase === 'focus' &&
          timer.breakSeconds > 0
        ) {
          persist({
            ...DEFAULT_TIMER_STATE,
            mode: 'pomodoro',
            presetLabel: `${Math.round(timer.breakSeconds / 60)}m Break`,
            phase: 'break',
            targetSeconds: timer.breakSeconds,
            breakSeconds: timer.breakSeconds,
            status: 'paused',
            roadmapId: timer.roadmapId,
            roadmapTitle: timer.roadmapTitle,
            linkedTask: timer.linkedTask,
            customTopic: timer.customTopic || null,
          });
        } else {
          persist({
            ...DEFAULT_TIMER_STATE,
            mode: timer.mode,
            presetLabel: timer.presetLabel,
            targetSeconds: timer.targetSeconds,
            breakSeconds: timer.breakSeconds,
            roadmapId: timer.roadmapId,
            roadmapTitle: timer.roadmapTitle,
            linkedTask: timer.linkedTask,
            customTopic: timer.customTopic || null,
          });
        }
      } finally {
        completingRef.current = false;
      }
    },
    [timer, persist]
  );

  // Wall-clock tick interval
  useEffect(() => {
    if (timer.status !== 'active') {
      setElapsedSeconds(computeElapsedSeconds(timer));
      return undefined;
    }

    const tick = () => {
      const nextElapsed = computeElapsedSeconds(timer);
      setElapsedSeconds(nextElapsed);

      if (
        timer.mode !== 'stopwatch' &&
        timer.targetSeconds > 0 &&
        nextElapsed >= timer.targetSeconds
      ) {
        completeSession('auto');
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timer, completeSession]);

  const startSession = useCallback(
    async ({
      mode = 'pomodoro',
      targetSeconds = 1500,
      breakSeconds = 300,
      presetLabel = 'Pomodoro 25/5',
      roadmapId = null,
      roadmapTitle = null,
      linkedTask = null,
      customTopic = null,
      phase = 'focus',
    } = {}) => {
      const effectiveRoadmapId = roadmapId || linkedTask?.roadmapId || null;
      const effectiveRoadmapTitle = roadmapTitle || linkedTask?.roadmapTitle || null;
      const normalizedCustomTopic =
        typeof customTopic === 'string'
          ? customTopic.trim().slice(0, 120) || null
          : null;

      let sessionId = null;
      if (phase === 'focus') {
        try {
          const res = await api.post('/focus/start', {
            mode,
            targetSeconds: mode === 'stopwatch' ? 3600 : targetSeconds,
            roadmapId: effectiveRoadmapId,
            taskId: linkedTask?.id || null,
            taskTitle: linkedTask?.title || null,
            customTopic: normalizedCustomTopic,
          });
          sessionId = res.data?.data?.id || null;
        } catch {
          // Allow timer to still start locally even if server rejects
        }

        if (ambientPrefs.mode !== 'off') {
          ambientAudio.setVolume(ambientPrefs.volume);
          ambientAudio.setMode(ambientPrefs.mode);
        }
      }

      setLastCompletedTask(null);

      persist({
        sessionId,
        mode,
        presetLabel,
        phase,
        targetSeconds,
        breakSeconds,
        accumulatedSeconds: 0,
        lastResumedAt: Date.now(),
        status: 'active',
        roadmapId: effectiveRoadmapId,
        roadmapTitle: effectiveRoadmapTitle,
        linkedTask: linkedTask || null,
        customTopic: normalizedCustomTopic,
      });
    },
    [persist, ambientPrefs]
  );

  const startTaskFocus = useCallback(
    async (task, minutes = 25) => {
      if (!task) return;
      const normalizedTask = {
        id: task.id,
        title: task.title,
        roadmapId: task.roadmapId || null,
        roadmapTitle: task.roadmapTitle || null,
      };

      await startSession({
        mode: 'pomodoro',
        targetSeconds: Math.max(1, minutes) * 60,
        breakSeconds: 300,
        presetLabel: minutes === 50 ? 'Deep Focus 50/10' : 'Pomodoro 25/5',
        roadmapId: normalizedTask.roadmapId,
        roadmapTitle: normalizedTask.roadmapTitle,
        linkedTask: normalizedTask,
        customTopic: null,
        phase: 'focus',
      });

      toastBus.emit({
        type: 'info',
        title: `${minutes}m Focus Started`,
        message: normalizedTask.title,
      });
    },
    [startSession]
  );

  const pauseSession = useCallback(async () => {
    ambientAudio.stop();

    const currentElapsed = computeElapsedSeconds(timer);
    if (timer.sessionId && timer.phase === 'focus') {
      api
        .patch(`/focus/sessions/${timer.sessionId}`, {
          status: 'paused',
          durationSeconds: currentElapsed,
        })
        .catch(() => null);
    }

    persist({
      ...timer,
      accumulatedSeconds: currentElapsed,
      lastResumedAt: null,
      status: 'paused',
    });
  }, [timer, persist]);

  const resumeSession = useCallback(async () => {
    if (timer.status === 'idle') {
      return startSession({
        mode: timer.mode,
        targetSeconds: timer.targetSeconds,
        breakSeconds: timer.breakSeconds,
        presetLabel: timer.presetLabel,
        roadmapId: timer.roadmapId,
        roadmapTitle: timer.roadmapTitle,
        linkedTask: timer.linkedTask,
        customTopic: timer.customTopic || null,
        phase: timer.phase,
      });
    }

    if (timer.sessionId && timer.phase === 'focus') {
      api
        .patch(`/focus/sessions/${timer.sessionId}`, {
          status: 'active',
        })
        .catch(() => null);
    }

    if (timer.phase === 'focus' && ambientPrefs.mode !== 'off') {
      ambientAudio.setVolume(ambientPrefs.volume);
      ambientAudio.setMode(ambientPrefs.mode);
    }

    persist({
      ...timer,
      lastResumedAt: Date.now(),
      status: 'active',
    });
    return undefined;
  }, [timer, persist, startSession, ambientPrefs]);

  const resetSession = useCallback(async () => {
    ambientAudio.stop();

    if (timer.sessionId && timer.phase === 'focus') {
      api.delete(`/focus/sessions/${timer.sessionId}`).catch(() => null);
    }
    persist({
      ...DEFAULT_TIMER_STATE,
      mode: timer.mode,
      presetLabel: timer.presetLabel,
      targetSeconds: timer.targetSeconds,
      breakSeconds: timer.breakSeconds,
      roadmapId: timer.roadmapId,
      roadmapTitle: timer.roadmapTitle,
      linkedTask: timer.linkedTask,
      customTopic: timer.customTopic || null,
    });
  }, [timer, persist]);

  const configurePreset = useCallback(
    ({
      mode,
      targetSeconds,
      breakSeconds,
      presetLabel,
      roadmapId,
      roadmapTitle,
      linkedTask,
      customTopic,
    }) => {
      if (timer.status !== 'idle') return;
      persist({
        ...DEFAULT_TIMER_STATE,
        mode: mode ?? timer.mode,
        targetSeconds: targetSeconds ?? timer.targetSeconds,
        breakSeconds: breakSeconds ?? timer.breakSeconds,
        presetLabel: presetLabel ?? timer.presetLabel,
        roadmapId: roadmapId !== undefined ? roadmapId : timer.roadmapId,
        roadmapTitle: roadmapTitle !== undefined ? roadmapTitle : timer.roadmapTitle,
        linkedTask: linkedTask !== undefined ? linkedTask : timer.linkedTask,
        customTopic:
          customTopic !== undefined
            ? typeof customTopic === 'string'
              ? customTopic.slice(0, 120) || null
              : null
            : timer.customTopic,
      });
    },
    [timer, persist]
  );

  const remainingSeconds =
    timer.mode === 'stopwatch'
      ? elapsedSeconds
      : Math.max(0, timer.targetSeconds - elapsedSeconds);

  const progressPercent =
    timer.mode === 'stopwatch' || timer.targetSeconds <= 0
      ? 0
      : Math.min(100, (elapsedSeconds / timer.targetSeconds) * 100);

  return (
    <TimerContext.Provider
      value={{
        timer,
        linkedTask: timer.linkedTask,
        customTopic: timer.customTopic || null,
        ambientMode: ambientPrefs.mode,
        ambientVolume: ambientPrefs.volume,
        lastCompletedTask,
        elapsedSeconds,
        remainingSeconds,
        progressPercent,
        isRunning: timer.status === 'active',
        isPaused: timer.status === 'paused',
        startSession,
        startTaskFocus,
        pauseSession,
        resumeSession,
        resetSession,
        completeSession,
        configurePreset,
        setAmbientMode,
        setAmbientVolume,
        dismissCompletedTaskPrompt,
        playGentleChime,
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}

export function useTimer() {
  const ctx = useContext(TimerContext);
  if (!ctx) {
    throw new Error('useTimer must be used within TimerProvider');
  }
  return ctx;
}
