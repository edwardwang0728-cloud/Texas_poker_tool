export type LevelType = 'blind' | 'break';
export type VisualTheme = 'red' | 'blue' | 'gold';

export interface BlindLevel {
  id: string;
  type: LevelType;
  durationSec: number;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  label: string;
}

export interface TournamentConfig {
  tournamentName: string;
  levels: BlindLevel[];
  autoAdvance: boolean;
  soundEnabled: boolean;
  visualTheme: VisualTheme;
  activeTemplateId: string | null;
}

export type TimerStatus = 'running' | 'paused' | 'finished';

export interface TimerState {
  currentLevelIndex: number;
  status: TimerStatus;
  remainingMs: number;
  endAt: number | null;
  version: number;
}

export interface BlindTemplate {
  id: string;
  name: string;
  levels: BlindLevel[];
  autoAdvance: boolean;
  soundEnabled: boolean;
  updatedAt: string;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  championshipCount: number;
}

export interface AppSnapshot {
  config: TournamentConfig;
  timer: TimerState;
  templates: BlindTemplate[];
  leaderboard: LeaderboardEntry[];
  serverNow: number;
}

export type ControlCommand =
  | { type: 'timer:start' }
  | { type: 'timer:pause' }
  | { type: 'timer:reset' }
  | { type: 'level:previous' }
  | { type: 'level:next' }
  | { type: 'level:manual-advance' }
  | { type: 'level:jump'; index: number }
  | { type: 'time:adjust'; deltaMs: number }
  | { type: 'config:update'; config: TournamentConfig }
  | { type: 'template:save'; name: string }
  | { type: 'template:load'; id: string }
  | { type: 'template:rename'; id: string; name: string }
  | { type: 'template:delete'; id: string }
  | { type: 'template:import'; template: unknown }
  | { type: 'leaderboard:add'; name: string }
  | { type: 'leaderboard:update'; id: string; name: string; championshipCount: number }
  | { type: 'leaderboard:delete'; id: string };

export interface CommandResult {
  ok: boolean;
  message?: string;
}

export interface BootstrapInfo {
  port: number;
  localOrigins: string[];
  currentOrigin: string;
}
