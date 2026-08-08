import type { BlindLevel } from '../types';

export function formatClock(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatBlinds(level?: BlindLevel): string {
  if (!level) return '—';
  if (level.type === 'break') return level.label || '休息时间';
  return `${level.smallBlind.toLocaleString('zh-CN')} / ${level.bigBlind.toLocaleString('zh-CN')}`;
}

export function levelTitle(level: BlindLevel | undefined, index: number): string {
  if (!level) return '比赛结束';
  if (level.type === 'break') return level.label || '休息时间';
  return level.label || `盲注级别 ${index + 1}`;
}

export function createId(prefix = 'level'): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
