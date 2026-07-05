import React from "react";
import "./Hero.css";

const TICKERS = [
  { s: "AAPL", p: "227.82", d: "+1.42%" },
  { s: "NVDA", p: "134.65", d: "+2.18%" },
  { s: "TSLA", p: "248.50", d: "-0.87%" },
  { s: "MSFT", p: "441.13", d: "+0.63%" },
  { s: "GOOGL", p: "196.74", d: "+0.94%" },
  { s: "AAPL", p: "227.82", d: "+1.42%" },
  { s: "NVDA", p: "134.65", d: "+2.18%" },
  { s: "TSLA", p: "248.50", d: "-0.87%" },
  { s: "MSFT", p: "441.13", d: "+0.63%" },
  { s: "GOOGL", p: "196.74", d: "+0.94%" },
];

function CandleChart() {
  const candles = [
    { o: 44, h: 62, l: 38, c: 58, up: true },
    { o: 58, h: 70, l: 52, c: 65, up: true },
    { o: 65, h: 68, l: 48, c: 50, up: false },
    { o: 50, h: 60, l: 44, c: 56, up: true },
    { o: 56, h: 74, l: 50, c: 72, up: true },
    { o: 72, h: 76, l: 55, c: 58, up: false },
    { o: 58, h: 64, l: 52, c: 62, up: true },
    { o: 62, h: 80, l: 58, c: 76, up: true },
    { o: 76, h: 82, l: 65, c: 68, up: false },
    { o: 68, h: 78, l: 62, c: 74, up: true },
    { o: 74, h: 88, l: 70, c: 85, up: true },
    { o: 85, h: 90, l: 72, c: 75, up: false },
    { o: 75, h: 84, l: 68, c: 80, up: true },
    { o: 80, h: 94, l: 76, c: 92, up: true },
    { o: 92, h: 96, l: 78, c: 82, up: false },
  ];
  const W = 280, H = 100, pad = 8, cw = 12, gap = 6;
  const scale = v => H - pad - (v / 100) * (H - pad * 2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="hero-candles">
      {candles.map((c, i) => {
        const x = i * (cw + gap) + gap;
        const cy = scale(c.up ? c.c : c.o);
        const ch = Math.max(1, Math.abs(scale(c.o) - scale(c.c)));
        const wy = scale(c.h);
        const wbot = scale(c.l);
        const color = c.up ? "var(--green)" : "var(--red)";
        return (
          <g key={i}>
            <line x1={x + cw / 2} y1={wy} x2={x + cw / 2} y2={wbot} stroke={color} strokeWidth="1" opacity="0.5" />
            <rect x={x} y={cy} width={cw} height={ch} fill={color} opacity="0.35" rx="1" />
          </g>
        );
      })}
    </svg>
  );
}

export default function Hero({ onSignIn }) {
  return (
    <div className="hero">
      <div className="hero-grid-bg" />
      <div className="hero-noise" />

      <div className="hero-ticker-wrap">
        <div className="hero-ticker-track">
          {TICKERS.map((t, i) => (
            <div className="hero-ticker-item" key={i}>
              <span className="ht-sym">{t.s}</span>
              <span className="ht-price">{t.p}</span>
              <span className={`ht-delta ${t.d.startsWith("+") ? "up" : "down"}`}>{t.d}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="hero-body">
        <div className="hero-eyebrow">
          <span className="live-dot">Live Market Data</span>
          <span className="hero-sep">·</span>
          <span>Real-Time Matching Engine</span>
        </div>

        <h1 className="hero-title">
          TradeStream<em>X</em>
        </h1>
        <p className="hero-sub">
          Distributed Stock Exchange Simulator
        </p>
        <p className="hero-desc">
          Price-time priority order matching · Kafka event pipeline · Live WebSocket feeds · Portfolio analytics
        </p>

        <div className="hero-actions">
          <button className="btn btn-primary hero-cta" onClick={onSignIn}>
            Open Trading Terminal
          </button>
        </div>
      </div>

      <div className="hero-visual">
        <div className="hero-chart-panel">
          <div className="hcp-header">
            <span className="hcp-sym">NVDA</span>
            <span className="hcp-price">134.65</span>
            <span className="up hcp-change">+2.18%</span>
          </div>
          <CandleChart />
          <div className="hcp-axis">
            <span>09:30</span><span>10:30</span><span>11:30</span><span>12:30</span>
          </div>
        </div>

        <div className="hero-book-panel">
          <div className="hbp-label">Order Book · NVDA</div>
          <div className="hbp-rows">
            {[["134.82", "210"], ["134.78", "580"], ["134.75", "1,240"], ["134.71", "320"]].map(([p, q], i) => (
              <div className="hbp-row hbp-ask" key={i}>
                <span>{p}</span><span>{q}</span>
                <div className="hbp-bar ask" style={{ width: `${[28, 60, 100, 38][i]}%` }} />
              </div>
            ))}
            <div className="hbp-spread">Spread 0.04</div>
            {[["134.67", "890"], ["134.64", "440"], ["134.60", "1,120"], ["134.55", "260"]].map(([p, q], i) => (
              <div className="hbp-row hbp-bid" key={i}>
                <span>{p}</span><span>{q}</span>
                <div className="hbp-bar bid" style={{ width: `${[76, 45, 98, 28][i]}%` }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
