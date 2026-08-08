import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { BlindTemplate, LeaderboardEntry, PersistedState } from './types.js';

export class JsonPersistence {
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly dataDir: string) {}

  async loadState(): Promise<PersistedState | null> {
    return this.readJson<PersistedState>('state.json');
  }

  async loadTemplates(): Promise<BlindTemplate[] | null> {
    return this.readJson<BlindTemplate[]>('templates.json');
  }

  async loadLeaderboard(): Promise<LeaderboardEntry[] | null> {
    return this.readJson<LeaderboardEntry[]>('leaderboard.json');
  }

  saveState(state: PersistedState): Promise<void> {
    return this.enqueue('state.json', state);
  }

  saveTemplates(templates: BlindTemplate[]): Promise<void> {
    return this.enqueue('templates.json', templates);
  }

  saveLeaderboard(leaderboard: LeaderboardEntry[]): Promise<void> {
    return this.enqueue('leaderboard.json', leaderboard);
  }

  async flush(): Promise<void> {
    await this.writeQueue;
  }

  private async readJson<T>(file: string): Promise<T | null> {
    try {
      return JSON.parse(await readFile(path.join(this.dataDir, file), 'utf8')) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      console.warn(`无法读取 ${file}，将使用默认配置：`, (error as Error).message);
      return null;
    }
  }

  private enqueue(file: string, value: unknown): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(this.dataDir, { recursive: true });
      const target = path.join(this.dataDir, file);
      const temporary = `${target}.${process.pid}.tmp`;
      await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
      await rename(temporary, target);
    });
    return this.writeQueue;
  }
}
