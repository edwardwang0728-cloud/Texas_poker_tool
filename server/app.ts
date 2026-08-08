import { createServer, type Server as HttpServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import { Server as SocketServer } from 'socket.io';
import { JsonPersistence } from './persistence.js';
import { TournamentEngine } from './timer-engine.js';
import type { ControlCommand } from './types.js';

export interface PokerServerOptions {
  dataDir: string;
  clientDir?: string;
}

export interface PokerServer {
  app: Express;
  httpServer: HttpServer;
  io: SocketServer;
  engine: TournamentEngine;
  start: (port: number, host?: string) => Promise<number>;
  stop: () => Promise<void>;
}

export async function createPokerServer(options: PokerServerOptions): Promise<PokerServer> {
  const persistence = new JsonPersistence(options.dataDir);
  const [savedState, savedTemplates, savedLeaderboard] = await Promise.all([
    persistence.loadState(),
    persistence.loadTemplates(),
    persistence.loadLeaderboard(),
  ]);
  const engine = new TournamentEngine({ state: savedState, templates: savedTemplates, leaderboard: savedLeaderboard });
  const app = express();
  const httpServer = createServer(app);
  const io = new SocketServer(httpServer, { cors: { origin: true, credentials: false } });
  let currentPort = 3000;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true, now: Date.now() }));
  app.get('/api/bootstrap', (req, res) => {
    const currentOrigin = `${req.protocol}://${req.get('host')}`;
    res.json({ port: currentPort, currentOrigin, localOrigins: getLanOrigins(currentPort) });
  });

  if (options.clientDir) {
    app.use(express.static(options.clientDir, { index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(options.clientDir!, 'index.html')));
  }

  engine.on('change', (snapshot) => {
    io.emit('state:snapshot', snapshot);
    void persistence.saveState(engine.persistedState()).catch(console.error);
  });
  engine.on('templates-change', () => void persistence.saveTemplates(engine.getTemplates()).catch(console.error));
  engine.on('leaderboard-change', () => void persistence.saveLeaderboard(engine.getLeaderboard()).catch(console.error));
  engine.on('alert', (alert) => io.emit('timer:alert', alert));

  io.on('connection', (socket) => {
    socket.emit('state:snapshot', engine.snapshot());
    socket.on('control:command', (command: ControlCommand, ack?: (result: { ok: boolean; message?: string }) => void) => {
      try {
        engine.dispatch(command);
        ack?.({ ok: true });
      } catch (error) {
        ack?.({ ok: false, message: error instanceof Error ? error.message : '操作失败' });
      }
    });
  });

  const tickTimer = setInterval(() => engine.tick(), 200);
  const syncTimer = setInterval(() => {
    io.emit('state:snapshot', engine.snapshot());
    void persistence.saveState(engine.persistedState()).catch(console.error);
  }, 5000);

  return {
    app,
    httpServer,
    io,
    engine,
    start: (port, host = '0.0.0.0') => new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        const address = httpServer.address();
        currentPort = typeof address === 'object' && address ? address.port : port;
        resolve(currentPort);
      });
    }),
    stop: async () => {
      clearInterval(tickTimer);
      clearInterval(syncTimer);
      await persistence.saveState(engine.persistedState());
      await persistence.saveTemplates(engine.getTemplates());
      await persistence.saveLeaderboard(engine.getLeaderboard());
      await persistence.flush();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      if (httpServer.listening) await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
    },
  };
}

export function getLanOrigins(port: number): string[] {
  const origins = new Set<string>();
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) origins.add(`http://${entry.address}:${port}`);
    }
  }
  return [...origins];
}

export function defaultPaths(): { dataDir: string; clientDir: string } {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return {
    dataDir: path.resolve(here, '../../data'),
    clientDir: path.resolve(here, '../client'),
  };
}
