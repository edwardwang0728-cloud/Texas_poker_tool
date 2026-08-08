import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { io as createClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createPokerServer, type PokerServer } from './app.js';
import type { AppSnapshot } from './types.js';

const running: PokerServer[] = [];
const clients: Socket[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  for (const server of running.splice(0)) await server.stop();
});

function nextSnapshot(socket: Socket): Promise<AppSnapshot> {
  return new Promise((resolve) => socket.once('state:snapshot', resolve));
}

describe('Socket.IO synchronization and persistence', () => {
  it('broadcasts a controller command to multiple connected displays', async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'poker-clock-test-'));
    const server = await createPokerServer({ dataDir });
    running.push(server);
    const port = await server.start(0, '127.0.0.1');
    const control = createClient(`http://127.0.0.1:${port}`);
    const display = createClient(`http://127.0.0.1:${port}`);
    clients.push(control, display);
    await Promise.all([nextSnapshot(control), nextSnapshot(display)]);

    const update = nextSnapshot(display);
    const result = await new Promise<{ ok: boolean }>((resolve) => control.emit('control:command', { type: 'timer:start' }, resolve));
    expect(result.ok).toBe(true);
    expect((await update).timer.status).toBe('running');
  });

  it('persists state atomically and restores it paused after restart', async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'poker-clock-persist-'));
    const first = await createPokerServer({ dataDir });
    running.push(first);
    await first.start(0, '127.0.0.1');
    first.engine.dispatch({ type: 'time:adjust', deltaMs: -60_000 });
    first.engine.dispatch({ type: 'timer:start' });
    await first.stop();
    running.splice(running.indexOf(first), 1);

    const saved = JSON.parse(await readFile(path.join(dataDir, 'state.json'), 'utf8')) as { timer: { status: string } };
    expect(saved.timer.status).toBe('running');

    const second = await createPokerServer({ dataDir });
    running.push(second);
    expect(second.engine.snapshot().timer.status).toBe('paused');
  });

  it('broadcasts leaderboard changes and persists them independently across restarts', async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'poker-leaderboard-test-'));
    const first = await createPokerServer({ dataDir });
    running.push(first);
    const port = await first.start(0, '127.0.0.1');
    const control = createClient(`http://127.0.0.1:${port}`);
    const display = createClient(`http://127.0.0.1:${port}`);
    clients.push(control, display);
    await Promise.all([nextSnapshot(control), nextSnapshot(display)]);

    const addedSnapshot = nextSnapshot(display);
    const added = await new Promise<{ ok: boolean }>((resolve) => control.emit('control:command', { type: 'leaderboard:add', name: 'Alice' }, resolve));
    expect(added.ok).toBe(true);
    const player = (await addedSnapshot).leaderboard[0];

    const updatedSnapshot = nextSnapshot(display);
    const updated = await new Promise<{ ok: boolean }>((resolve) => control.emit('control:command', {
      type: 'leaderboard:update', id: player.id, name: player.name, championshipCount: 5,
    }, resolve));
    expect(updated.ok).toBe(true);
    expect((await updatedSnapshot).leaderboard[0].championshipCount).toBe(5);

    first.engine.dispatch({ type: 'timer:reset' });
    first.engine.dispatch({ type: 'template:load', id: 'starter-template' });
    await first.stop();
    running.splice(running.indexOf(first), 1);
    control.disconnect();
    display.disconnect();
    clients.splice(clients.indexOf(control), 1);
    clients.splice(clients.indexOf(display), 1);

    const saved = JSON.parse(await readFile(path.join(dataDir, 'leaderboard.json'), 'utf8')) as Array<{ name: string; championshipCount: number }>;
    expect(saved).toMatchObject([{ name: 'Alice', championshipCount: 5 }]);

    const second = await createPokerServer({ dataDir });
    running.push(second);
    expect(second.engine.snapshot().leaderboard).toMatchObject([{ name: 'Alice', championshipCount: 5 }]);
  });
});
