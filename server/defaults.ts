import type { BlindLevel, BlindTemplate, TournamentConfig, TimerState } from './types.js';

const blind = (id: string, smallBlind: number, bigBlind: number): BlindLevel => ({
  id,
  type: 'blind',
  durationSec: 15 * 60,
  smallBlind,
  bigBlind,
  ante: 0,
  label: '',
});

export const DEFAULT_LEVELS: BlindLevel[] = [
  blind('level-1', 25, 50),
  blind('level-2', 50, 100),
  blind('level-3', 75, 150),
  {
    id: 'break-1',
    type: 'break',
    durationSec: 10 * 60,
    smallBlind: 0,
    bigBlind: 0,
    ante: 0,
    label: '中场休息',
  },
  blind('level-4', 100, 200),
  blind('level-5', 150, 300),
  blind('level-6', 200, 400),
];

export const DEFAULT_CONFIG: TournamentConfig = {
  tournamentName: '周末德州扑克锦标赛',
  levels: structuredClone(DEFAULT_LEVELS),
  autoAdvance: true,
  soundEnabled: true,
  visualTheme: 'red',
  activeTemplateId: 'starter-template',
};

export const DEFAULT_TIMER: TimerState = {
  currentLevelIndex: 0,
  status: 'paused',
  remainingMs: DEFAULT_LEVELS[0].durationSec * 1000,
  endAt: null,
  version: 1,
};

export const DEFAULT_TEMPLATES: BlindTemplate[] = [
  {
    id: 'starter-template',
    name: '示例结构 · 15 分钟',
    levels: structuredClone(DEFAULT_LEVELS),
    autoAdvance: true,
    soundEnabled: true,
    updatedAt: new Date(0).toISOString(),
  },
];
