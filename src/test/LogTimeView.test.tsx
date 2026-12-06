import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import LogTimeView, { validateManualTime } from '../ui/LogTimeView';
import { formatDateTimeDisplay } from '../ui/DateTimeField';
import App from '../ui/App';
import { useStatsStore } from '../state/statsStore';
import { useTaskStore } from '../state/taskStore';
import { usePomodoroStore } from '../state/pomodoroStore';
import { NativeBridge } from '../services/nativeBridge';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
  BarChart: () => <div data-testid="bar-chart" />,
  Bar: () => null,
  XAxis: () => null,
  Tooltip: () => null,
  PieChart: () => <div data-testid="pie-chart" />,
  Pie: () => null,
  Cell: () => null,
  Legend: () => null,
}));

vi.mock('../services/nativeBridge', () => ({
  NativeBridge: {
    db_logActivity: vi.fn(),
    db_getReports: vi.fn(),
    db_exportCSV: vi.fn(),
    db_loadInitialData: vi.fn(),
    db_addTask: vi.fn(),
    db_updateTaskStatus: vi.fn(),
    db_deleteTask: vi.fn(),
    db_clearCompletedTasks: vi.fn(),
    db_updateTask: vi.fn(),
    db_incrementPomos: vi.fn(),
    db_getProjects: vi.fn(),
    db_upsertProject: vi.fn(),
    getAgentAccessSettings: vi.fn(),
    setAgentAccessSettings: vi.fn(),
    getAgentConnectionStatus: vi.fn(),
    getPendingAgentProposals: vi.fn(),
    getPinnedState: vi.fn(),
    setPinned: vi.fn(),
    togglePinned: vi.fn(),
    hideWindow: vi.fn(),
    forceHideWindow: vi.fn(),
    quitApp: vi.fn(),
    playClickSound: vi.fn(),
    showNotification: vi.fn(),
    updateMenuBar: vi.fn(),
    saveState: vi.fn(),
    loadState: vi.fn(),
    startTimerActivity: vi.fn(),
    endTimerActivity: vi.fn(),
    startNativeTimer: vi.fn(),
    stopNativeTimer: vi.fn(),
  },
}));

describe('validateManualTime', () => {
  const now = new Date('2026-07-20T15:00:00Z').getTime();

  it('rejects empty title', () => {
    expect(validateManualTime({ mode: 'duration', title: '   ', durationMinutes: 30 }, now)).toEqual({
      ok: false,
      message: 'Add a title for this work.',
    });
  });

  it('validates duration bounds', () => {
    expect(validateManualTime({ mode: 'duration', title: 'Review', durationMinutes: 0 }, now).ok).toBe(false);
    expect(validateManualTime({ mode: 'duration', title: 'Review', durationMinutes: 1441 }, now).ok).toBe(false);
    expect(validateManualTime({ mode: 'duration', title: 'Review', durationMinutes: Number.NaN }, now).ok).toBe(false);

    const valid = validateManualTime({ mode: 'duration', title: 'Review', durationMinutes: 45 }, now);
    expect(valid).toEqual({
      ok: true,
      durationSeconds: 2700,
      startedAt: now - 2700 * 1000,
      endedAt: now,
    });
  });

  it('validates interval start/end, 24h cap, and future end', () => {
    const start = now - 60 * 60_000;
    expect(
      validateManualTime({ mode: 'interval', title: 'Sync', startedAt: start, endedAt: start }, now)
    ).toEqual({ ok: false, message: 'End time must be after start time.' });

    expect(
      validateManualTime(
        { mode: 'interval', title: 'Sync', startedAt: now - 25 * 3600_000, endedAt: now },
        now
      )
    ).toEqual({ ok: false, message: 'A manual entry cannot exceed 24 hours.' });

    expect(
      validateManualTime(
        { mode: 'interval', title: 'Sync', startedAt: now, endedAt: now + 5 * 60_000 },
        now
      )
    ).toEqual({ ok: false, message: 'Manual time cannot end in the future.' });

    const valid = validateManualTime(
      { mode: 'interval', title: 'Sync', startedAt: start, endedAt: now },
      now
    );
    expect(valid).toEqual({
      ok: true,
      durationSeconds: 3600,
      startedAt: start,
      endedAt: now,
    });
  });
});

describe('LogTimeView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStatsStore.setState({ logs: [], reports: null });
    useTaskStore.setState({
      tasks: [
        {
          id: 'task-1',
          title: 'Write release notes',
          tag: 'Docs',
          projectId: 'proj-1',
          estimatedPomos: 2,
          completedPomos: 0,
          status: 0,
          isCompleted: false,
          createdAt: Date.now(),
        },
      ],
      projects: [
        { id: 'proj-1', name: 'Flumen' },
        { id: 'proj-2', name: 'Marketing' },
      ],
      activeTaskId: null,
    });
    usePomodoroStore.setState({
      timer: {
        status: 'idle',
        totalDuration: 1800,
        remainingSeconds: 1800,
        lastStartedAt: null,
      },
      config: {
        ...usePomodoroStore.getState().config,
        focusDuration: 1800,
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves focus into Title on open and restores focus on close', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Trigger';
    document.body.appendChild(trigger);
    trigger.focus();

    const { unmount } = render(<LogTimeView onClose={() => {}} />);
    expect(document.activeElement).toBe(screen.getByLabelText('Title'));

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('shows inline validation errors on submit or interaction and clears errors on edit', () => {
    render(<LogTimeView onClose={() => {}} />);

    // No error before interaction or when switching mode
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start & End' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Duration' }));
    expect(screen.queryByRole('alert')).toBeNull();

    // Clicking Log Time with empty title reveals validation error
    fireEvent.click(screen.getByRole('button', { name: 'Log Time' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add a title for this work.');
    expect(NativeBridge.db_logActivity).not.toHaveBeenCalled();

    // Typing a title clears the error
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Design review' } });
    expect(screen.queryByRole('alert')).toBeNull();

    // Clearing duration shows duration validation error immediately
    fireEvent.change(screen.getByLabelText('Duration in minutes'), { target: { value: '' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Duration must be between 1 minute and 24 hours.');

    // Entering a valid duration clears it
    fireEvent.change(screen.getByLabelText('Duration in minutes'), { target: { value: '45' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('only confirms after native reports success and refreshes reports', async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<LogTimeView onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Architecture sync' } });
    fireEvent.change(screen.getByLabelText('Duration in minutes'), { target: { value: '20' } });
    fireEvent.submit(screen.getByLabelText('Title').closest('form')!);

    expect(NativeBridge.db_logActivity).toHaveBeenCalledTimes(1);
    const callArgs = vi.mocked(NativeBridge.db_logActivity).mock.calls[0];
    expect(callArgs[0]).toBe(1200);
    expect(callArgs[2]).toBe('Architecture sync');
    expect(callArgs[7]).toBe(1800); // configured focusDuration
    const requestId = callArgs[9];
    expect(typeof requestId).toBe('string');

    // Before native responds: not confirmed yet
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Logging…' })).toBeDisabled();

    // Native confirms success
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('native:db_logActivityResult', {
          detail: { requestId, success: true },
        })
      );
    });

    expect(screen.getByRole('status')).toHaveTextContent('Time logged');
    expect(NativeBridge.db_getReports).toHaveBeenCalled();
    expect(useStatsStore.getState().logs).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows plain human inline error when native rejects with overlap and clears it on edit', async () => {
    const onClose = vi.fn();
    render(<LogTimeView onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Pair programming' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log Time' }));

    const requestId = vi.mocked(NativeBridge.db_logActivity).mock.calls[0][9];

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('native:db_logActivityResult', {
          detail: {
            requestId,
            success: false,
            code: 'activity_overlap',
            error: 'The proposed time overlaps existing recorded activity.',
          },
        })
      );
    });

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Overlaps a session you already logged.');
    expect(useStatsStore.getState().logs).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();

    // Editing any field clears the native error
    fireEvent.change(screen.getByLabelText('Duration in minutes'), { target: { value: '15' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('pre-fills title from selected task only when title is empty', () => {
    render(<LogTimeView onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText('Task'), { target: { value: 'task-1' } });
    expect(screen.getByLabelText('Title')).toHaveValue('Write release notes');
    expect(screen.getByLabelText('Project')).toBeDisabled();

    // Custom title is not overwritten when selecting another task
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Custom note' } });
    fireEvent.change(screen.getByLabelText('Task'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Task'), { target: { value: 'task-1' } });
    expect(screen.getByLabelText('Title')).toHaveValue('Custom note');
  });

  it('closes on Escape and submits on Enter when valid', () => {
    const onClose = vi.fn();
    render(<LogTimeView onClose={onClose} />);

    fireEvent.keyDown(screen.getByLabelText('Title'), { key: 'Escape', code: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Quick fix' } });
    fireEvent.submit(screen.getByLabelText('Title').closest('form')!);
    expect(NativeBridge.db_logActivity).toHaveBeenCalledTimes(1);
  });

  it('prevents Space and Escape inside LogTimeView from leaking to App global shortcuts', () => {
    render(<App />);

    // Open Reports -> Log time (from Reports header)
    fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log time' }));

    expect(screen.getByRole('dialog', { name: 'Log Time' })).toBeInTheDocument();

    // Space on a select or button inside LogTimeView must NOT start the timer
    const taskSelect = screen.getByLabelText('Task');
    fireEvent.keyDown(taskSelect, { key: ' ', code: 'Space' });
    expect(usePomodoroStore.getState().timer.status).toBe('idle');

    const modeButton = screen.getByRole('button', { name: 'Start & End' });
    fireEvent.keyDown(modeButton, { key: ' ', code: 'Space' });
    expect(usePomodoroStore.getState().timer.status).toBe('idle');

    // Escape closes LogTimeView without hiding the window or closing Reports
    fireEvent.keyDown(taskSelect, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Log Time' })).toBeNull();
    expect(NativeBridge.hideWindow).not.toHaveBeenCalled();
    expect(screen.getByText('Reports')).toBeInTheDocument();
  });

  it('formats date-time triggers cleanly for Today, Yesterday, and earlier dates', () => {
    const now = new Date(2026, 11, 6, 13, 38, 0).getTime(); // Dec 6, 2026 1:38 PM
    expect(formatDateTimeDisplay(now, now)).toBe('Today, 1:38 PM');
    expect(formatDateTimeDisplay(new Date(2026, 11, 5, 9, 5, 0).getTime(), now)).toBe('Yesterday, 9:05 AM');
    expect(formatDateTimeDisplay(new Date(2026, 11, 1, 0, 15, 0).getTime(), now)).toBe('Dec 1, 12:15 AM');
    expect(formatDateTimeDisplay(new Date(2025, 10, 20, 16, 45, 0).getTime(), now)).toBe('Nov 20, 2025, 4:45 PM');
  });

  it('replaces native datetime-local with an inline calendar picker that disables future days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 13, 38, 0)); // Dec 6, 2026 1:38 PM

    const { container } = render(<LogTimeView onClose={() => {}} />);
    fireEvent.click(screen.getByText('Start & End'));

    // No native datetime-local inputs
    expect(container.querySelector('input[type="datetime-local"]')).toBeNull();

    const startTrigger = screen.getByLabelText('Start time');
    const endTrigger = screen.getByLabelText('End time');
    expect(startTrigger).toHaveTextContent('Today, 1:08 PM');
    expect(endTrigger).toHaveTextContent('Today, 1:38 PM');

    // Open Start picker
    fireEvent.click(startTrigger);
    expect(screen.getByLabelText('Start time picker')).toBeInTheDocument();

    // Future day (Dec 7) is disabled; today (Dec 6) is marked with aria-current="date"
    expect(screen.getByLabelText('December 7, 2026')).toBeDisabled();
    const todayCell = screen.getByLabelText('December 6, 2026');
    expect(todayCell).toHaveAttribute('aria-current', 'date');
    expect(screen.getByLabelText('Next month')).toBeDisabled();

    // ArrowLeft steps back one day to Dec 5; ArrowRight steps back to Dec 6 and clamps at today
    fireEvent.keyDown(todayCell, { key: 'ArrowLeft' });
    expect(startTrigger).toHaveTextContent('Yesterday, 1:08 PM');
    fireEvent.keyDown(screen.getByLabelText('December 5, 2026'), { key: 'ArrowRight' });
    expect(startTrigger).toHaveTextContent('Today, 1:08 PM');
    fireEvent.keyDown(screen.getByLabelText('December 6, 2026'), { key: 'ArrowRight' });
    expect(startTrigger).toHaveTextContent('Today, 1:08 PM');
  });

  it('supports keyboard time controls, Escape scoped to picker, and Enter confirmation', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 13, 38, 0)); // Dec 6, 2026 1:38 PM
    const onClose = vi.fn();

    render(<LogTimeView onClose={onClose} />);
    fireEvent.click(screen.getByText('Start & End'));

    const startTrigger = screen.getByLabelText('Start time');
    const endTrigger = screen.getByLabelText('End time');
    fireEvent.click(startTrigger);

    // Hour & Minute keyboard spinbuttons + AM/PM toggle
    const hourSpin = screen.getByLabelText('Hour');
    fireEvent.keyDown(hourSpin, { key: 'ArrowDown' });
    expect(startTrigger).toHaveTextContent('Today, 12:08 PM');

    const minuteSpin = screen.getByLabelText('Minute');
    fireEvent.keyDown(minuteSpin, { key: 'ArrowUp' });
    expect(startTrigger).toHaveTextContent('Today, 12:10 PM');

    fireEvent.click(screen.getByText('AM'));
    expect(startTrigger).toHaveTextContent('Today, 12:10 AM');

    // Escape closes ONLY the inline picker, NOT the Log Time dialog
    fireEvent.keyDown(hourSpin, { key: 'Escape' });
    expect(screen.queryByLabelText('Start time picker')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(startTrigger);

    // Opening End closes Start if open; Enter on day cell closes picker without submitting
    fireEvent.click(startTrigger);
    fireEvent.click(endTrigger);
    expect(screen.queryByLabelText('Start time picker')).toBeNull();
    expect(screen.getByLabelText('End time picker')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByLabelText('December 6, 2026'), { key: 'Enter' });
    expect(screen.queryByLabelText('End time picker')).toBeNull();
    expect(NativeBridge.db_logActivity).not.toHaveBeenCalled();
  });

  it('validates interval end after start when adjusted via custom picker', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 13, 38, 0));

    render(<LogTimeView onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Deep work' } });
    fireEvent.click(screen.getByText('Start & End'));

    // Set End to AM (earlier than Start 1:08 PM) -> inline validation error
    fireEvent.click(screen.getByLabelText('End time'));
    fireEvent.click(screen.getByText('AM'));
    expect(screen.getByRole('alert')).toHaveTextContent('End time must be after start time.');
  });
});
