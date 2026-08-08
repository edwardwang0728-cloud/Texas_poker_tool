import type { LeaderboardEntry } from '../types';

export interface RankedLeaderboardEntry extends LeaderboardEntry {
  rank: number;
}

export function rankVisibleLeaderboard(entries: LeaderboardEntry[], limit = 5): RankedLeaderboardEntry[] {
  const visible = entries
    .filter((entry) => entry.championshipCount > 0)
    .sort((left, right) => right.championshipCount - left.championshipCount
      || left.name.localeCompare(right.name, 'zh-CN', { sensitivity: 'base', numeric: true })
      || left.id.localeCompare(right.id))
    .slice(0, limit);

  return visible.map((entry, index) => ({
    ...entry,
    rank: index > 0 && entry.championshipCount === visible[index - 1].championshipCount
      ? visible.slice(0, index).findIndex((item) => item.championshipCount === entry.championshipCount) + 1
      : index + 1,
  }));
}
