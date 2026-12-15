import { create } from 'zustand';
import { ActivityProvenance, NativeBridge } from '../services/nativeBridge';

export type ActivityOrigin = 'timer' | 'manual' | 'agent';
export type DurationSource = 'observed' | 'user_supplied' | 'inferred';

export interface LogActivityOptions extends ActivityProvenance {
  origin?: ActivityOrigin;
  durationSource?: DurationSource;
  timestamp?: number;
}

export interface SessionLog {
  id: string;
  timestamp: number;
  durationSeconds: number;
  taskId: string | null;
  taskTitle: string | null;
  tag: string | null;
  projectId?: string | null;
  isCompletion?: boolean;
  estimatedPomos?: number;
  snapshotFocusDuration?: number;
  origin?: ActivityOrigin;
  durationSource?: DurationSource;
  createdAt?: number;
  startedAt?: number;
  endedAt?: number;
  proposalId?: string;
}

export interface ReportsData {
  dailyStats: { date: string; hours: number }[];
  projectDistribution: { name: string; value: number }[];
  totalFocusTime: number;
  totalSessions: number;
  taskBreakdown: { title: string; tag: string; duration: number; estimatedPomos: number; avgSnapshotDuration: number; date: string }[];
  streak: number;
}

export type LogActivityResult =
  | { ok: true }
  | { ok: false; code?: string; message: string };

export const formatLogActivityError = (code?: string, fallback?: string): string => {
  switch (code) {
    case 'activity_overlap':
      return 'Overlaps a session you already logged.';
    case 'duplicate_activity':
      return 'This session was already logged.';
    case 'not_found':
      return 'The selected task or project no longer exists.';
    case 'validation_error':
      if (fallback && fallback.toLowerCase().includes('future')) {
        return 'Manual time cannot be in the future.';
      }
      return fallback || 'Check the time entry details and try again.';
    default:
      return fallback || 'Could not log time. Try again.';
  }
};

interface StatsStore {
  reports: ReportsData | null;
  logs: SessionLog[]; // Local cache of recent logs for optimistic updates and testing
  
  // Actions
  logActivity: (duration: number, taskId: string | null, taskTitle: string | null, tag: string | null, isCompletion?: boolean, projectId?: string | null, estimatedPomos?: number, snapshotFocusDuration?: number, options?: LogActivityOptions) => void;
  logManualActivity: (duration: number, taskId: string | null, taskTitle: string | null, tag: string | null, projectId?: string | null, estimatedPomos?: number, snapshotFocusDuration?: number, options?: LogActivityOptions) => Promise<LogActivityResult>;
  fetchReports: () => void;
  hydrateReports: (data: ReportsData) => void;
}

export const useStatsStore = create<StatsStore>((set, get) => ({
  reports: null,
  logs: [],

  logActivity: (duration, taskId, taskTitle, tag, isCompletion = false, projectId = null, estimatedPomos = 1, snapshotFocusDuration = 1500, options = {}) => {
    const createdAt = options.createdAt ?? Date.now();
    const provenance: ActivityProvenance = {
      origin: options.origin ?? 'timer',
      durationSource: options.durationSource ?? 'observed',
      createdAt,
      startedAt: options.startedAt,
      endedAt: options.endedAt,
      proposalId: options.proposalId,
    };
    const newLog: SessionLog = {
      id: crypto.randomUUID(),
      timestamp: options.timestamp ?? options.startedAt ?? createdAt,
      durationSeconds: duration,
      taskId,
      taskTitle,
      tag,
      projectId,
      isCompletion,
      estimatedPomos,
      snapshotFocusDuration,
      ...provenance,
    };

    // Update local state for immediate feedback
    set((state) => ({
      logs: [...state.logs, newLog],
    }));

    // Native call for permanent SQLite storage
    NativeBridge.db_logActivity(duration, taskId, taskTitle, tag, isCompletion, projectId, estimatedPomos, snapshotFocusDuration, provenance);
  },

  logManualActivity: (duration, taskId, taskTitle, tag, projectId = null, estimatedPomos = 1, snapshotFocusDuration = 1500, options = {}) => {
    const createdAt = options.createdAt ?? Date.now();
    const requestId = crypto.randomUUID();
    const provenance: ActivityProvenance = {
      origin: options.origin ?? 'manual',
      durationSource: options.durationSource ?? 'user_supplied',
      createdAt,
      startedAt: options.startedAt,
      endedAt: options.endedAt,
      proposalId: options.proposalId,
    };
    const newLog: SessionLog = {
      id: requestId,
      timestamp: options.timestamp ?? options.startedAt ?? createdAt,
      durationSeconds: duration,
      taskId,
      taskTitle,
      tag,
      projectId,
      isCompletion: false,
      estimatedPomos,
      snapshotFocusDuration,
      ...provenance,
    };

    return new Promise<LogActivityResult>((resolve) => {
      let settled = false;
      const cleanup = () => {
        window.removeEventListener('native:db_logActivityResult', handleResult);
        window.clearTimeout(timeoutId);
      };

      const handleResult = (event: Event) => {
        const detail = (event as CustomEvent).detail ?? {};
        if (detail.requestId !== requestId || settled) return;
        settled = true;
        cleanup();
        if (detail.success) {
          set((state) => ({
            logs: [...state.logs, newLog],
          }));
          get().fetchReports();
          resolve({ ok: true });
        } else {
          resolve({
            ok: false,
            code: typeof detail.code === 'string' ? detail.code : undefined,
            message: formatLogActivityError(
              typeof detail.code === 'string' ? detail.code : undefined,
              typeof detail.error === 'string' ? detail.error : undefined
            ),
          });
        }
      };

      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          ok: false,
          code: 'timeout',
          message: 'Could not save time entry. Try again.',
        });
      }, 8000);

      window.addEventListener('native:db_logActivityResult', handleResult);
      NativeBridge.db_logActivity(
        duration,
        taskId,
        taskTitle,
        tag,
        false,
        projectId,
        estimatedPomos,
        snapshotFocusDuration,
        provenance,
        requestId
      );
    });
  },

  fetchReports: () => {
    NativeBridge.db_getReports();
  },

  hydrateReports: (data) => {
    set({ reports: data });
  },
}));

// Helper Selectors for Dashboard
export const selectDailyFocusStats = (state: StatsStore) => {
  if (state.reports) return state.reports.dailyStats;
  
  // Fallback to local logs (useful for tests and offline preview)
  const days: Record<string, number> = {};
  state.logs.forEach(log => {
    const date = new Date(log.timestamp).toLocaleDateString();
    days[date] = (days[date] || 0) + (log.durationSeconds / 3600);
  });
  return Object.entries(days).map(([date, hours]) => ({ date, hours }));
};

export const selectProjectDistribution = (state: StatsStore) => {
  if (state.reports) return state.reports.projectDistribution;

  const projects: Record<string, number> = {};
  state.logs.forEach(log => {
    const label = log.tag || 'Untagged';
    projects[label] = (projects[label] || 0) + (log.durationSeconds / 3600);
  });
  return Object.entries(projects).map(([name, value]) => ({ name, value }));
};

export const selectTotalFocusTime = (state: StatsStore) => {
  if (state.reports) return state.reports.totalFocusTime;
  return state.logs.reduce((acc, log) => acc + log.durationSeconds, 0);
};

export const selectTotalSessions = (state: StatsStore) => {
  if (state.reports) return state.reports.totalSessions;
  return state.logs.filter(log => log.isCompletion).length;
};

export const selectTaskBreakdown = (state: StatsStore) => {
  if (state.reports) return state.reports.taskBreakdown;

  const taskMap: Record<string, { title: string; tag: string; duration: number; estimatedPomos: number; avgSnapshotDuration: number; date: string }> = {};
  state.logs.forEach(log => {
    if (!log.taskId) return;
    if (!taskMap[log.taskId]) {
      taskMap[log.taskId] = { 
        title: log.taskTitle || 'Untitled Task',
        tag: log.tag || 'Untagged',
        duration: 0,
        estimatedPomos: log.estimatedPomos || 1,
        avgSnapshotDuration: log.snapshotFocusDuration || 1500,
        date: new Date(log.timestamp).toISOString().split('T')[0]
      };
    }
    taskMap[log.taskId].duration += log.durationSeconds;
  });
  return Object.values(taskMap).sort((a, b) => b.duration - a.duration);
};

export const selectStreak = (state: StatsStore) => {
  if (state.reports) return state.reports.streak;
  
  if (state.logs.length === 0) return 0;
  const uniqueDays = Array.from(new Set(
    state.logs.map(log => new Date(log.timestamp).toDateString())
  )).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

  let streak = 0;
  let current = new Date();
  for (const day of uniqueDays) {
    const dayDate = new Date(day);
    const diff = Math.floor((current.getTime() - dayDate.getTime()) / (1000 * 60 * 60 * 24));
    if (diff <= 1) {
      streak++;
      current = dayDate;
    } else {
      break;
    }
  }
  return streak;
};

