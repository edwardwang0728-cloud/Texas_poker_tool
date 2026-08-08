import type { BlindLevel, BlindTemplate, LeaderboardEntry, TournamentConfig } from './types.js';

const MAX_LEVELS = 200;
const MAX_DURATION_SEC = 24 * 60 * 60;
const MAX_CHIPS = 1_000_000_000;
export const MAX_CHAMPIONSHIP_COUNT = 9_999;

function assertText(value: unknown, field: string, maxLength: number): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new Error(`${field}不能为空，且不能超过 ${maxLength} 个字符`);
  }
}

function assertInteger(value: unknown, field: string, min = 0, max = MAX_CHIPS): asserts value is number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new Error(`${field}必须是 ${min} 到 ${max} 之间的整数`);
  }
}

export function validateLevel(input: unknown, index: number): BlindLevel {
  if (!input || typeof input !== 'object') throw new Error(`第 ${index + 1} 个级别格式错误`);
  const level = input as Record<string, unknown>;
  assertText(level.id, `第 ${index + 1} 个级别 ID`, 80);
  if (level.type !== 'blind' && level.type !== 'break') throw new Error(`第 ${index + 1} 个级别类型无效`);
  assertInteger(level.durationSec, `第 ${index + 1} 个级别时长`, 1, MAX_DURATION_SEC);
  assertInteger(level.smallBlind, `第 ${index + 1} 个级别小盲`);
  assertInteger(level.bigBlind, `第 ${index + 1} 个级别大盲`);
  assertInteger(level.ante, `第 ${index + 1} 个级别 Ante`);
  if (typeof level.label !== 'string' || level.label.length > 40) throw new Error(`第 ${index + 1} 个级别名称不能超过 40 个字符`);
  if (level.type === 'blind' && level.bigBlind < level.smallBlind) throw new Error(`第 ${index + 1} 个级别大盲不能小于小盲`);

  return {
    id: level.id.trim(),
    type: level.type,
    durationSec: level.durationSec,
    smallBlind: level.type === 'break' ? 0 : level.smallBlind,
    bigBlind: level.type === 'break' ? 0 : level.bigBlind,
    ante: level.type === 'break' ? 0 : level.ante,
    label: level.label.trim(),
  };
}

export function validateConfig(input: unknown): TournamentConfig {
  if (!input || typeof input !== 'object') throw new Error('比赛配置格式错误');
  const config = input as Record<string, unknown>;
  assertText(config.tournamentName, '比赛名称', 60);
  if (!Array.isArray(config.levels) || config.levels.length === 0 || config.levels.length > MAX_LEVELS) {
    throw new Error(`盲注结构必须包含 1 到 ${MAX_LEVELS} 个级别`);
  }
  const levels = config.levels.map(validateLevel);
  if (!levels.some((level) => level.type === 'blind')) throw new Error('盲注结构至少需要一个比赛级别');
  if (new Set(levels.map((level) => level.id)).size !== levels.length) throw new Error('级别 ID 不能重复');
  if (typeof config.autoAdvance !== 'boolean' || typeof config.soundEnabled !== 'boolean') {
    throw new Error('自动升级或声音设置格式错误');
  }
  const visualTheme = config.visualTheme ?? 'red';
  if (visualTheme !== 'red' && visualTheme !== 'blue' && visualTheme !== 'gold') {
    throw new Error('视觉主题格式错误');
  }
  if (config.activeTemplateId !== null && typeof config.activeTemplateId !== 'string') {
    throw new Error('当前模板格式错误');
  }
  return {
    tournamentName: config.tournamentName.trim(),
    levels,
    autoAdvance: config.autoAdvance,
    soundEnabled: config.soundEnabled,
    visualTheme,
    activeTemplateId: config.activeTemplateId,
  };
}

export function validateTemplateImport(input: unknown): Omit<BlindTemplate, 'id' | 'updatedAt'> {
  if (!input || typeof input !== 'object') throw new Error('模板文件格式错误');
  const raw = input as Record<string, unknown>;
  const payload = raw.template && typeof raw.template === 'object' ? raw.template as Record<string, unknown> : raw;
  assertText(payload.name, '模板名称', 40);
  const config = validateConfig({
    tournamentName: '导入模板',
    levels: payload.levels,
    autoAdvance: payload.autoAdvance ?? true,
    soundEnabled: payload.soundEnabled ?? true,
    activeTemplateId: null,
  });
  return {
    name: payload.name.trim(),
    levels: config.levels,
    autoAdvance: config.autoAdvance,
    soundEnabled: config.soundEnabled,
  };
}

export function validateLeaderboardName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('玩家姓名不能为空，且不能超过 30 个字符');
  const name = value.trim();
  if (!name || name.length > 30) throw new Error('玩家姓名不能为空，且不能超过 30 个字符');
  return name;
}

export function leaderboardNameKey(name: string): string {
  return name.normalize('NFKC').toLocaleLowerCase('zh-CN');
}

export function validateChampionshipCount(value: unknown): number {
  assertInteger(value, '冠军次数', 0, MAX_CHAMPIONSHIP_COUNT);
  return value;
}

export function validateLeaderboardEntry(input: unknown): LeaderboardEntry {
  if (!input || typeof input !== 'object') throw new Error('排行榜玩家格式错误');
  const entry = input as Record<string, unknown>;
  assertText(entry.id, '排行榜玩家 ID', 80);
  return {
    id: entry.id.trim(),
    name: validateLeaderboardName(entry.name),
    championshipCount: validateChampionshipCount(entry.championshipCount),
  };
}

export function compareLeaderboardEntries(left: LeaderboardEntry, right: LeaderboardEntry): number {
  return right.championshipCount - left.championshipCount
    || left.name.localeCompare(right.name, 'zh-CN', { sensitivity: 'base', numeric: true })
    || left.id.localeCompare(right.id);
}
