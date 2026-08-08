import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { DEFAULT_CONFIG, DEFAULT_TEMPLATES, DEFAULT_TIMER } from './defaults.js';
import type {
  AppSnapshot,
  BlindTemplate,
  ControlCommand,
  LeaderboardEntry,
  PersistedState,
  TimerState,
  TournamentConfig,
} from './types.js';
import {
  compareLeaderboardEntries,
  leaderboardNameKey,
  validateChampionshipCount,
  validateConfig,
  validateLeaderboardEntry,
  validateLeaderboardName,
  validateTemplateImport,
} from './validation.js';

const MAX_REMAINING_MS = 24 * 60 * 60 * 1000;

export interface EngineSeed {
  state?: PersistedState | null;
  templates?: BlindTemplate[] | null;
  leaderboard?: LeaderboardEntry[] | null;
  now?: () => number;
}

export class TournamentEngine extends EventEmitter {
  private config: TournamentConfig;
  private timer: TimerState;
  private templates: BlindTemplate[];
  private leaderboard: LeaderboardEntry[];
  private readonly now: () => number;

  constructor(seed: EngineSeed = {}) {
    super();
    this.now = seed.now ?? Date.now;
    this.config = this.restoreConfig(seed.state?.config);
    this.timer = this.restoreTimer(seed.state?.timer);
    this.templates = this.restoreTemplates(seed.templates);
    this.leaderboard = this.restoreLeaderboard(seed.leaderboard);
  }

  snapshot(at = this.now()): AppSnapshot {
    return {
      config: structuredClone(this.config),
      timer: this.timerAt(at),
      templates: structuredClone(this.templates),
      leaderboard: structuredClone(this.leaderboard),
      serverNow: at,
    };
  }

  persistedState(at = this.now()): PersistedState {
    const timer = this.timerAt(at);
    return {
      schemaVersion: 1,
      config: structuredClone(this.config),
      timer,
      savedAt: at,
    };
  }

  getTemplates(): BlindTemplate[] {
    return structuredClone(this.templates);
  }

  getLeaderboard(): LeaderboardEntry[] {
    return structuredClone(this.leaderboard);
  }

  dispatch(command: ControlCommand): void {
    switch (command.type) {
      case 'timer:start': return this.start();
      case 'timer:pause': return this.pause();
      case 'timer:reset': return this.reset();
      case 'level:previous': return this.moveTo(this.timer.currentLevelIndex - 1);
      case 'level:next': return this.moveTo(this.timer.currentLevelIndex + 1);
      case 'level:manual-advance': return this.manualAdvance();
      case 'level:jump': return this.moveTo(command.index);
      case 'time:adjust': return this.adjustTime(command.deltaMs);
      case 'config:update': return this.updateConfig(command.config);
      case 'template:save': return this.saveTemplate(command.name);
      case 'template:load': return this.loadTemplate(command.id);
      case 'template:rename': return this.renameTemplate(command.id, command.name);
      case 'template:delete': return this.deleteTemplate(command.id);
      case 'template:import': return this.importTemplate(command.template);
      case 'leaderboard:add': return this.addLeaderboardEntry(command.name);
      case 'leaderboard:update': return this.updateLeaderboardEntry(command.id, command.name, command.championshipCount);
      case 'leaderboard:delete': return this.deleteLeaderboardEntry(command.id);
    }
  }

  tick(at = this.now()): boolean {
    if (this.timer.status !== 'running' || this.timer.endAt === null || at < this.timer.endAt) return false;
    let boundary = this.timer.endAt;
    let changed = false;
    while (at >= boundary && this.timer.status === 'running') {
      this.emit('alert', { type: 'level-end', at: boundary });
      if (!this.config.autoAdvance) {
        this.timer = { ...this.timer, status: 'paused', remainingMs: 0, endAt: null, version: this.timer.version + 1 };
        changed = true;
        break;
      }
      if (this.timer.currentLevelIndex >= this.config.levels.length - 1) {
        this.timer = { ...this.timer, status: 'finished', remainingMs: 0, endAt: null, version: this.timer.version + 1 };
        changed = true;
        break;
      }
      const nextIndex = this.timer.currentLevelIndex + 1;
      const duration = this.config.levels[nextIndex].durationSec * 1000;
      boundary += duration;
      this.timer = {
        currentLevelIndex: nextIndex,
        status: 'running',
        remainingMs: Math.max(0, boundary - at),
        endAt: boundary,
        version: this.timer.version + 1,
      };
      changed = true;
    }
    if (changed) this.emit('change', this.snapshot(at));
    return changed;
  }

  private start(): void {
    if (this.timer.status === 'running') return;
    if (this.timer.status === 'finished') throw new Error('比赛已结束，请先重置当前级别');
    if (this.timer.remainingMs <= 0) throw new Error('当前级别时间为零，请重置或调整时间');
    const at = this.now();
    this.timer = {
      ...this.timer,
      status: 'running',
      endAt: at + this.timer.remainingMs,
      version: this.timer.version + 1,
    };
    this.changed(at);
  }

  private pause(): void {
    if (this.timer.status !== 'running') return;
    const at = this.now();
    this.timer = {
      ...this.timer,
      status: 'paused',
      remainingMs: Math.max(0, (this.timer.endAt ?? at) - at),
      endAt: null,
      version: this.timer.version + 1,
    };
    this.changed(at);
  }

  private reset(): void {
    const duration = this.config.levels[this.timer.currentLevelIndex].durationSec * 1000;
    this.timer = {
      ...this.timer,
      status: 'paused',
      remainingMs: duration,
      endAt: null,
      version: this.timer.version + 1,
    };
    this.changed();
  }

  private moveTo(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.config.levels.length) throw new Error('目标级别不存在');
    if (index === this.timer.currentLevelIndex) return;
    const at = this.now();
    const running = this.timer.status === 'running';
    const remainingMs = this.config.levels[index].durationSec * 1000;
    this.timer = {
      currentLevelIndex: index,
      status: running ? 'running' : 'paused',
      remainingMs,
      endAt: running ? at + remainingMs : null,
      version: this.timer.version + 1,
    };
    this.changed(at);
  }

  private manualAdvance(): void {
    const nextIndex = this.timer.currentLevelIndex + 1;
    if (nextIndex >= this.config.levels.length) throw new Error('当前已经是最后一级，无法继续升盲');
    const at = this.now();
    const remainingMs = this.config.levels[nextIndex].durationSec * 1000;
    this.timer = {
      currentLevelIndex: nextIndex,
      status: 'running',
      remainingMs,
      endAt: at + remainingMs,
      version: this.timer.version + 1,
    };
    this.emit('alert', { type: 'manual-advance', at });
    this.changed(at);
  }

  private adjustTime(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || !Number.isInteger(deltaMs) || Math.abs(deltaMs) > MAX_REMAINING_MS) {
      throw new Error('时间调整数值无效');
    }
    const at = this.now();
    if (this.timer.status === 'running') {
      const endAt = Math.max(at, Math.min(at + MAX_REMAINING_MS, (this.timer.endAt ?? at) + deltaMs));
      this.timer = { ...this.timer, endAt, remainingMs: endAt - at, version: this.timer.version + 1 };
      if (endAt === at) this.tick(at);
      else this.changed(at);
      return;
    }
    const remainingMs = Math.max(0, Math.min(MAX_REMAINING_MS, this.timer.remainingMs + deltaMs));
    this.timer = { ...this.timer, status: 'paused', remainingMs, endAt: null, version: this.timer.version + 1 };
    this.changed(at);
  }

  private updateConfig(input: TournamentConfig): void {
    const next = validateConfig(input);
    const currentId = this.config.levels[this.timer.currentLevelIndex]?.id;
    const nextIndex = next.levels.findIndex((level) => level.id === currentId);
    this.config = next;
    if (nextIndex >= 0) {
      this.timer.currentLevelIndex = nextIndex;
    } else {
      const safeIndex = Math.min(this.timer.currentLevelIndex, next.levels.length - 1);
      this.timer = {
        currentLevelIndex: safeIndex,
        status: 'paused',
        remainingMs: next.levels[safeIndex].durationSec * 1000,
        endAt: null,
        version: this.timer.version + 1,
      };
    }
    this.changed();
  }

  private saveTemplate(name: string): void {
    const cleanName = this.validateTemplateName(name);
    const id = randomUUID();
    this.templates.push({
      id,
      name: cleanName,
      levels: structuredClone(this.config.levels),
      autoAdvance: this.config.autoAdvance,
      soundEnabled: this.config.soundEnabled,
      updatedAt: new Date(this.now()).toISOString(),
    });
    this.config.activeTemplateId = id;
    this.changed();
    this.emit('templates-change');
  }

  private loadTemplate(id: string): void {
    const template = this.getTemplate(id);
    this.config = {
      ...this.config,
      levels: structuredClone(template.levels),
      autoAdvance: template.autoAdvance,
      soundEnabled: template.soundEnabled,
      activeTemplateId: template.id,
    };
    this.timer = {
      currentLevelIndex: 0,
      status: 'paused',
      remainingMs: template.levels[0].durationSec * 1000,
      endAt: null,
      version: this.timer.version + 1,
    };
    this.changed();
  }

  private renameTemplate(id: string, name: string): void {
    const template = this.getTemplate(id);
    template.name = this.validateTemplateName(name);
    template.updatedAt = new Date(this.now()).toISOString();
    this.changed();
    this.emit('templates-change');
  }

  private deleteTemplate(id: string): void {
    const index = this.templates.findIndex((template) => template.id === id);
    if (index < 0) throw new Error('模板不存在');
    this.templates.splice(index, 1);
    if (this.config.activeTemplateId === id) this.config.activeTemplateId = null;
    this.changed();
    this.emit('templates-change');
  }

  private importTemplate(input: unknown): void {
    const imported = validateTemplateImport(input);
    const id = randomUUID();
    const template: BlindTemplate = {
      ...imported,
      id,
      updatedAt: new Date(this.now()).toISOString(),
    };
    this.templates.push(template);
    this.loadTemplate(id);
    this.emit('templates-change');
  }

  private addLeaderboardEntry(name: string): void {
    const cleanName = validateLeaderboardName(name);
    this.assertLeaderboardNameAvailable(cleanName);
    this.leaderboard.push({ id: randomUUID(), name: cleanName, championshipCount: 0 });
    this.leaderboard.sort(compareLeaderboardEntries);
    this.changed();
    this.emit('leaderboard-change');
  }

  private updateLeaderboardEntry(id: string, name: string, championshipCount: number): void {
    const entry = this.getLeaderboardEntry(id);
    const cleanName = validateLeaderboardName(name);
    const cleanCount = validateChampionshipCount(championshipCount);
    this.assertLeaderboardNameAvailable(cleanName, entry.id);
    entry.name = cleanName;
    entry.championshipCount = cleanCount;
    this.leaderboard.sort(compareLeaderboardEntries);
    this.changed();
    this.emit('leaderboard-change');
  }

  private deleteLeaderboardEntry(id: string): void {
    const index = this.leaderboard.findIndex((entry) => entry.id === id);
    if (index < 0) throw new Error('排行榜玩家不存在');
    this.leaderboard.splice(index, 1);
    this.changed();
    this.emit('leaderboard-change');
  }

  private timerAt(at: number): TimerState {
    if (this.timer.status !== 'running' || this.timer.endAt === null) return structuredClone(this.timer);
    return { ...this.timer, remainingMs: Math.max(0, this.timer.endAt - at) };
  }

  private changed(at = this.now()): void {
    this.emit('change', this.snapshot(at));
  }

  private getTemplate(id: string): BlindTemplate {
    const template = this.templates.find((item) => item.id === id);
    if (!template) throw new Error('模板不存在');
    return template;
  }

  private getLeaderboardEntry(id: string): LeaderboardEntry {
    const entry = this.leaderboard.find((item) => item.id === id);
    if (!entry) throw new Error('排行榜玩家不存在');
    return entry;
  }

  private assertLeaderboardNameAvailable(name: string, exceptId?: string): void {
    const key = leaderboardNameKey(name);
    if (this.leaderboard.some((entry) => entry.id !== exceptId && leaderboardNameKey(entry.name) === key)) {
      throw new Error('该玩家已存在于排行榜');
    }
  }

  private validateTemplateName(name: string): string {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean || clean.length > 40) throw new Error('模板名称不能为空，且不能超过 40 个字符');
    return clean;
  }

  private restoreConfig(config?: TournamentConfig): TournamentConfig {
    try {
      return config ? validateConfig(config) : structuredClone(DEFAULT_CONFIG);
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  private restoreTimer(timer?: TimerState): TimerState {
    if (!timer || !Number.isInteger(timer.currentLevelIndex) || timer.currentLevelIndex < 0 || timer.currentLevelIndex >= this.config.levels.length) {
      return structuredClone(DEFAULT_TIMER);
    }
    const max = this.config.levels[timer.currentLevelIndex].durationSec * 1000;
    return {
      currentLevelIndex: timer.currentLevelIndex,
      status: timer.status === 'finished' ? 'finished' : 'paused',
      remainingMs: Math.max(0, Math.min(MAX_REMAINING_MS, Number.isFinite(timer.remainingMs) ? timer.remainingMs : max)),
      endAt: null,
      version: Number.isInteger(timer.version) ? timer.version + 1 : 1,
    };
  }

  private restoreTemplates(templates?: BlindTemplate[] | null): BlindTemplate[] {
    if (!Array.isArray(templates)) return structuredClone(DEFAULT_TEMPLATES);
    const valid = templates.filter((template) => {
      try {
        validateTemplateImport(template);
        return typeof template.id === 'string' && typeof template.updatedAt === 'string';
      } catch {
        return false;
      }
    });
    return valid.length ? structuredClone(valid) : structuredClone(DEFAULT_TEMPLATES);
  }

  private restoreLeaderboard(leaderboard?: LeaderboardEntry[] | null): LeaderboardEntry[] {
    if (!Array.isArray(leaderboard)) return [];
    const entries: LeaderboardEntry[] = [];
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const candidate of leaderboard) {
      try {
        const entry = validateLeaderboardEntry(candidate);
        const nameKey = leaderboardNameKey(entry.name);
        if (ids.has(entry.id) || names.has(nameKey)) continue;
        ids.add(entry.id);
        names.add(nameKey);
        entries.push(entry);
      } catch {
        // Ignore damaged entries while preserving the rest of the leaderboard.
      }
    }
    return entries.sort(compareLeaderboardEntries);
  }
}
