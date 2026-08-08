import { describe, expect, it } from 'vitest';
import { rankVisibleLeaderboard } from '../src/lib/leaderboard';
import type { LeaderboardEntry } from '../src/types';

describe('rankVisibleLeaderboard', () => {
  it('filters zero-win players, applies competition ranks and limits the result to five people', () => {
    const entries: LeaderboardEntry[] = [
      { id: 'f', name: 'Frank', championshipCount: 1 },
      { id: 'b', name: 'Bob', championshipCount: 3 },
      { id: 'z', name: 'Zero', championshipCount: 0 },
      { id: 'e', name: 'Eve', championshipCount: 1 },
      { id: 'a', name: 'Alice', championshipCount: 3 },
      { id: 'd', name: 'David', championshipCount: 1 },
      { id: 'c', name: 'Carol', championshipCount: 2 },
    ];

    expect(rankVisibleLeaderboard(entries)).toEqual([
      { id: 'a', name: 'Alice', championshipCount: 3, rank: 1 },
      { id: 'b', name: 'Bob', championshipCount: 3, rank: 1 },
      { id: 'c', name: 'Carol', championshipCount: 2, rank: 3 },
      { id: 'd', name: 'David', championshipCount: 1, rank: 4 },
      { id: 'e', name: 'Eve', championshipCount: 1, rank: 4 },
    ]);
  });
});
