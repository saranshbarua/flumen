import { create } from 'zustand';
import { TimerEngine, TimerState } from '../core/timerEngine';
import { SessionManager, SessionState, SessionConfig } from '../core/sessionManager';
import { NativeBridge } from '../services/nativeBridge';
import {
  BREAK_START_VOLUME_MULTIPLIER,
  FOCUS_START_VOLUME_MULTIPLIER,
  clampVolume,
  isPopoverVisible,
  playSound,
} from '../services/sound';
import { useTaskStore } from './taskStore';
import { useStatsStore } from './statsStore';

export type TimerActionSource = 'manual' | 'autoPilot' | 'agent';

const LOG_INTERVAL_SECONDS = 60; 

const DEFAULT_CONFIG: SessionConfig = {
  focusDuration: 25 * 60,
  shortBreakDuration: 5 * 60,
  longBreakDuration: 15 * 60,
  sessionsUntilLongBreak: 4,
  autoStartFocus: false,
  autoStartBreaks: false,
  soundEnabled: true,
  soundVolume: 1,
  globalHotKeyEnabled: false,
};

const getYesterdayString = (today: string): string => {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().split('T')[0];
};

const MESSAGES = {
  focus: [
    "Mission Accomplished! You crushed that focus session. Time to breathe.",
    "Deep work complete! Your brain earned a well-deserved break.",
    "Focus session over. Look away from the screen and stretch!",
  ],
  shortBreak: [
    "Break's over! Ready for another round of productivity?",
    "Fresh and recharged? Let's dive back in.",
    "Time to focus again. You've got this!",
  ],
  longBreak: [
    "The big recharge is complete. You're ready for anything now!",
    "Long break finished. Let's make this next cycle the best one yet.",
    "Ready to go? Your next focus session starts now.",
  ],
};

const getRandomMessage = (type: keyof typeof MESSAGES) => {
  const options = MESSAGES[type];
  return options[Math.floor(Math.random() * options.length)];
};

interface PomodoroStore {
  // Timer State
  timer: TimerState;
  
  // Session State
  session: SessionState;
  
  // Config & Metadata
  config: SessionConfig;
  dailyGoal: number;
  taskName: string;
  lockedTaskContext: { id: string, title: string, tag?: string, projectId?: string, estimatedPomos: number, snapshotFocusDuration: number } | null;
  lastLoggedSeconds: number; // Seconds remaining at last log
  lastFocusDate: string | null; // YYYY-MM-DD of most recent completed focus session
  lastStreakSoundDate: string | null; // YYYY-MM-DD when streak cue last played

  // Actions
  startTimer: (startTime?: number, options?: { source?: TimerActionSource }) => void;
  pauseTimer: (options?: { source?: TimerActionSource }) => void;
  resetTimer: () => void;
  tick: () => void;
  setTaskName: (name: string) => void;
  completeSession: (overflowMs?: number, options?: { skipped?: boolean; source?: TimerActionSource }) => void;
  skipTimer: (options?: { source?: TimerActionSource }) => void;
  updateConfig: (config: Partial<SessionConfig>) => void;
  
  // Recovery Action
  hydrate: (saved: Partial<PomodoroStore>) => void;
}

/**
 * Centralized state management for the Pomodoro application.
 * Connects the pure logic engines (TimerEngine, SessionManager) to the React UI.
 */
export const usePomodoroStore = create<PomodoroStore>((set, get) => ({
  timer: TimerEngine.reset(DEFAULT_CONFIG.focusDuration),
  session: {
    type: 'focus',
    focusInCycleCount: 0,
    totalFocusCompleted: 0,
    lastCompletedDate: SessionManager.getTodayString(),
  },
  config: DEFAULT_CONFIG,
  dailyGoal: 8,
  taskName: '',
  lockedTaskContext: null,
  lastLoggedSeconds: DEFAULT_CONFIG.focusDuration,
  lastFocusDate: null,
  lastStreakSoundDate: null,

  startTimer: (startTime: number = Date.now(), options?: { source?: TimerActionSource }) => {
    const { session, timer: prevTimer, config } = get();
    const source = options?.source ?? 'manual';

    if (source === 'manual') {
      if (prevTimer.status === 'paused') {
        playSound('play', config);
      } else if (prevTimer.status === 'idle') {
        const multiplier =
          session.type === 'focus'
            ? FOCUS_START_VOLUME_MULTIPLIER
            : BREAK_START_VOLUME_MULTIPLIER;
        playSound('start', config, multiplier);
      }
    }
    
    // Expert Fix: Lock in the current task metadata when a focus session starts
    if (session.type === 'focus') {
      const { tasks, activeTaskId } = useTaskStore.getState();
      const activeTask = tasks.find(t => t.id === activeTaskId);
      if (activeTask) {
        set({ lockedTaskContext: { 
          id: activeTask.id, 
          title: activeTask.title, 
          tag: activeTask.tag,
          projectId: activeTask.projectId,
          estimatedPomos: activeTask.estimatedPomos,
          snapshotFocusDuration: config.focusDuration
        }});
      }
    }

    set((state) => ({
      timer: TimerEngine.start(state.timer, startTime),
    }));
    NativeBridge.startTimerActivity();
    
    // Start native countdown hand-off
    const { timer } = get();
    const endTime = startTime + (timer.remainingSeconds * 1000);
    NativeBridge.startNativeTimer(endTime);
  },

  pauseTimer: (options?: { source?: TimerActionSource }) => {
    const { timer, lastLoggedSeconds, session, config } = get();
    const source = options?.source ?? 'manual';
    if (timer.status === 'running' && source !== 'agent' && !isPopoverVisible()) {
      playSound('pause', config);
    }
    const now = Date.now();
    const nextTimer = TimerEngine.pause(timer, now);
    NativeBridge.endTimerActivity();
    NativeBridge.stopNativeTimer();

    // Log time on pause during focus
    if (session.type === 'focus') {
      const elapsedSinceLastLog = lastLoggedSeconds - nextTimer.remainingSeconds;
      if (elapsedSinceLastLog > 0) {
        let context = get().lockedTaskContext;
        if (!context) {
          const { tasks, activeTaskId } = useTaskStore.getState();
          const { config } = get();
          const activeTask = tasks.find(t => t.id === activeTaskId);
          if (activeTask) {
            context = { 
              id: activeTask.id, 
              title: activeTask.title, 
              tag: activeTask.tag,
              projectId: activeTask.projectId,
              estimatedPomos: activeTask.estimatedPomos,
              snapshotFocusDuration: config.focusDuration
            };
            set({ lockedTaskContext: context });
          }
        }

        useStatsStore.getState().logActivity(
          elapsedSinceLastLog, 
          context?.id || null, 
          context?.title || null,
          context?.tag || null,
          false,
          context?.projectId,
          context?.estimatedPomos,
          context?.snapshotFocusDuration,
          {
            startedAt: now - elapsedSinceLastLog * 1000,
            endedAt: now,
          }
        );
      }
    }

    set({ 
      timer: nextTimer,
      lastLoggedSeconds: nextTimer.remainingSeconds
    });
  },

  resetTimer: () => {
    const { session, config } = get();
    let duration = config.focusDuration;
    if (session.type === 'shortBreak') duration = config.shortBreakDuration;
    if (session.type === 'longBreak') duration = config.longBreakDuration;
    
    set({
      timer: TimerEngine.reset(duration),
      lastLoggedSeconds: duration,
      lockedTaskContext: null, // Clear context on reset
    });
    NativeBridge.stopNativeTimer();
  },

  tick: () => {
    const { timer, lastLoggedSeconds, session } = get();
    if (timer.status !== 'running') return;

    const now = Date.now();
    const { state: nextTimer, overflowMs } = TimerEngine.tickWithOverflow(timer, now);
    
    if (nextTimer === timer) return;

        // Log stats if 60 seconds have passed during a focus session
    if (session.type === 'focus') {
      const elapsedSinceLastLog = lastLoggedSeconds - nextTimer.remainingSeconds;
      if (elapsedSinceLastLog >= LOG_INTERVAL_SECONDS) {
        // Dynamic Context: Always try to get the latest task if context is missing
        let context = get().lockedTaskContext;
        if (!context) {
          const { tasks, activeTaskId } = useTaskStore.getState();
          const { config } = get();
          const activeTask = tasks.find(t => t.id === activeTaskId);
          if (activeTask) {
            context = { 
              id: activeTask.id, 
              title: activeTask.title, 
              tag: activeTask.tag,
              projectId: activeTask.projectId,
              estimatedPomos: activeTask.estimatedPomos,
              snapshotFocusDuration: config.focusDuration
            };
            set({ lockedTaskContext: context });
          }
        }

        useStatsStore.getState().logActivity(
          elapsedSinceLastLog, 
          context?.id || null, 
          context?.title || null,
          context?.tag || null,
          false,
          context?.projectId,
          context?.estimatedPomos,
          context?.snapshotFocusDuration,
          {
            startedAt: now - elapsedSinceLastLog * 1000,
            endedAt: now,
          }
        );
        
        set({ lastLoggedSeconds: nextTimer.remainingSeconds });
      }
    }

    if (nextTimer.status === 'completed') {
      get().completeSession(overflowMs);
    } else {
      set({ timer: nextTimer });
    }
  },

  setTaskName: (name: string) => set({ taskName: name }),

  /**
   * Manually skips the current timer and moves to the next session.
   */
  skipTimer: (options?: { source?: TimerActionSource }) => {
    get().completeSession(0, { skipped: true, source: options?.source });
  },

  updateConfig: (newConfig: Partial<SessionConfig>) => {
    const sanitized: Partial<SessionConfig> = { ...newConfig };
    if (typeof sanitized.soundVolume === 'number') {
      sanitized.soundVolume = clampVolume(sanitized.soundVolume);
    }
    set((state) => ({
      config: { ...state.config, ...sanitized },
    }));
    const current = get();
    if (current.timer.status === 'idle') {
      current.resetTimer();
    }
  },

  completeSession: (overflowMs: number = 0, options?: { skipped?: boolean; source?: TimerActionSource }) => {
    const { session, config, lastFocusDate, lastStreakSoundDate } = get();
    const currentType = session.type;
    const skipped = options?.skipped === true;
    const source = options?.source ?? 'manual';
    const today = SessionManager.getTodayString();

    let extendedStreakToday = false;
    if (currentType === 'focus' && !skipped) {
      const alreadyPlayedStreakToday = lastStreakSoundDate === today;
      const alreadyCompletedToday = session.lastCompletedDate === today && session.totalFocusCompleted > 0;
      if (!alreadyPlayedStreakToday && !alreadyCompletedToday) {
        const yesterday = getYesterdayString(today);
        const statsState = useStatsStore.getState();
        const hadYesterdayActivity =
          lastFocusDate === yesterday ||
          (statsState.reports
            ? statsState.reports.dailyStats.some((d) => d.date === yesterday && d.hours > 0) ||
              (statsState.reports.streak >= 1 &&
                !statsState.reports.dailyStats.some((d) => d.date === today && d.hours > 0))
            : statsState.logs.some(
                (log) => new Date(log.timestamp).toISOString().split('T')[0] === yesterday
              ));
        extendedStreakToday = hadYesterdayActivity;
      }
    }
    
    // Increment task if it was a focus session
    if (currentType === 'focus') {
      const { timer, lastLoggedSeconds } = get();
      const { incrementCompletedPomos } = useTaskStore.getState();
      
      // Log remaining time and mark as completion
      const remainingToLog = lastLoggedSeconds - timer.remainingSeconds;
      
      let context = get().lockedTaskContext;
      if (!context) {
        const { tasks, activeTaskId } = useTaskStore.getState();
        const activeTask = tasks.find(t => t.id === activeTaskId);
        if (activeTask) {
          context = { 
            id: activeTask.id, 
            title: activeTask.title, 
            tag: activeTask.tag,
            projectId: activeTask.projectId,
            estimatedPomos: activeTask.estimatedPomos,
            snapshotFocusDuration: config.focusDuration
          };
        }
      }

      // Expert Fix: Always use context for session completion logs
      const completedAt = Date.now() - overflowMs;
      const durationToLog = Math.max(0, remainingToLog);
      useStatsStore.getState().logActivity(
        durationToLog, 
        context?.id || null, 
        context?.title || null,
        context?.tag || null,
        true, // Mark as completion
        context?.projectId,
        context?.estimatedPomos,
        context?.snapshotFocusDuration,
        {
          startedAt: completedAt - durationToLog * 1000,
          endedAt: completedAt,
        }
      );

      if (context?.id) {
        incrementCompletedPomos(context.id);
      }
    }
    
    NativeBridge.stopNativeTimer();
    NativeBridge.endTimerActivity();

    if (skipped) {
      if (source !== 'agent') {
        playSound('skip-next', config);
      }
    } else {
      if (currentType === 'focus') {
        playSound(extendedStreakToday ? 'streak' : 'complete', config);
      } else {
        playSound('wake', config);
      }

      // Trigger engaging notification (silent so the macOS default ding does not stack on the in-app cue)
      const title = currentType === 'focus' ? "Focus Session Complete" : currentType === 'shortBreak' ? "Short Break Over" : "Long Break Over";
      const body = getRandomMessage(currentType as keyof typeof MESSAGES);
      NativeBridge.showNotification(title, body, { silent: true });
    }
    
    try {
      const next = SessionManager.getNextSession(session, config);

      set({
        session: {
          ...session,
          type: next.type,
          focusInCycleCount: next.nextFocusInCycleCount,
          totalFocusCompleted: next.nextTotalFocus,
          lastCompletedDate: today,
        },
        timer: TimerEngine.reset(next.duration),
        lastLoggedSeconds: next.duration,
        lockedTaskContext: null, // Clear context for break
        ...(currentType === 'focus' && !skipped
          ? {
              lastFocusDate: today,
              ...(extendedStreakToday ? { lastStreakSoundDate: today } : {}),
            }
          : {}),
      });

      // Auto-pilot logic
      const shouldAutoStart = 
        (next.type === 'focus' && config.autoStartFocus) ||
        ((next.type === 'shortBreak' || next.type === 'longBreak') && config.autoStartBreaks);

      if (shouldAutoStart) {
        // Start next session with overflow adjustment (silent auto-pilot transition)
        get().startTimer(Date.now() - overflowMs, { source: 'autoPilot' });
        
        // If there was overflow, immediately trigger another tick to catch up on the next session
        if (overflowMs > 0) {
          setTimeout(() => get().tick(), 0);
        }
      }
    } catch (e) {
      console.error('pomodoroStore: Failed to transition session', e);
      playSound('error', config);
    }
  },

  hydrate: (saved: Partial<PomodoroStore>) => {
    if (!saved) return;
    
    set((state) => {
      let timer = saved.timer ? { ...saved.timer } : state.timer;
      
      if (timer.status === 'running') {
        timer = TimerEngine.tick(timer, Date.now());
      }

      const savedConfig = (saved.config ?? {}) as Partial<SessionConfig>;
      const mergedConfig: SessionConfig = {
        ...DEFAULT_CONFIG,
        ...state.config,
        ...savedConfig,
        soundEnabled:
          typeof savedConfig.soundEnabled === 'boolean'
            ? savedConfig.soundEnabled
            : state.config.soundEnabled,
        soundVolume:
          typeof savedConfig.soundVolume === 'number' && Number.isFinite(savedConfig.soundVolume)
            ? clampVolume(savedConfig.soundVolume)
            : DEFAULT_CONFIG.soundVolume,
      };

      return {
        ...state,
        ...saved,
        config: mergedConfig,
        timer,
        lastLoggedSeconds: saved.lastLoggedSeconds ?? timer.remainingSeconds,
        lastFocusDate:
          typeof saved.lastFocusDate === 'string' || saved.lastFocusDate === null
            ? saved.lastFocusDate
            : state.lastFocusDate,
        lastStreakSoundDate:
          typeof saved.lastStreakSoundDate === 'string' || saved.lastStreakSoundDate === null
            ? saved.lastStreakSoundDate
            : state.lastStreakSoundDate,
      };
    });

    const current = get();
    // After hydration, if the timer is idle, ensure the anchor is reset to duration
    if (current.timer.status === 'idle') {
      set({ lastLoggedSeconds: current.timer.totalDuration });
    }

    if (current.timer.status === 'completed') {
      get().completeSession();
    }

    if (SessionManager.hasDateChanged(current.session.lastCompletedDate)) {
      set((state) => ({
        session: {
          ...state.session,
          totalFocusCompleted: 0,
          focusInCycleCount: 0,
          lastCompletedDate: SessionManager.getTodayString(),
        }
      }));
    }
  },
}));
