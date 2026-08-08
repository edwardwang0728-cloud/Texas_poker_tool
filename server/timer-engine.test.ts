import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, DEFAULT_TIMER } from './defaults.js';
import { TournamentEngine } from './timer-engine.js';
import type { PersistedState, TournamentConfig } from './types.js';
import { validateConfig, validateTemplateImport } from './validation.js';

function createClock() {
  let value = 1_000_000;
  return { now: () => value, advance: (milliseconds: number) => { value += milliseconds; } };
}

describe('TournamentEngine', () => {
  it('starts, pauses, resumes and resets with a server-authoritative clock', () => {
    const clock = createClock();
    const engine = new TournamentEngine({ now: clock.now });
    engine.dispatch({ type: 'timer:start' });
    expect(engine.snapshot().timer.status).toBe('running');
    clock.advance(65_000);
    expect(engine.snapshot().timer.remainingMs).toBe(DEFAULT_CONFIG.levels[0].durationSec * 1000 - 65_000);

    engine.dispatch({ type: 'timer:pause' });
    const paused = engine.snapshot().timer.remainingMs;
    clock.advance(30_000);
    expect(engine.snapshot().timer.remainingMs).toBe(paused);

    engine.dispatch({ type: 'timer:start' });
    clock.advance(10_000);
    expect(engine.snapshot().timer.remainingMs).toBe(paused - 10_000);
    engine.dispatch({ type: 'timer:reset' });
    expect(engine.snapshot().timer).toMatchObject({ status: 'paused', remainingMs: 15 * 60 * 1000, endAt: null });
  });

  it('auto-advances through blind and break levels and finishes without looping', () => {
    const clock = createClock();
    const engine = new TournamentEngine({ now: clock.now });
    const config: TournamentConfig = {
      ...structuredClone(DEFAULT_CONFIG),
      levels: [
        { id: 'a', type: 'blind', durationSec: 2, smallBlind: 10, bigBlind: 20, ante: 0, label: '' },
        { id: 'b', type: 'break', durationSec: 2, smallBlind: 0, bigBlind: 0, ante: 0, label: '休息' },
        { id: 'c', type: 'blind', durationSec: 2, smallBlind: 20, bigBlind: 40, ante: 0, label: '' },
      ],
      activeTemplateId: null,
    };
    engine.dispatch({ type: 'config:update', config });
    engine.dispatch({ type: 'timer:reset' });
    engine.dispatch({ type: 'timer:start' });

    clock.advance(2_100);
    engine.tick();
    expect(engine.snapshot().timer).toMatchObject({ currentLevelIndex: 1, status: 'running' });
    clock.advance(4_100);
    engine.tick();
    expect(engine.snapshot().timer).toMatchObject({ currentLevelIndex: 2, status: 'finished', remainingMs: 0 });
  });

  it('stops at zero when auto advance is disabled', () => {
    const clock = createClock();
    const engine = new TournamentEngine({ now: clock.now });
    engine.dispatch({ type: 'config:update', config: { ...structuredClone(DEFAULT_CONFIG), autoAdvance: false } });
    engine.dispatch({ type: 'timer:start' });
    clock.advance(15 * 60 * 1000);
    engine.tick();
    expect(engine.snapshot().timer).toMatchObject({ currentLevelIndex: 0, status: 'paused', remainingMs: 0 });
  });

  it('preserves remaining time when the current level duration is edited', () => {
    const clock = createClock();
    const engine = new TournamentEngine({ now: clock.now });
    engine.dispatch({ type: 'timer:start' });
    clock.advance(20_000);
    const before = engine.snapshot().timer.remainingMs;
    const config = structuredClone(engine.snapshot().config);
    config.levels[0].durationSec = 60 * 60;
    engine.dispatch({ type: 'config:update', config });
    expect(engine.snapshot().timer.remainingMs).toBe(before);
    engine.dispatch({ type: 'timer:reset' });
    expect(engine.snapshot().timer.remainingMs).toBe(60 * 60 * 1000);
  });

  it('updates and persists the display theme with tournament settings', () => {
    const engine = new TournamentEngine();
    engine.dispatch({ type: 'config:update', config: { ...structuredClone(DEFAULT_CONFIG), visualTheme: 'gold' } });
    expect(engine.snapshot().config.visualTheme).toBe('gold');
    expect(engine.persistedState().config.visualTheme).toBe('gold');
  });

  it('manually advances to the next level and starts a fresh full countdown', () => {
    const clock = createClock();
    const engine = new TournamentEngine({ now: clock.now });
    engine.dispatch({ type: 'timer:start' });
    clock.advance(5 * 60 * 1000);
    expect(engine.snapshot().timer.remainingMs).toBe(10 * 60 * 1000);

    engine.dispatch({ type: 'timer:pause' });
    engine.dispatch({ type: 'level:manual-advance' });
    expect(engine.snapshot().timer).toMatchObject({
      currentLevelIndex: 1,
      status: 'running',
      remainingMs: DEFAULT_CONFIG.levels[1].durationSec * 1000,
      endAt: clock.now() + DEFAULT_CONFIG.levels[1].durationSec * 1000,
    });
  });

  it('rejects manual advance from the final level', () => {
    const engine = new TournamentEngine();
    engine.dispatch({ type: 'level:jump', index: DEFAULT_CONFIG.levels.length - 1 });
    expect(() => engine.dispatch({ type: 'level:manual-advance' })).toThrow(/最后一级/);
  });

  it('restores a previously running timer as paused', () => {
    const state: PersistedState = {
      schemaVersion: 1,
      config: structuredClone(DEFAULT_CONFIG),
      timer: { ...structuredClone(DEFAULT_TIMER), status: 'running', remainingMs: 123_000, endAt: 999_999 },
      savedAt: 1,
    };
    const engine = new TournamentEngine({ state });
    expect(engine.snapshot().timer).toMatchObject({ status: 'paused', remainingMs: 123_000, endAt: null });
  });

  it('ignores duplicate start and pause commands', () => {
    const engine = new TournamentEngine();
    engine.dispatch({ type: 'timer:start' });
    const version = engine.snapshot().timer.version;
    engine.dispatch({ type: 'timer:start' });
    expect(engine.snapshot().timer.version).toBe(version);
    engine.dispatch({ type: 'timer:pause' });
    const pausedVersion = engine.snapshot().timer.version;
    engine.dispatch({ type: 'timer:pause' });
    expect(engine.snapshot().timer.version).toBe(pausedVersion);
  });

  it('adds, updates, sorts and deletes leaderboard players', () => {
    const engine = new TournamentEngine();
    engine.dispatch({ type: 'leaderboard:add', name: '  Alice  ' });
    engine.dispatch({ type: 'leaderboard:add', name: '张三' });
    const alice = engine.snapshot().leaderboard.find((entry) => entry.name === 'Alice');
    const zhang = engine.snapshot().leaderboard.find((entry) => entry.name === '张三');
    expect(alice).toBeDefined();
    expect(zhang).toBeDefined();

    engine.dispatch({ type: 'leaderboard:update', id: zhang!.id, name: '张三', championshipCount: 2 });
    engine.dispatch({ type: 'leaderboard:update', id: alice!.id, name: 'Alice', championshipCount: 4 });
    expect(engine.snapshot().leaderboard.map(({ name, championshipCount }) => ({ name, championshipCount }))).toEqual([
      { name: 'Alice', championshipCount: 4 },
      { name: '张三', championshipCount: 2 },
    ]);

    engine.dispatch({ type: 'leaderboard:delete', id: alice!.id });
    expect(engine.snapshot().leaderboard).toHaveLength(1);
    expect(engine.snapshot().leaderboard[0].name).toBe('张三');
  });

  it('validates leaderboard names and championship counts', () => {
    const engine = new TournamentEngine();
    engine.dispatch({ type: 'leaderboard:add', name: 'Alice' });
    const alice = engine.snapshot().leaderboard[0];
    expect(() => engine.dispatch({ type: 'leaderboard:add', name: ' alice ' })).toThrow(/已存在/);
    expect(() => engine.dispatch({ type: 'leaderboard:add', name: '   ' })).toThrow(/玩家姓名/);
    expect(() => engine.dispatch({ type: 'leaderboard:update', id: alice.id, name: 'Alice', championshipCount: -1 })).toThrow(/冠军次数/);
    expect(() => engine.dispatch({ type: 'leaderboard:update', id: alice.id, name: 'Alice', championshipCount: 10_000 })).toThrow(/冠军次数/);
  });

  it('keeps the leaderboard unchanged when the timer resets or a template loads', () => {
    const engine = new TournamentEngine();
    engine.dispatch({ type: 'leaderboard:add', name: '长期玩家' });
    const player = engine.snapshot().leaderboard[0];
    engine.dispatch({ type: 'leaderboard:update', id: player.id, name: player.name, championshipCount: 7 });
    engine.dispatch({ type: 'timer:reset' });
    engine.dispatch({ type: 'template:load', id: 'starter-template' });
    expect(engine.snapshot().leaderboard).toEqual([{ ...player, championshipCount: 7 }]);
  });
});

describe('validation', () => {
  it('defaults legacy configs to the red theme and rejects unknown themes', () => {
    const legacy = structuredClone(DEFAULT_CONFIG) as Partial<TournamentConfig>;
    delete legacy.visualTheme;
    expect(validateConfig(legacy).visualTheme).toBe('red');
    expect(() => validateConfig({ ...structuredClone(DEFAULT_CONFIG), visualTheme: 'neon' })).toThrow(/视觉主题/);
  });

  it('rejects invalid chip values, duration and structures without a blind level', () => {
    const config = structuredClone(DEFAULT_CONFIG);
    config.levels[0].bigBlind = -1;
    expect(() => validateConfig(config)).toThrow(/大盲/);

    const breakOnly = structuredClone(DEFAULT_CONFIG);
    breakOnly.levels = [{ id: 'break', type: 'break', durationSec: 60, smallBlind: 0, bigBlind: 0, ante: 0, label: '休息' }];
    expect(() => validateConfig(breakOnly)).toThrow(/至少需要一个比赛级别/);
  });

  it('rejects damaged template files', () => {
    expect(() => validateTemplateImport(null)).toThrow(/格式错误/);
    expect(() => validateTemplateImport({ name: '坏模板', levels: 'nope' })).toThrow(/盲注结构/);
  });
});
