import { useCallback, useEffect, useRef, useState } from 'react';
import { Crown, Maximize, Play, Volume2, VolumeX } from 'lucide-react';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { formatBlinds, formatClock, levelTitle } from '../lib/format';
import { rankVisibleLeaderboard } from '../lib/leaderboard';
import { useSyncedRemaining, useTournamentConnection } from '../lib/socket';

type WakeLockSentinelLike = { release: () => Promise<void>; released: boolean };

export function DisplayPage() {
  const { snapshot, connected, alertSequence } = useTournamentConnection();
  const remaining = useSyncedRemaining(snapshot);
  const [soundReady, setSoundReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const audioRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const enablePresentation = useCallback(async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    } catch { /* Fullscreen may be blocked by the browser. */ }
    try {
      audioRef.current ??= new AudioContext();
      await audioRef.current.resume();
      setSoundReady(true);
    } catch { setSoundReady(false); }
    try {
      if ('wakeLock' in navigator) wakeLockRef.current = await (navigator as Navigator & { wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock.request('screen');
    } catch { /* Wake lock is best effort. */ }
  }, []);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  useEffect(() => {
    if (!soundReady || !snapshot?.config.soundEnabled || alertSequence === 0 || !audioRef.current) return;
    const context = audioRef.current;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, context.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 1.1);
    gain.connect(context.destination);
    [659.25, 783.99].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      oscillator.connect(gain);
      oscillator.start(context.currentTime + index * 0.16);
      oscillator.stop(context.currentTime + 0.9 + index * 0.16);
    });
  }, [alertSequence, snapshot?.config.soundEnabled, soundReady]);

  if (!snapshot) return <LoadingScreen connected={connected} />;

  const { config, timer } = snapshot;
  const current = config.levels[timer.currentLevelIndex];
  const next = config.levels[timer.currentLevelIndex + 1];
  const isBreak = current?.type === 'break';
  const visualTheme = config.visualTheme ?? 'red';
  const statusText = timer.status === 'running' ? '计时进行中' : timer.status === 'finished' ? '比赛结束' : remaining === 0 ? '等待升级' : '计时已暂停';
  const leaderboard = rankVisibleLeaderboard(snapshot.leaderboard);

  return (
    <main className={`display-page theme-${visualTheme} ${isBreak ? 'is-break' : ''}`}>
      <div className="display-grid-lines" />
      <header className="display-header">
        <div className="tournament-heading">
          <span>TOURNAMENT CLOCK</span>
          <h1>{config.tournamentName}</h1>
        </div>
        <div className="display-status"><ConnectionBadge connected={connected} /><time>{new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time></div>
      </header>

      <section className="display-stage">
        <aside className="display-side current-side">
          <p className="display-label">CURRENT LEVEL</p>
          <div className="level-index">{String(timer.currentLevelIndex + 1).padStart(2, '0')}</div>
          <h2>{levelTitle(current, timer.currentLevelIndex)}</h2>
          <div className="side-rule" />
          <dl>
            <div><dt>状态</dt><dd>{statusText}</dd></div>
            <div><dt>自动升级</dt><dd>{config.autoAdvance ? '已开启' : '手动'}</dd></div>
          </dl>
        </aside>

        <div className="clock-core">
          <div className="clock-status"><span className={timer.status === 'running' ? 'pulse-dot' : ''} /> {statusText}</div>
          <div className="main-clock" aria-live="off">{formatClock(remaining)}</div>
          <div className="clock-details">
            <div className="clock-detail-row primary-detail">
              <span>{isBreak ? '当前阶段' : '当前盲注'}</span>
              <strong>{formatBlinds(current)}</strong>
            </div>
            {!isBreak && (
              <div className="clock-detail-row">
                <span>ANTE</span>
                <strong>{current.ante.toLocaleString('zh-CN')}</strong>
              </div>
            )}
            <div className="clock-detail-row next-detail">
              <span>下个级别</span>
              <strong>{next ? formatBlinds(next) : 'FINAL LEVEL'}</strong>
            </div>
          </div>
        </div>

        <aside className="display-rail leaderboard-rail">
          <section className="display-leaderboard" aria-label="冠军排行榜">
            <div className="leaderboard-heading">
              <div><Crown /><span>冠军排行榜</span></div>
              <small>TOP 5</small>
            </div>
            {leaderboard.length ? (
              <ol>
                {leaderboard.map((entry) => (
                  <li key={entry.id}>
                    <span className="leaderboard-rank">{String(entry.rank).padStart(2, '0')}</span>
                    <strong title={entry.name}>{entry.name}</strong>
                    <span className="leaderboard-wins"><b>{entry.championshipCount}</b> 冠</span>
                  </li>
                ))}
              </ol>
            ) : <p className="leaderboard-empty">暂无冠军记录</p>}
          </section>
        </aside>
      </section>

      <footer className="display-footer">
        <span>德州扑克 · 本地赛事计时系统</span>
        <div className="level-progress" aria-label={`当前第 ${timer.currentLevelIndex + 1} 级，共 ${config.levels.length} 级`}>
          {config.levels.map((level, index) => <i key={level.id} className={index < timer.currentLevelIndex ? 'done' : index === timer.currentLevelIndex ? 'active' : ''} />)}
        </div>
        <span>{timer.currentLevelIndex + 1} / {config.levels.length}</span>
      </footer>

      <button className="presentation-button" onClick={enablePresentation} title="进入全屏并启用提示音">
        {!fullscreen ? <Maximize /> : soundReady ? <Volume2 /> : <VolumeX />}
        <span>{!fullscreen ? '全屏演示' : soundReady ? '提示音已就绪' : '启用提示音'}</span>
      </button>
    </main>
  );
}

function LoadingScreen({ connected }: { connected: boolean }) {
  return (
    <main className="display-page loading-display">
      <div className="loading-ring"><Play /></div>
      <h1>{connected ? '正在载入比赛…' : '正在连接计时服务…'}</h1>
    </main>
  );
}
