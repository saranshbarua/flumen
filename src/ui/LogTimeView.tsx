import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Project, Task, useTaskStore } from '../state/taskStore';
import { useStatsStore } from '../state/statsStore';
import { usePomodoroStore } from '../state/pomodoroStore';
import { playSound } from '../services/sound';
import DateTimeField from './DateTimeField';
import { theme } from './theme';

const SILENT_LOG_ERROR_CODES = new Set([
  'validation_error',
  'activity_overlap',
  'duplicate_activity',
]);

const isUnexpectedLogError = (code?: string): boolean => !code || !SILENT_LOG_ERROR_CODES.has(code);

export type ManualTimeMode = 'duration' | 'interval';

export interface ManualTimeDraft {
  mode: ManualTimeMode;
  title: string;
  durationMinutes?: number;
  startedAt?: number;
  endedAt?: number;
  task?: Task;
  project?: Project;
}

export type ManualTimeValidation =
  | { ok: true; durationSeconds: number; startedAt: number; endedAt: number }
  | { ok: false; message: string };

export const validateManualTime = (draft: ManualTimeDraft, now = Date.now()): ManualTimeValidation => {
  if (!draft.title.trim()) return { ok: false, message: 'Add a title for this work.' };

  if (draft.mode === 'duration') {
    const minutes = draft.durationMinutes ?? Number.NaN;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
      return { ok: false, message: 'Duration must be between 1 minute and 24 hours.' };
    }
    const endedAt = Math.min(draft.endedAt ?? now, now);
    const durationSeconds = Math.round(minutes * 60);
    return {
      ok: true,
      durationSeconds,
      startedAt: endedAt - durationSeconds * 1000,
      endedAt,
    };
  }

  if (!draft.startedAt || !draft.endedAt) return { ok: false, message: 'Choose a start and end time.' };
  if (draft.endedAt <= draft.startedAt) return { ok: false, message: 'End time must be after start time.' };
  if (draft.endedAt - draft.startedAt > 24 * 60 * 60 * 1000) {
    return { ok: false, message: 'A manual entry cannot exceed 24 hours.' };
  }
  if (draft.endedAt > now + 60_000) return { ok: false, message: 'Manual time cannot end in the future.' };
  const durationSeconds = Math.round((draft.endedAt - draft.startedAt) / 1000);
  if (durationSeconds < 1) return { ok: false, message: 'End time must be after start time.' };
  return {
    ok: true,
    durationSeconds,
    startedAt: draft.startedAt,
    endedAt: draft.endedAt,
  };
};

const toMinuteTimestamp = (timestamp: number) => {
  const date = new Date(timestamp);
  date.setSeconds(0, 0);
  return date.getTime();
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface LogTimeViewProps {
  onClose: () => void;
}

const LogTimeView: React.FC<LogTimeViewProps> = ({ onClose }) => {
  const { tasks, projects } = useTaskStore();
  const logManualActivity = useStatsStore((state) => state.logManualActivity);
  const focusDuration = usePomodoroStore((state) => state.config.focusDuration);

  const [mode, setMode] = useState<ManualTimeMode>('duration');
  const [title, setTitle] = useState('');
  const [durationInput, setDurationInput] = useState('30');
  const [taskId, setTaskId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [startTimestamp, setStartTimestamp] = useState(() => toMinuteTimestamp(Date.now() - 30 * 60_000));
  const [endTimestamp, setEndTimestamp] = useState(() => toMinuteTimestamp(Date.now()));
  const [openPicker, setOpenPicker] = useState<'start' | 'end' | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [titleTouched, setTitleTouched] = useState(false);
  const [timeTouched, setTimeTouched] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    titleInputRef.current?.focus();

    return () => {
      mountedRef.current = false;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (previouslyFocused && previouslyFocused.isConnected && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, []);

  const task = tasks.find((candidate) => candidate.id === taskId);
  const project = projects.find((candidate) => candidate.id === (task?.projectId || projectId));
  const parsedDuration = durationInput.trim() === '' ? Number.NaN : Number(durationInput);

  const validation = useMemo(
    () =>
      validateManualTime({
        mode,
        title,
        durationMinutes: parsedDuration,
        startedAt: startTimestamp,
        endedAt: endTimestamp,
        task,
        project,
      }),
    [mode, title, parsedDuration, startTimestamp, endTimestamp, task, project]
  );

  const displayedError = useMemo(() => {
    if (submitError) return submitError;
    if (validation.ok) return '';
    if (submitted) return validation.message;
    if (!title.trim()) {
      if (titleTouched) return validation.message;
      if (timeTouched) {
        const timeOnly = validateManualTime({
          mode,
          title: 'placeholder',
          durationMinutes: parsedDuration,
          startedAt: startTimestamp,
          endedAt: endTimestamp,
          task,
          project,
        });
        return timeOnly.ok ? '' : timeOnly.message;
      }
      return '';
    }
    return timeTouched || titleTouched ? validation.message : '';
  }, [submitError, validation, submitted, title, titleTouched, timeTouched, mode, parsedDuration, startTimestamp, endTimestamp, task, project]);

  const clearSubmitError = () => {
    setSubmitError('');
  };

  const handleTaskChange = (nextTaskId: string) => {
    clearSubmitError();
    setTaskId(nextTaskId);
    if (nextTaskId) {
      setProjectId('');
      const selected = tasks.find((candidate) => candidate.id === nextTaskId);
      if (selected && !title.trim()) {
        setTitle(selected.title);
      }
    }
  };

  const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusables = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || confirmed) return;

    setSubmitted(true);
    setSubmitError('');

    const result = validateManualTime({
      mode,
      title,
      durationMinutes: parsedDuration,
      startedAt: startTimestamp,
      endedAt: endTimestamp,
      task,
      project,
    });
    if (!result.ok) {
      return;
    }

    setSubmitting(true);
    const response = await logManualActivity(
      result.durationSeconds,
      task?.id ?? null,
      title.trim(),
      project?.name ?? task?.tag ?? null,
      project?.id ?? task?.projectId ?? null,
      task?.estimatedPomos ?? 1,
      focusDuration,
      {
        origin: 'manual',
        durationSource: 'user_supplied',
        createdAt: Date.now(),
        timestamp: result.startedAt,
        startedAt: result.startedAt,
        endedAt: result.endedAt,
      }
    );

    if (!mountedRef.current) return;

    setSubmitting(false);
    if (response.ok) {
      playSound('checkpoint', usePomodoroStore.getState().config);
      setConfirmed(true);
      closeTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) onClose();
      }, 650);
    } else {
      setSubmitError(response.message);
      if (isUnexpectedLogError(response.code)) {
        playSound('error', usePomodoroStore.getState().config);
      }
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-time-title"
      className="log-time-panel"
      onKeyDown={handleDialogKeyDown}
      style={panelStyle}
    >
      <style>{panelStyles}</style>

      <header style={headerStyle}>
        <h2 id="log-time-title" style={titleStyle}>Log Time</h2>
        <button
          type="button"
          className="log-time-control"
          aria-label="Close Log Time"
          onClick={onClose}
          style={closeButtonStyle}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </header>

      <form onSubmit={submit} noValidate style={formStyle}>
        <div role="group" aria-label="Time entry type" style={segmentedStyle}>
          <button
            type="button"
            className="log-time-control"
            aria-pressed={mode === 'duration'}
            onClick={() => {
              clearSubmitError();
              setOpenPicker(null);
              setMode('duration');
            }}
            style={segmentStyle(mode === 'duration')}
          >
            Duration
          </button>
          <button
            type="button"
            className="log-time-control"
            aria-pressed={mode === 'interval'}
            onClick={() => {
              clearSubmitError();
              setOpenPicker(null);
              setMode('interval');
            }}
            style={segmentStyle(mode === 'interval')}
          >
            Start & End
          </button>
        </div>

        <input
          ref={titleInputRef}
          className="log-time-input"
          aria-label="Title"
          maxLength={300}
          value={title}
          onChange={(event) => {
            setTitleTouched(true);
            clearSubmitError();
            setTitle(event.target.value);
          }}
          placeholder="What did you work on?"
          style={inputStyle}
        />

        {mode === 'duration' ? (
          <div style={durationGroupStyle}>
            <input
              className="log-time-input"
              aria-label="Duration in minutes"
              type="number"
              min={1}
              max={1440}
              step={1}
              value={durationInput}
              onChange={(event) => {
                setTimeTouched(true);
                clearSubmitError();
                setDurationInput(event.target.value);
              }}
              style={durationInputStyle}
            />
            <span aria-hidden style={durationSuffixStyle}>min</span>
          </div>
        ) : (
          <div style={intervalStackStyle}>
            <DateTimeField
              label="Start"
              ariaLabel="Start time"
              value={startTimestamp}
              open={openPicker === 'start'}
              onOpenChange={(nextOpen) => setOpenPicker(nextOpen ? 'start' : null)}
              onChange={(nextTimestamp) => {
                setTimeTouched(true);
                clearSubmitError();
                setStartTimestamp(nextTimestamp);
              }}
            />
            <DateTimeField
              label="End"
              ariaLabel="End time"
              value={endTimestamp}
              open={openPicker === 'end'}
              onOpenChange={(nextOpen) => setOpenPicker(nextOpen ? 'end' : null)}
              onChange={(nextTimestamp) => {
                setTimeTouched(true);
                clearSubmitError();
                setEndTimestamp(nextTimestamp);
              }}
            />
          </div>
        )}

        <div style={associationsGroupStyle}>
          <select
            className="log-time-input"
            aria-label="Task"
            value={taskId}
            onChange={(event) => handleTaskChange(event.target.value)}
            style={selectStyle}
          >
            <option value="">No task</option>
            {tasks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>

          <select
            className="log-time-input"
            aria-label="Project"
            value={task?.projectId || projectId}
            disabled={Boolean(task?.projectId)}
            onChange={(event) => {
              clearSubmitError();
              setProjectId(event.target.value);
            }}
            style={{
              ...selectStyle,
              opacity: task?.projectId ? 0.5 : 1,
              cursor: task?.projectId ? 'default' : 'pointer',
            }}
          >
            <option value="">No project</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div style={footerStyle}>
          {displayedError && (
            <div role="alert" style={errorStyle}>
              {displayedError}
            </div>
          )}
          {confirmed && (
            <div role="status" style={successStyle}>
              Time logged
            </div>
          )}

          <button
            type="submit"
            className="log-time-control"
            disabled={submitting || confirmed}
            style={{
              ...submitStyle,
              opacity: submitting || confirmed ? 0.55 : 1,
              cursor: submitting || confirmed ? 'default' : 'pointer',
            }}
          >
            {confirmed ? 'Logged' : submitting ? 'Logging…' : 'Log Time'}
          </button>
        </div>
      </form>
    </div>
  );
};

const SPRING = 'cubic-bezier(0.32, 0.72, 0, 1)';

const panelStyles = `
  @keyframes logTimeIn {
    from { transform: translateY(14px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
  .log-time-panel {
    animation: logTimeIn 320ms ${SPRING} both;
  }
  .log-time-control,
  .log-time-input {
    transition: border-color 180ms ${SPRING}, box-shadow 180ms ${SPRING}, background-color 180ms ${SPRING}, opacity 180ms ${SPRING}, transform 180ms ${SPRING};
  }
  .log-time-control:not(:disabled):active {
    transform: scale(0.98);
  }
  .log-time-input:focus,
  .log-time-input:focus-visible {
    outline: none;
    border-color: ${theme.colors.focus.primary} !important;
    box-shadow: inset 0 0 0 1px ${theme.colors.focus.primary};
  }
  .log-time-control:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px ${theme.colors.focus.primary};
  }
  .log-time-input::placeholder {
    color: rgba(255, 255, 255, 0.38);
  }
  @media (prefers-reduced-motion: reduce) {
    .log-time-panel { animation: none !important; }
    .log-time-control, .log-time-input { transition: none !important; }
  }
`;

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 3000,
  background: theme.colors.background,
  borderRadius: theme.radii.window,
  padding: 24,
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  color: theme.colors.text.primary,
  fontFamily: theme.fonts.display,
};

const headerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 20,
  flexShrink: 0,
};

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: theme.fonts.brand,
  fontSize: '1.2rem',
  fontWeight: 700,
  letterSpacing: '-0.02em',
  color: theme.colors.text.primary,
};

const closeButtonStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: '50%',
  border: 'none',
  background: theme.colors.button.background,
  color: theme.colors.text.primary,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  padding: 0,
};

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  padding: 4,
  margin: -4,
};

const segmentedStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  padding: 3,
  borderRadius: 10,
  background: 'rgba(255, 255, 255, 0.05)',
  border: '1px solid rgba(255, 255, 255, 0.06)',
  flexShrink: 0,
};

const segmentStyle = (selected: boolean): React.CSSProperties => ({
  height: 30,
  borderRadius: 7,
  border: 'none',
  background: selected ? 'rgba(255, 255, 255, 0.12)' : 'transparent',
  color: selected ? theme.colors.text.primary : 'rgba(255, 255, 255, 0.55)',
  fontFamily: theme.fonts.display,
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
});

const inputStyle: React.CSSProperties = {
  width: '100%',
  height: 40,
  boxSizing: 'border-box',
  borderRadius: 12,
  border: `1px solid ${theme.colors.border}`,
  background: 'rgba(255, 255, 255, 0.04)',
  color: theme.colors.text.primary,
  padding: '0 12px',
  fontFamily: theme.fonts.brand,
  fontSize: 13,
  fontWeight: 500,
  colorScheme: 'dark',
  flexShrink: 0,
};

const durationGroupStyle: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  flexShrink: 0,
};

const durationInputStyle: React.CSSProperties = {
  ...inputStyle,
  fontFamily: theme.fonts.display,
  fontVariantNumeric: 'tabular-nums',
  paddingRight: 44,
};

const durationSuffixStyle: React.CSSProperties = {
  position: 'absolute',
  right: 12,
  color: theme.colors.text.secondary,
  fontSize: 12,
  fontWeight: 500,
  pointerEvents: 'none',
};

const intervalStackStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  flexShrink: 0,
};

const associationsGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  paddingTop: 4,
  flexShrink: 0,
};

const selectStyle: React.CSSProperties = {
  ...inputStyle,
  fontFamily: theme.fonts.display,
  cursor: 'pointer',
};

const footerStyle: React.CSSProperties = {
  marginTop: 'auto',
  paddingTop: 8,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  flexShrink: 0,
};

const errorStyle: React.CSSProperties = {
  color: theme.colors.focus.primary,
  fontSize: 12,
  fontWeight: 500,
  lineHeight: 1.4,
  padding: '0 2px',
};

const successStyle: React.CSSProperties = {
  color: theme.colors.shortBreak.primary,
  fontSize: 12,
  fontWeight: 600,
  textAlign: 'center',
};

const submitStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 40,
  border: 'none',
  borderRadius: theme.radii.button,
  background: theme.colors.text.primary,
  color: theme.colors.background,
  fontFamily: theme.fonts.display,
  fontSize: 13,
  fontWeight: 650,
};

export default LogTimeView;
