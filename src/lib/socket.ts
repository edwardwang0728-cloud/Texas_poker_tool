import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { AppSnapshot, CommandResult, ControlCommand } from '../types';

interface TournamentConnection {
  snapshot: AppSnapshot | null;
  connected: boolean;
  alertSequence: number;
  sendCommand: (command: ControlCommand) => Promise<CommandResult>;
}

export function useTournamentConnection(): TournamentConnection {
  const socketRef = useRef<Socket | null>(null);
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [alertSequence, setAlertSequence] = useState(0);

  useEffect(() => {
    const socket = io({ reconnection: true, reconnectionDelayMax: 3000 });
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('state:snapshot', (next: AppSnapshot) => setSnapshot(next));
    socket.on('timer:alert', () => setAlertSequence((value) => value + 1));
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const sendCommand = useCallback((command: ControlCommand) => new Promise<CommandResult>((resolve) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      resolve({ ok: false, message: '控制端尚未连接到计时服务' });
      return;
    }
    socket.timeout(5000).emit('control:command', command, (error: Error | null, result?: CommandResult) => {
      if (error) resolve({ ok: false, message: '操作超时，请检查局域网连接' });
      else resolve(result ?? { ok: false, message: '服务器未返回操作结果' });
    });
  }), []);

  return { snapshot, connected, alertSequence, sendCommand };
}

export function useSyncedRemaining(snapshot: AppSnapshot | null): number {
  const [remaining, setRemaining] = useState(0);
  const offsetRef = useRef(0);

  useEffect(() => {
    if (!snapshot) return;
    offsetRef.current = snapshot.serverNow - Date.now();
    const update = () => {
      if (snapshot.timer.status === 'running' && snapshot.timer.endAt !== null) {
        setRemaining(Math.max(0, snapshot.timer.endAt - (Date.now() + offsetRef.current)));
      } else {
        setRemaining(snapshot.timer.remainingMs);
      }
    };
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [snapshot]);

  return remaining;
}
