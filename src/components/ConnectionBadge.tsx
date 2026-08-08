import { Wifi, WifiOff } from 'lucide-react';

export function ConnectionBadge({ connected, compact = false }: { connected: boolean; compact?: boolean }) {
  return (
    <span className={`connection-badge ${connected ? 'is-online' : 'is-offline'}`} title={connected ? '已连接计时服务' : '连接中断，正在重连'}>
      {connected ? <Wifi aria-hidden="true" /> : <WifiOff aria-hidden="true" />}
      {!compact && <span>{connected ? '实时同步' : '正在重连'}</span>}
    </span>
  );
}
