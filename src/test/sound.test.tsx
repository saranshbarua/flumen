import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { usePomodoroStore } from '../state/pomodoroStore';
import { useTaskStore } from '../state/taskStore';
import { useStatsStore } from '../state/statsStore';
import { NativeBridge } from '../services/nativeBridge';
import { setPopoverVisible } from '../services/sound';
import { createPersistedState } from '../services/persistence';
import { SessionManager } from '../core/sessionManager';
import TaskShelf from '../ui/TaskShelf';
import LogTimeView from '../ui/LogTimeView';
import SettingsView from '../ui/SettingsView';

vi.mock('../services/nativeBridge', () => ({
  NativeBridge: {
    showNotification: vi.fn(),
    playSound: vi.fn(),
    db_logActivity: vi.fn(),
    db_incrementPomos: vi.fn(),
    db_upsertProject: vi.fn(),
    db_addTask: vi.fn(),
    db_updateTaskStatus: vi.fn(),
    db_deleteTask: vi.fn(),
    db_clearCompletedTasks: vi.fn(),
    db_updateTask: vi.fn(),
    db_getReports: vi.fn(),
    db_exportCSV: vi.fn(),
    db_getProjects: vi.fn(),
    db_loadInitialData: vi.fn(),
    startTimerActivity: vi.fn(),
    endTimerActivity: vi.fn(),
    updateMenuBar: vi.fn(),
    saveState: vi.fn(),
    loadState: vi.fn(),
    hideWindow: vi.fn(),
    quitApp: vi.fn(),
    checkForUpdates: vi.fn(),
    startNativeTimer: vi.fn(),
    stopNativeTimer: vi.fn(),
    getAgentAccessSettings: vi.fn(),
    getAgentConnectionStatus: vi.fn(),
  },
}));

const resetStores = (overrides?: {
  soundEnabled?: boolean;
  soundVolume?: number;
  autoStartFocus?: boolean;
  autoStartBreaks?: boolean;
  sessionType?: 'focus' | 'shortBreak' | 'longBreak';
  timerStatus?: 'idle' | 'running' | 'paused';
  totalFocusCompleted?: number;
  lastFocusDate?: string | null;
  lastStreakSoundDate?: string | null;
}) => {
  const today = SessionManager.getTodayString();
  usePomodoroStore.setState({
    timer: {
      remainingSeconds: 1500,
      totalDuration: 1500,
      status: overrides?.timerStatus ?? 'idle',
      lastStartedAt: overrides?.timerStatus === 'running' ? Date.now() : null,
    },
    session: {
      type: overrides?.sessionType ?? 'focus',
      focusInCycleCount: 0,
      totalFocusCompleted: overrides?.totalFocusCompleted ?? 0,
      lastCompletedDate: today,
    },
    config: {
      focusDuration: 1500,
      shortBreakDuration: 300,
      longBreakDuration: 900,
      sessionsUntilLongBreak: 4,
      autoStartFocus: overrides?.autoStartFocus ?? false,
      autoStartBreaks: overrides?.autoStartBreaks ?? false,
      soundEnabled: overrides?.soundEnabled ?? true,
      soundVolume: overrides?.soundVolume ?? 1,
      globalHotKeyEnabled: false,
    },
    lockedTaskContext: null,
    lastLoggedSeconds: 1500,
    lastFocusDate: overrides?.lastFocusDate ?? null,
    lastStreakSoundDate: overrides?.lastStreakSoundDate ?? null,
  });
  useTaskStore.setState({ tasks: [], projects: [], activeTaskId: null });
  useStatsStore.setState({ reports: null, logs: [] });
  setPopoverVisible(true);
  vi.clearAllMocks();
};

const getYesterdayString = (today: string) => {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().split('T')[0];
};

describe('Zen sound cue mapping & behavior', () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    setPopoverVisible(true);
  });

  it('plays start at 85% for manual focus start and 75% for manual break start', () => {
    usePomodoroStore.getState().startTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('start', 0.85);

    resetStores({ sessionType: 'shortBreak' });
    usePomodoroStore.getState().startTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('start', 0.75);

    resetStores({ sessionType: 'longBreak' });
    usePomodoroStore.getState().startTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('start', 0.75);
  });

  it('plays play at 70% when resuming from paused', () => {
    resetStores({ timerStatus: 'paused' });
    usePomodoroStore.getState().startTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('play', 0.7);
  });

  it('plays pause at 55% only when the popover is closed or hidden', () => {
    resetStores({ timerStatus: 'running' });
    setPopoverVisible(true);
    usePomodoroStore.getState().pauseTimer();
    expect(NativeBridge.playSound).not.toHaveBeenCalled();

    resetStores({ timerStatus: 'running' });
    setPopoverVisible(false);
    usePomodoroStore.getState().pauseTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('pause', 0.55);
  });

  it('keeps reset silent', () => {
    resetStores({ timerStatus: 'running' });
    usePomodoroStore.getState().resetTimer();
    expect(NativeBridge.playSound).not.toHaveBeenCalled();
  });

  it('plays complete at 100% on focus completion and sends a silent macOS notification', () => {
    setPopoverVisible(false);
    usePomodoroStore.getState().completeSession();

    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('complete', 1);
    expect(NativeBridge.showNotification).toHaveBeenCalledWith(
      'Focus Session Complete',
      expect.any(String),
      { silent: true }
    );
  });

  it('plays wake at 90% on short and long break completion with a silent notification', () => {
    resetStores({ sessionType: 'shortBreak' });
    usePomodoroStore.getState().completeSession();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('wake', 0.9);
    expect(NativeBridge.showNotification).toHaveBeenCalledWith(
      'Short Break Over',
      expect.any(String),
      { silent: true }
    );

    resetStores({ sessionType: 'longBreak' });
    usePomodoroStore.getState().completeSession();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('wake', 0.9);
    expect(NativeBridge.showNotification).toHaveBeenCalledWith(
      'Long Break Over',
      expect.any(String),
      { silent: true }
    );
  });

  it('plays skip-next at 55% on skip and sends no completion notification', () => {
    usePomodoroStore.getState().skipTimer();

    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('skip-next', 0.55);
    expect(NativeBridge.showNotification).not.toHaveBeenCalled();
  });

  it('plays streak at 100% instead of complete once per day when daily streak is extended', () => {
    const today = SessionManager.getTodayString();
    const yesterday = getYesterdayString(today);
    resetStores({ lastFocusDate: yesterday, totalFocusCompleted: 0 });

    // First focus session today extends yesterday's streak
    usePomodoroStore.getState().completeSession();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('streak', 1);
    expect(usePomodoroStore.getState().lastStreakSoundDate).toBe(today);

    // Second focus session on the same day plays complete, never streak twice
    vi.clearAllMocks();
    usePomodoroStore.setState((state) => ({
      session: { ...state.session, type: 'focus' },
    }));
    usePomodoroStore.getState().completeSession();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('complete', 1);
  });

  it('plays only a single cue on auto-pilot transitions (never an extra start)', () => {
    // Focus -> Break with autoStartBreaks
    resetStores({ sessionType: 'focus', autoStartBreaks: true });
    usePomodoroStore.getState().completeSession();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('complete', 1);
    expect(usePomodoroStore.getState().timer.status).toBe('running');

    // Break -> Focus with autoStartFocus
    resetStores({ sessionType: 'shortBreak', autoStartFocus: true });
    usePomodoroStore.getState().completeSession();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('wake', 0.9);
    expect(usePomodoroStore.getState().timer.status).toBe('running');

    // Skip with autoStartBreaks enabled still plays only skip-next
    resetStores({ sessionType: 'focus', autoStartBreaks: true });
    usePomodoroStore.getState().skipTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('skip-next', 0.55);
    expect(NativeBridge.showNotification).not.toHaveBeenCalled();
  });

  it('scales cue volume by user soundVolume', () => {
    resetStores({ soundVolume: 0.5 });
    usePomodoroStore.getState().startTimer();
    expect(NativeBridge.playSound).toHaveBeenCalledWith('start', 0.425);

    resetStores({ soundVolume: 0 });
    usePomodoroStore.getState().startTimer();
    expect(NativeBridge.playSound).not.toHaveBeenCalled();
  });

  it('fires nothing when sound is off across all timer transitions', () => {
    const yesterday = getYesterdayString(SessionManager.getTodayString());
    resetStores({
      soundEnabled: false,
      lastFocusDate: yesterday,
      autoStartBreaks: true,
    });

    usePomodoroStore.getState().startTimer();
    setPopoverVisible(false);
    usePomodoroStore.getState().pauseTimer();
    usePomodoroStore.getState().startTimer(); // resume
    usePomodoroStore.getState().completeSession(); // streak/complete + auto-pilot break
    usePomodoroStore.getState().completeSession(); // break over
    usePomodoroStore.getState().skipTimer();

    expect(NativeBridge.playSound).not.toHaveBeenCalled();
  });
});

describe('TaskShelf sound cues', () => {
  beforeEach(() => {
    resetStores();
    useTaskStore.setState({
      tasks: [
        {
          id: 't1',
          title: 'Write tests',
          estimatedPomos: 1,
          completedPomos: 0,
          isCompleted: false,
          status: 0,
          createdAt: Date.now(),
        },
        {
          id: 't2',
          title: 'Already done',
          estimatedPomos: 1,
          completedPomos: 1,
          isCompleted: true,
          status: 1,
          createdAt: Date.now(),
        },
      ],
      activeTaskId: 't1',
    });
  });

  it('plays check at 65% on task complete and stays silent on clear completed', () => {
    const { container } = render(<TaskShelf isOpen onClose={vi.fn()} />);

    // First task item checkbox completes t1
    const taskItems = container.querySelectorAll('.task-item');
    const firstCheckbox = taskItems[0].querySelector('button') as HTMLButtonElement;
    fireEvent.click(firstCheckbox);

    expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
    expect(NativeBridge.playSound).toHaveBeenCalledWith('check', 0.65);

    // Clear done is silent even when sound is enabled
    vi.clearAllMocks();
    fireEvent.click(screen.getByText('Clear done'));
    expect(NativeBridge.playSound).not.toHaveBeenCalled();
  });

  it('stays silent on task complete and clear completed when sound is off', () => {
    usePomodoroStore.getState().updateConfig({ soundEnabled: false });
    const { container } = render(<TaskShelf isOpen onClose={vi.fn()} />);

    const taskItems = container.querySelectorAll('.task-item');
    const firstCheckbox = taskItems[0].querySelector('button') as HTMLButtonElement;
    fireEvent.click(firstCheckbox);
    fireEvent.click(screen.getByText('Clear done'));

    expect(NativeBridge.playSound).not.toHaveBeenCalled();
  });
});

describe('LogTimeView sound cues', () => {
  beforeEach(() => {
    resetStores();
  });

  it('plays checkpoint at 70% only after native confirmation', async () => {
    render(<LogTimeView onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Deep work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log Time' }));

    // Before native confirms, nothing plays
    expect(NativeBridge.playSound).not.toHaveBeenCalled();

    const requestId = (NativeBridge.db_logActivity as any).mock.calls[0][9];
    window.dispatchEvent(
      new CustomEvent('native:db_logActivityResult', { detail: { requestId, success: true } })
    );

    await waitFor(() => {
      expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
      expect(NativeBridge.playSound).toHaveBeenCalledWith('checkpoint', 0.7);
    });
  });

  it('stays silent on validation and overlap errors, and plays error at 70% on unexpected failure', async () => {
    render(<LogTimeView onClose={vi.fn()} />);

    // Client-side validation error -> silent
    fireEvent.click(screen.getByRole('button', { name: 'Log Time' }));
    expect(NativeBridge.playSound).not.toHaveBeenCalled();

    // Native overlap error -> silent
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Overlap test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log Time' }));
    const overlapReqId = (NativeBridge.db_logActivity as any).mock.calls[0][9];
    window.dispatchEvent(
      new CustomEvent('native:db_logActivityResult', {
        detail: { requestId: overlapReqId, success: false, code: 'activity_overlap' },
      })
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Overlaps a session you already logged.');
    });
    expect(NativeBridge.playSound).not.toHaveBeenCalled();

    // Unexpected real error -> error at 70%
    fireEvent.click(screen.getByRole('button', { name: 'Log Time' }));
    const internalReqId = (NativeBridge.db_logActivity as any).mock.calls[1][9];
    window.dispatchEvent(
      new CustomEvent('native:db_logActivityResult', {
        detail: { requestId: internalReqId, success: false, code: 'internal_error', error: 'Disk full' },
      })
    );

    await waitFor(() => {
      expect(NativeBridge.playSound).toHaveBeenCalledTimes(1);
      expect(NativeBridge.playSound).toHaveBeenCalledWith('error', 0.7);
    });
  });
});

describe('SettingsView sound UI & persistence migration', () => {
  beforeEach(() => {
    resetStores();
  });

  it('renders plain Sound toggle without helper text and updates volume slider silently', () => {
    render(<SettingsView onClose={vi.fn()} />);

    expect(screen.getByText('Sound')).toBeInTheDocument();
    expect(screen.queryByText('Play sound on start')).not.toBeInTheDocument();
    expect(screen.queryByText('Sound Effects')).not.toBeInTheDocument();

    const slider = screen.getByLabelText('Sound volume') as HTMLInputElement;
    expect(slider.value).toBe('100');

    fireEvent.change(slider, { target: { value: '60' } });
    expect(usePomodoroStore.getState().config.soundVolume).toBe(0.6);

    const toggle = screen.getByRole('switch', { name: 'Sound' });
    fireEvent.click(toggle);
    expect(usePomodoroStore.getState().config.soundEnabled).toBe(false);
    expect(NativeBridge.playSound).not.toHaveBeenCalled();
  });

  it('migrates legacy soundEnabled without soundVolume and persists both fields', () => {
    // Simulate legacy saved config missing soundVolume
    usePomodoroStore.getState().hydrate({
      config: {
        focusDuration: 1500,
        shortBreakDuration: 300,
        longBreakDuration: 900,
        sessionsUntilLongBreak: 4,
        autoStartFocus: false,
        autoStartBreaks: false,
        soundEnabled: false,
        globalHotKeyEnabled: false,
      } as any,
    });

    const migrated = usePomodoroStore.getState().config;
    expect(migrated.soundEnabled).toBe(false);
    expect(migrated.soundVolume).toBe(1);

    usePomodoroStore.getState().updateConfig({ soundEnabled: true, soundVolume: 0.75 });
    const persisted = createPersistedState(1_700_000_000_000);
    expect(persisted.pomodoro.config.soundEnabled).toBe(true);
    expect(persisted.pomodoro.config.soundVolume).toBe(0.75);
  });
});
