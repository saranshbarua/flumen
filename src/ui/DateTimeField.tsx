import React, { useEffect, useMemo, useRef, useState } from 'react';
import { theme } from './theme';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const pad2 = (value: number) => String(value).padStart(2, '0');

export const formatDateTimeDisplay = (timestamp: number, now = Date.now()): string => {
  const date = new Date(timestamp);
  const today = startOfDay(new Date(now));
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

  let dayLabel: string;
  if (isSameDay(date, today)) {
    dayLabel = 'Today';
  } else if (isSameDay(date, yesterday)) {
    dayLabel = 'Yesterday';
  } else if (date.getFullYear() === today.getFullYear()) {
    dayLabel = `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
  } else {
    dayLabel = `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  }

  const rawHours = date.getHours();
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hour12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  return `${dayLabel}, ${hour12}:${pad2(date.getMinutes())} ${period}`;
};

interface DateTimeFieldProps {
  label: string;
  ariaLabel: string;
  value: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (nextTimestamp: number) => void;
  now?: number;
}

const DateTimeField: React.FC<DateTimeFieldProps> = ({
  label,
  ariaLabel,
  value,
  open,
  onOpenChange,
  onChange,
  now,
}) => {
  const currentNow = now ?? Date.now();
  const today = useMemo(() => startOfDay(new Date(currentNow)), [currentNow]);
  const selected = useMemo(() => new Date(value), [value]);

  const [viewYear, setViewYear] = useState(selected.getFullYear());
  const [viewMonth, setViewMonth] = useState(selected.getMonth());

  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedDayRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      setViewYear(selected.getFullYear());
      setViewMonth(selected.getMonth());
    }
  }, [open, value]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      selectedDayRef.current?.focus();
    } else if (!open && wasOpenRef.current) {
      triggerRef.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open]);

  const rawHours = selected.getHours();
  const period: 'AM' | 'PM' = rawHours >= 12 ? 'PM' : 'AM';
  const hour12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const minutes = selected.getMinutes();

  const canGoNextMonth =
    viewYear < today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth < today.getMonth());

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<Date | null> = [];
    for (let i = 0; i < startWeekday; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(new Date(viewYear, viewMonth, day));
    }
    return cells;
  }, [viewYear, viewMonth]);

  const commitDate = (year: number, month: number, day: number, hours24: number, mins: number) => {
    const next = new Date(year, month, day, hours24, mins, 0, 0);
    onChange(next.getTime());
  };

  const selectDay = (dayDate: Date) => {
    if (startOfDay(dayDate).getTime() > today.getTime()) return;
    commitDate(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), rawHours, minutes);
  };

  const stepDay = (deltaDays: number) => {
    const candidate = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate() + deltaDays
    );
    const clamped = startOfDay(candidate).getTime() > today.getTime() ? today : candidate;
    setViewYear(clamped.getFullYear());
    setViewMonth(clamped.getMonth());
    commitDate(clamped.getFullYear(), clamped.getMonth(), clamped.getDate(), rawHours, minutes);
  };

  const stepHour = (delta: number) => {
    const nextHour12 = ((hour12 - 1 + delta) % 12 + 12) % 12 + 1;
    const nextHours24 =
      period === 'AM' ? (nextHour12 === 12 ? 0 : nextHour12) : (nextHour12 === 12 ? 12 : nextHour12 + 12);
    commitDate(selected.getFullYear(), selected.getMonth(), selected.getDate(), nextHours24, minutes);
  };

  const stepMinute = (deltaSteps: number) => {
    const snapped =
      deltaSteps > 0
        ? Math.floor(minutes / 5) * 5 + deltaSteps * 5
        : Math.ceil(minutes / 5) * 5 + deltaSteps * 5;
    const nextMinutes = ((snapped % 60) + 60) % 60;
    commitDate(selected.getFullYear(), selected.getMonth(), selected.getDate(), rawHours, nextMinutes);
  };

  const setPeriod = (nextPeriod: 'AM' | 'PM') => {
    if (nextPeriod === period) return;
    const nextHours24 = nextPeriod === 'PM' ? (rawHours % 12) + 12 : rawHours % 12;
    commitDate(selected.getFullYear(), selected.getMonth(), selected.getDate(), nextHours24, minutes);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
    }
  };

  const handleDayKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepDay(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepDay(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      stepDay(-7);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      stepDay(7);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  const handleTimeStepperKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    onStep: (delta: number) => void
  ) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      onStep(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      onStep(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  const formatted = formatDateTimeDisplay(value, currentNow);

  return (
    <div style={wrapperStyle}>
      <button
        ref={triggerRef}
        type="button"
        className="log-time-input log-time-datetime-trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => onOpenChange(!open)}
        style={{
          ...triggerStyle,
          borderColor: open ? theme.colors.focus.primary : theme.colors.border,
          boxShadow: open ? `inset 0 0 0 1px ${theme.colors.focus.primary}` : undefined,
        }}
      >
        <span style={triggerLabelStyle}>{label}</span>
        <span style={triggerValueStyle}>{formatted}</span>
      </button>

      {open && (
        <div
          role="group"
          aria-label={`${ariaLabel} picker`}
          onKeyDown={handlePanelKeyDown}
          style={popoverStyle}
        >
          <div style={monthHeaderStyle}>
            <button
              type="button"
              className="log-time-control"
              aria-label="Previous month"
              onClick={handlePrevMonth}
              style={navButtonStyle}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <span style={monthLabelStyle}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              className="log-time-control"
              aria-label="Next month"
              disabled={!canGoNextMonth}
              onClick={handleNextMonth}
              style={{
                ...navButtonStyle,
                opacity: canGoNextMonth ? 1 : 0.25,
                cursor: canGoNextMonth ? 'pointer' : 'default',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>

          <div style={weekdayRowStyle} aria-hidden>
            {WEEKDAYS.map((day, idx) => (
              <span key={`${day}-${idx}`} style={weekdayCellStyle}>
                {day}
              </span>
            ))}
          </div>

          <div role="grid" aria-label="Calendar" style={daysGridStyle}>
            {calendarCells.map((cell, index) => {
              if (!cell) {
                return <span key={`empty-${index}`} style={emptyCellStyle} />;
              }
              const isFuture = startOfDay(cell).getTime() > today.getTime();
              const isSelected = isSameDay(cell, selected);
              const isTodayCell = isSameDay(cell, today);
              return (
                <button
                  key={cell.getDate()}
                  ref={isSelected ? selectedDayRef : undefined}
                  type="button"
                  className="log-time-control"
                  disabled={isFuture}
                  aria-label={`${MONTH_NAMES[cell.getMonth()]} ${cell.getDate()}, ${cell.getFullYear()}`}
                  aria-pressed={isSelected}
                  aria-current={isTodayCell ? 'date' : undefined}
                  onClick={() => selectDay(cell)}
                  onKeyDown={handleDayKeyDown}
                  style={{
                    ...dayCellStyle,
                    background: isSelected ? theme.colors.focus.primary : 'transparent',
                    color: isFuture
                      ? 'rgba(255, 255, 255, 0.2)'
                      : isSelected
                      ? '#FFFFFF'
                      : theme.colors.text.primary,
                    fontWeight: isSelected || isTodayCell ? 700 : 500,
                    boxShadow:
                      !isSelected && isTodayCell
                        ? `inset 0 0 0 1px ${theme.colors.focus.primary}`
                        : undefined,
                    cursor: isFuture ? 'default' : 'pointer',
                  }}
                >
                  {cell.getDate()}
                </button>
              );
            })}
          </div>

          <div style={timeBarStyle}>
            <div
              role="spinbutton"
              tabIndex={0}
              aria-label="Hour"
              aria-valuenow={hour12}
              aria-valuemin={1}
              aria-valuemax={12}
              className="log-time-control"
              onKeyDown={(event) => handleTimeStepperKeyDown(event, stepHour)}
              style={stepperGroupStyle}
            >
              <button
                type="button"
                tabIndex={-1}
                aria-label="Decrease hour"
                onClick={() => stepHour(-1)}
                style={stepBtnStyle}
              >
                −
              </button>
              <span style={timeValueStyle}>{hour12}</span>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Increase hour"
                onClick={() => stepHour(1)}
                style={stepBtnStyle}
              >
                +
              </button>
            </div>

            <span aria-hidden style={colonStyle}>:</span>

            <div
              role="spinbutton"
              tabIndex={0}
              aria-label="Minute"
              aria-valuenow={minutes}
              aria-valuemin={0}
              aria-valuemax={55}
              className="log-time-control"
              onKeyDown={(event) => handleTimeStepperKeyDown(event, stepMinute)}
              style={stepperGroupStyle}
            >
              <button
                type="button"
                tabIndex={-1}
                aria-label="Decrease minute"
                onClick={() => stepMinute(-1)}
                style={stepBtnStyle}
              >
                −
              </button>
              <span style={timeValueStyle}>{pad2(minutes)}</span>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Increase minute"
                onClick={() => stepMinute(1)}
                style={stepBtnStyle}
              >
                +
              </button>
            </div>

            <div role="group" aria-label="Period" style={periodGroupStyle}>
              {(['AM', 'PM'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className="log-time-control"
                  aria-pressed={period === item}
                  onClick={() => setPeriod(item)}
                  style={periodBtnStyle(period === item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const wrapperStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  flexShrink: 0,
};

const triggerStyle: React.CSSProperties = {
  width: '100%',
  height: 40,
  boxSizing: 'border-box',
  borderRadius: 12,
  border: `1px solid ${theme.colors.border}`,
  background: 'rgba(255, 255, 255, 0.04)',
  color: theme.colors.text.primary,
  padding: '0 12px',
  fontFamily: theme.fonts.display,
  fontSize: 12,
  fontWeight: 500,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  cursor: 'pointer',
  flexShrink: 0,
};

const triggerLabelStyle: React.CSSProperties = {
  color: theme.colors.text.secondary,
  fontSize: 12,
  fontWeight: 500,
};

const triggerValueStyle: React.CSSProperties = {
  color: theme.colors.text.primary,
  fontFamily: theme.fonts.display,
  fontVariantNumeric: 'tabular-nums',
  fontSize: 12,
  fontWeight: 600,
};

const popoverStyle: React.CSSProperties = {
  background: theme.colors.surface,
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: 14,
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
};

const monthHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};

const monthLabelStyle: React.CSSProperties = {
  fontFamily: theme.fonts.brand,
  fontSize: 12,
  fontWeight: 600,
  color: theme.colors.text.primary,
  letterSpacing: '-0.01em',
};

const navButtonStyle: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 8,
  border: 'none',
  background: 'rgba(255, 255, 255, 0.06)',
  color: theme.colors.text.primary,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  padding: 0,
};

const weekdayRowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(7, 1fr)',
  textAlign: 'center',
};

const weekdayCellStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 600,
  color: theme.colors.text.muted,
  lineHeight: '16px',
};

const daysGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(7, 1fr)',
  gap: 2,
};

const emptyCellStyle: React.CSSProperties = {
  height: 24,
};

const dayCellStyle: React.CSSProperties = {
  height: 24,
  borderRadius: 7,
  border: 'none',
  fontFamily: theme.fonts.display,
  fontVariantNumeric: 'tabular-nums',
  fontSize: 11,
  padding: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const timeBarStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 4,
  paddingTop: 8,
  borderTop: '1px solid rgba(255, 255, 255, 0.06)',
};

const stepperGroupStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 2,
  background: 'rgba(255, 255, 255, 0.05)',
  border: '1px solid rgba(255, 255, 255, 0.07)',
  borderRadius: 8,
  padding: 2,
  height: 28,
  boxSizing: 'border-box',
};

const stepBtnStyle: React.CSSProperties = {
  width: 22,
  height: 22,
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  color: theme.colors.text.secondary,
  fontSize: 13,
  fontWeight: 600,
  lineHeight: 1,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 0,
};

const timeValueStyle: React.CSSProperties = {
  minWidth: 22,
  textAlign: 'center',
  fontFamily: theme.fonts.display,
  fontVariantNumeric: 'tabular-nums',
  fontSize: 12,
  fontWeight: 600,
  color: theme.colors.text.primary,
};

const colonStyle: React.CSSProperties = {
  color: theme.colors.text.muted,
  fontSize: 12,
  fontWeight: 700,
};

const periodGroupStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  padding: 2,
  borderRadius: 8,
  background: 'rgba(255, 255, 255, 0.05)',
  border: '1px solid rgba(255, 255, 255, 0.07)',
  height: 28,
  boxSizing: 'border-box',
};

const periodBtnStyle = (selected: boolean): React.CSSProperties => ({
  height: 22,
  padding: '0 7px',
  borderRadius: 6,
  border: 'none',
  background: selected ? theme.colors.focus.primary : 'transparent',
  color: selected ? '#FFFFFF' : 'rgba(255, 255, 255, 0.55)',
  fontFamily: theme.fonts.display,
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
});

export default DateTimeField;
