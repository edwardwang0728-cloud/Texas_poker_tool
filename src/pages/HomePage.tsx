import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Gamepad2, MonitorUp, QrCode, ShieldCheck, Wifi } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BrandMark } from '../components/BrandMark';
import type { BootstrapInfo } from '../types';

export function HomePage() {
  const [info, setInfo] = useState<BootstrapInfo | null>(null);
  useEffect(() => {
    fetch('/api/bootstrap').then((response) => response.json()).then(setInfo).catch(() => undefined);
  }, []);

  const lanOrigin = info?.localOrigins[0] ?? info?.currentOrigin ?? window.location.origin;
  const controllerUrl = useMemo(() => `${lanOrigin}/control`, [lanOrigin]);

  return (
    <main className="home-page">
      <div className="home-glow" />
      <nav className="home-nav">
        <BrandMark />
        <span className="eyebrow"><span className="status-dot" /> 局域网赛事系统</span>
      </nav>

      <section className="home-hero">
        <div className="home-copy">
          <p className="kicker">TOURNAMENT CONTROL · V1</p>
          <h1>让每一次升盲<br /><em>准确、醒目、从容。</em></h1>
          <p className="home-lead">一台电脑运行，电视全屏展示，手机随时控制。无需账号，不依赖公网。</p>
          <div className="home-actions">
            <a className="primary-action" href="/display">打开赛事大屏 <MonitorUp /></a>
            <a className="secondary-action" href="/control">进入控制台 <Gamepad2 /></a>
          </div>
          <div className="home-features">
            <span><Wifi /> 实时同步</span>
            <span><ShieldCheck /> 本地运行</span>
            <span><QrCode /> 手机即扫即控</span>
          </div>
        </div>

        <aside className="connect-card">
          <div className="card-heading">
            <div>
              <span className="section-number">01</span>
              <h2>连接手机控制端</h2>
            </div>
            <span className="live-pill">LAN</span>
          </div>
          <div className="qr-shell">
            <QRCodeSVG value={controllerUrl} size={194} bgColor="#fff" fgColor="#0d0b07" level="M" />
          </div>
          <p>手机与电脑连接同一个 Wi‑Fi 后扫码</p>
          <code>{controllerUrl}</code>
          <a href="/control" className="text-link">在当前设备打开 <ArrowUpRight /></a>
        </aside>
      </section>

      <footer className="home-footer">
        <span>POKER TOURNAMENT CLOCK</span>
        <span>为现场比赛而生</span>
      </footer>
    </main>
  );
}
