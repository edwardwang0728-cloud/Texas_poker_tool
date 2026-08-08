import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronsUp,
  CircleMinus,
  CirclePlus,
  Copy,
  Download,
  FileUp,
  MonitorUp,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { createId, formatBlinds, formatClock, levelTitle } from '../lib/format';
import { useSyncedRemaining, useTournamentConnection } from '../lib/socket';
import type { BlindLevel, ControlCommand, LeaderboardEntry, TournamentConfig, VisualTheme } from '../types';

const VISUAL_THEMES: Array<{ id: VisualTheme; name: string; description: string }> = [
  { id: 'red', name: '赤焰赛事', description: '高对比红色现场风格' },
  { id: 'blue', name: '深蓝转播', description: '冷静清晰的科技风格' },
  { id: 'gold', name: '黑金经典', description: '沉稳克制的俱乐部风格' },
];

export function ControlPage() {
  const { snapshot, connected, sendCommand } = useTournamentConnection();
  const remaining = useSyncedRemaining(snapshot);
  const [draft, setDraft] = useState<TournamentConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [templateName, setTemplateName] = useState('我的盲注结构');
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (snapshot && !dirty) setDraft(structuredClone(snapshot.config));
  }, [snapshot, dirty]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const current = snapshot?.config.levels[snapshot.timer.currentLevelIndex];
  const run = async (command: ControlCommand, success?: string) => {
    const result = await sendCommand(command);
    if (!result.ok) setToast({ kind: 'error', text: result.message ?? '操作失败' });
    else if (success) setToast({ kind: 'success', text: success });
    return result.ok;
  };

  const updateDraft = (updater: (config: TournamentConfig) => TournamentConfig) => {
    setDraft((currentDraft) => currentDraft ? updater(structuredClone(currentDraft)) : currentDraft);
    setDirty(true);
  };

  const saveConfig = async () => {
    if (!draft) return;
    if (await run({ type: 'config:update', config: draft }, '比赛设置已同步到大屏')) setDirty(false);
  };

  const resetTimer = () => {
    if (window.confirm('确定要重置当前级别倒计时吗？计时将暂停并恢复为该级别的完整时长。')) {
      void run({ type: 'timer:reset' }, '当前级别已重置');
    }
  };

  const loadTemplate = (id: string) => {
    if (!id) return;
    if (window.confirm('加载模板会暂停计时，并从模板的第一级重新开始。确定继续吗？')) {
      setDirty(false);
      void run({ type: 'template:load', id }, '模板已载入');
    }
  };

  const selectedTemplate = snapshot?.templates.find((template) => template.id === snapshot.config.activeTemplateId);

  if (!snapshot || !draft) {
    return <main className="control-page control-loading"><BrandMark /><div className="spinner" /><h1>正在连接赛事控制台…</h1></main>;
  }

  const { timer, templates } = snapshot;
  return (
    <main className="control-page">
      <header className="control-header">
        <a href="/" className="brand-link"><BrandMark /></a>
        <div className="control-heading"><span>赛事控制台</span><strong>{snapshot.config.tournamentName}</strong></div>
        <div className="control-header-actions">
          <ConnectionBadge connected={connected} />
          <a href="/display" target="_blank" rel="noreferrer" className="outline-button"><MonitorUp /> 打开大屏</a>
        </div>
      </header>

      <section className="live-console" aria-label="实时计时控制">
        <div className="live-summary">
          <span className="console-label">LIVE CONTROL</span>
          <strong className="console-clock">{formatClock(remaining)}</strong>
          <div><b>{levelTitle(current, timer.currentLevelIndex)}</b><span>{formatBlinds(current)}</span></div>
        </div>
        <div className="transport-controls">
          <button onClick={() => void run({ type: 'level:previous' })} disabled={timer.currentLevelIndex === 0} title="上一级"><ArrowLeft /><span>上一级</span></button>
          <button onClick={() => void run({ type: 'time:adjust', deltaMs: -60_000 })} title="减少一分钟"><CircleMinus /><span>−1 分</span></button>
          {timer.status === 'running' ? (
            <button className="main-transport pause" onClick={() => void run({ type: 'timer:pause' })}><Pause /><span>暂停</span></button>
          ) : (
            <button className="main-transport" onClick={() => void run({ type: 'timer:start' })} disabled={timer.status === 'finished' || remaining <= 0}><Play /><span>开始</span></button>
          )}
          <button onClick={() => void run({ type: 'time:adjust', deltaMs: 60_000 })} title="增加一分钟"><CirclePlus /><span>+1 分</span></button>
          <button onClick={() => void run({ type: 'level:next' })} disabled={timer.currentLevelIndex >= snapshot.config.levels.length - 1} title="下一级"><ArrowRight /><span>下一级</span></button>
        </div>
        <div className="secondary-controls">
          <label>跳转级别
            <select value={timer.currentLevelIndex} onChange={(event) => void run({ type: 'level:jump', index: Number(event.target.value) })}>
              {snapshot.config.levels.map((level, index) => <option key={level.id} value={index}>{index + 1}. {levelTitle(level, index)} · {formatBlinds(level)}</option>)}
            </select>
          </label>
          <button
            className="manual-advance-button"
            onClick={() => void run({ type: 'level:manual-advance' }, '已手动升盲并重新开始计时')}
            disabled={timer.currentLevelIndex >= snapshot.config.levels.length - 1}
            title="立即结束当前级别，进入下一级并按完整时长重新计时"
          ><ChevronsUp /> 手动升盲</button>
          <button className="danger-ghost" onClick={resetTimer}><RotateCcw /> 重置本级</button>
        </div>
      </section>

      <div className="control-layout">
        <section className="settings-panel main-settings">
          <div className="panel-title">
            <div><span className="section-number">01</span><div><h2>比赛设置</h2><p>所有保存的修改会立即同步到赛事大屏</p></div></div>
            <button className={`save-button ${dirty ? 'has-changes' : ''}`} onClick={saveConfig} disabled={!dirty}><Save /> {dirty ? '保存修改' : '已保存'}</button>
          </div>

          <div className="basic-settings">
            <label className="wide-field">比赛名称
              <input value={draft.tournamentName} maxLength={60} onChange={(event) => updateDraft((config) => ({ ...config, tournamentName: event.target.value }))} />
            </label>
            <label className="switch-field"><span><b>自动升级</b><small>倒计时归零后进入下一级</small></span>
              <input type="checkbox" checked={draft.autoAdvance} onChange={(event) => updateDraft((config) => ({ ...config, autoAdvance: event.target.checked }))} />
            </label>
            <label className="switch-field"><span><b>大屏提示音</b><small>升级时播放现场提示音</small></span>
              <input type="checkbox" checked={draft.soundEnabled} onChange={(event) => updateDraft((config) => ({ ...config, soundEnabled: event.target.checked }))} />
            </label>
            <fieldset className="theme-settings">
              <legend>大屏视觉主题</legend>
              <div className="theme-options">
                {VISUAL_THEMES.map((theme) => (
                  <label key={theme.id} className={`theme-option theme-option-${theme.id} ${(draft.visualTheme ?? 'red') === theme.id ? 'is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="visual-theme"
                      value={theme.id}
                      checked={(draft.visualTheme ?? 'red') === theme.id}
                      onChange={() => updateDraft((config) => ({ ...config, visualTheme: theme.id }))}
                    />
                    <i aria-hidden="true" />
                    <span><b>{theme.name}</b><small>{theme.description}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="levels-heading">
            <div><h3>盲注结构</h3><span>{draft.levels.length} 个级别</span></div>
            <div>
              <button onClick={() => addLevel(updateDraft, 'blind')}><Plus /> 添加盲注</button>
              <button onClick={() => addLevel(updateDraft, 'break')}><Plus /> 添加休息</button>
            </div>
          </div>

          <div className="level-editor">
            {draft.levels.map((level, index) => (
              <LevelRow
                key={level.id}
                level={level}
                index={index}
                count={draft.levels.length}
                isCurrent={level.id === current?.id}
                onChange={(nextLevel) => updateDraft((config) => ({ ...config, levels: config.levels.map((item) => item.id === level.id ? nextLevel : item) }))}
                onMove={(direction) => updateDraft((config) => ({ ...config, levels: moveItem(config.levels, index, index + direction) }))}
                onDuplicate={() => updateDraft((config) => {
                  const copy = { ...level, id: createId(level.type), label: level.label ? `${level.label} 副本` : '' };
                  config.levels.splice(index + 1, 0, copy);
                  return config;
                })}
                onDelete={() => {
                  if (draft.levels.length === 1) return setToast({ kind: 'error', text: '至少需要保留一个比赛级别' });
                  if (level.id === current?.id && !window.confirm('正在删除当前级别。保存后计时会暂停并切换到相邻级别，确定继续吗？')) return;
                  updateDraft((config) => ({ ...config, levels: config.levels.filter((item) => item.id !== level.id) }));
                }}
              />
            ))}
          </div>
        </section>

        <aside className="settings-sidebar">
          <section className="settings-panel template-panel">
            <div className="panel-title compact"><div><span className="section-number">02</span><div><h2>盲注模板</h2><p>保存并复用常用比赛结构</p></div></div></div>
            <label>当前模板
              <select value={snapshot.config.activeTemplateId ?? ''} onChange={(event) => loadTemplate(event.target.value)}>
                <option value="">未关联模板</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </label>
            <label>模板名称
              <input value={templateName} maxLength={40} onChange={(event) => setTemplateName(event.target.value)} />
            </label>
            <button className="full-button gold" onClick={() => void run({ type: 'template:save', name: templateName }, '模板已保存')}><Save /> 保存为新模板</button>
            <div className="template-actions">
              <button disabled={!selectedTemplate} onClick={() => selectedTemplate && void run({ type: 'template:rename', id: selectedTemplate.id, name: templateName }, '模板已重命名')}><Settings2 /> 重命名</button>
              <button disabled={!selectedTemplate} onClick={() => {
                if (selectedTemplate && window.confirm(`确定删除模板“${selectedTemplate.name}”吗？比赛当前设置不会被删除。`)) void run({ type: 'template:delete', id: selectedTemplate.id }, '模板已删除');
              }}><Trash2 /> 删除</button>
            </div>
            <div className="divider"><span>文件备份</span></div>
            <div className="template-actions">
              <button onClick={() => exportTemplate(snapshot.config, selectedTemplate?.name ?? templateName)}><Download /> 导出 JSON</button>
              <button onClick={() => importRef.current?.click()}><FileUp /> 导入 JSON</button>
            </div>
            <input ref={importRef} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => void importTemplate(event, run, () => setDirty(false))} />
          </section>

          <section className="settings-panel quick-guide">
            <span className="section-number">03</span>
            <h2>现场提示</h2>
            <ol>
              <li><b>先打开大屏</b><span>在电脑浏览器进入全屏并启用提示音</span></li>
              <li><b>再开始计时</b><span>手机锁屏不会影响服务器计时</span></li>
              <li><b>异常时可恢复</b><span>服务重启后会以暂停状态保留最近进度</span></li>
            </ol>
          </section>
        </aside>
      </div>

      <LeaderboardManager entries={snapshot.leaderboard} run={run} />

      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.kind === 'success' ? <Check /> : <CircleMinus />}{toast.text}</div>}
    </main>
  );
}

interface LeaderboardManagerProps {
  entries: LeaderboardEntry[];
  run: (command: ControlCommand, success?: string) => Promise<boolean>;
}

function LeaderboardManager({ entries, run }: LeaderboardManagerProps) {
  const [newPlayerName, setNewPlayerName] = useState('');

  const addPlayer = async () => {
    if (await run({ type: 'leaderboard:add', name: newPlayerName }, '玩家已加入排行榜')) setNewPlayerName('');
  };

  return (
    <section className="settings-panel leaderboard-admin" aria-labelledby="leaderboard-admin-title">
      <div className="panel-title">
        <div><span className="section-number">04</span><div><h2 id="leaderboard-admin-title">冠军排行榜</h2><p>冠军次数独立长期保存，修改后实时同步到赛事大屏</p></div></div>
        <span className="leaderboard-total"><Trophy /> {entries.length} 位玩家</span>
      </div>

      <form className="leaderboard-add" onSubmit={(event) => { event.preventDefault(); void addPlayer(); }}>
        <label>添加玩家
          <input value={newPlayerName} maxLength={30} placeholder="输入玩家姓名" onChange={(event) => setNewPlayerName(event.target.value)} />
        </label>
        <button type="submit" disabled={!newPlayerName.trim()}><UserPlus /> 添加玩家</button>
      </form>

      {entries.length ? (
        <div className="leaderboard-editor">
          <div className="leaderboard-editor-head"><span>玩家</span><span>冠军次数</span><span>操作</span></div>
          {entries.map((entry) => <LeaderboardEditorRow key={entry.id} entry={entry} run={run} />)}
        </div>
      ) : (
        <div className="leaderboard-admin-empty"><Trophy /><strong>尚未添加玩家</strong><span>添加玩家后即可维护冠军次数；零冠军玩家不会显示在大屏。</span></div>
      )}
    </section>
  );
}

function LeaderboardEditorRow({ entry, run }: { entry: LeaderboardEntry; run: LeaderboardManagerProps['run'] }) {
  const [name, setName] = useState(entry.name);
  const [championshipCount, setChampionshipCount] = useState(entry.championshipCount);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (dirty) return;
    setName(entry.name);
    setChampionshipCount(entry.championshipCount);
  }, [entry.name, entry.championshipCount, dirty]);

  const save = async () => {
    const ok = await run({ type: 'leaderboard:update', id: entry.id, name, championshipCount }, `${name.trim() || entry.name} 的冠军次数已保存`);
    if (ok) setDirty(false);
  };

  const remove = () => {
    if (window.confirm(`确定删除玩家“${entry.name}”吗？其累计冠军次数将永久删除。`)) {
      void run({ type: 'leaderboard:delete', id: entry.id }, '玩家已从排行榜删除');
    }
  };

  return (
    <div className="leaderboard-editor-row">
      <label><span className="sr-only">玩家姓名</span><input value={name} maxLength={30} onChange={(event) => { setName(event.target.value); setDirty(true); }} /></label>
      <label><span className="sr-only">冠军次数</span><input type="number" min="0" max="9999" step="1" value={championshipCount} onChange={(event) => { setChampionshipCount(Number(event.target.value)); setDirty(true); }} /></label>
      <div>
        <button className={`leaderboard-save ${dirty ? 'has-changes' : ''}`} disabled={!dirty} onClick={() => void save()}><Save /> 保存</button>
        <button className="leaderboard-delete" onClick={remove} title={`删除 ${entry.name}`}><Trash2 /><span>删除</span></button>
      </div>
    </div>
  );
}

interface LevelRowProps {
  level: BlindLevel;
  index: number;
  count: number;
  isCurrent: boolean;
  onChange: (level: BlindLevel) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

function LevelRow({ level, index, count, isCurrent, onChange, onMove, onDuplicate, onDelete }: LevelRowProps) {
  const updateNumber = (field: 'durationSec' | 'smallBlind' | 'bigBlind' | 'ante', value: string) => {
    const parsed = Math.max(field === 'durationSec' ? 1 : 0, Math.round(Number(value) || 0));
    onChange({ ...level, [field]: field === 'durationSec' ? parsed * 60 : parsed });
  };
  return (
    <article className={`level-row ${level.type === 'break' ? 'break-row' : ''} ${isCurrent ? 'current-row' : ''}`}>
      <div className="level-order"><strong>{String(index + 1).padStart(2, '0')}</strong><span>{level.type === 'break' ? '休息' : '盲注'}</span>{isCurrent && <i>当前</i>}</div>
      <div className="level-fields">
        <label>类型
          <select value={level.type} onChange={(event) => onChange({ ...level, type: event.target.value as BlindLevel['type'], smallBlind: 0, bigBlind: 0, ante: 0, label: event.target.value === 'break' ? '休息时间' : '' })}>
            <option value="blind">比赛级别</option><option value="break">休息级别</option>
          </select>
        </label>
        <label>时长（分钟）<input type="number" min="1" max="1440" value={level.durationSec / 60} onChange={(event) => updateNumber('durationSec', event.target.value)} /></label>
        {level.type === 'blind' ? (
          <>
            <label>小盲<input type="number" min="0" value={level.smallBlind} onChange={(event) => updateNumber('smallBlind', event.target.value)} /></label>
            <label>大盲<input type="number" min="0" value={level.bigBlind} onChange={(event) => updateNumber('bigBlind', event.target.value)} /></label>
            <label>Ante<input type="number" min="0" value={level.ante} onChange={(event) => updateNumber('ante', event.target.value)} /></label>
            <label>显示名称（可选）<input maxLength={40} placeholder={`盲注级别 ${index + 1}`} value={level.label} onChange={(event) => onChange({ ...level, label: event.target.value })} /></label>
          </>
        ) : (
          <label className="break-name">休息名称<input maxLength={40} value={level.label} onChange={(event) => onChange({ ...level, label: event.target.value })} /></label>
        )}
      </div>
      <div className="row-actions">
        <button onClick={() => onMove(-1)} disabled={index === 0} title="上移"><ArrowUp /></button>
        <button onClick={() => onMove(1)} disabled={index === count - 1} title="下移"><ArrowDown /></button>
        <button onClick={onDuplicate} title="复制"><Copy /></button>
        <button onClick={onDelete} title="删除"><Trash2 /></button>
      </div>
    </article>
  );
}

function addLevel(update: (updater: (config: TournamentConfig) => TournamentConfig) => void, type: 'blind' | 'break') {
  update((config) => {
    const previousBlind = [...config.levels].reverse().find((level) => level.type === 'blind');
    config.levels.push(type === 'break' ? {
      id: createId('break'), type: 'break', durationSec: 10 * 60, smallBlind: 0, bigBlind: 0, ante: 0, label: '休息时间',
    } : {
      id: createId(), type: 'blind', durationSec: 15 * 60,
      smallBlind: previousBlind?.bigBlind ?? 25,
      bigBlind: (previousBlind?.bigBlind ?? 25) * 2,
      ante: previousBlind?.ante ?? 0,
      label: '',
    });
    return config;
  });
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const copy = [...items];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

function exportTemplate(config: TournamentConfig, name: string) {
  const payload = { schemaVersion: 1, name: name.trim() || '盲注结构', levels: config.levels, autoAdvance: config.autoAdvance, soundEnabled: config.soundEnabled };
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${payload.name.replace(/[\\/:*?"<>|]/g, '-')}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function importTemplate(
  event: React.ChangeEvent<HTMLInputElement>,
  run: (command: ControlCommand, success?: string) => Promise<boolean>,
  clearDirty: () => void,
) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!window.confirm('导入模板会暂停当前计时，并从导入结构的第一级重新开始。确定继续吗？')) return;
  try {
    const template = JSON.parse(await file.text()) as unknown;
    if (await run({ type: 'template:import', template }, '模板已导入并载入')) clearDirty();
  } catch {
    await run({ type: 'template:import', template: null });
  }
}
