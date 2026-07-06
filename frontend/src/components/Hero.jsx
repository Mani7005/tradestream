import React, { useEffect, useState } from "react";
import "./Hero.css";
import { api } from "../lib/api";
import { getSocket } from "../lib/socket";

const INITIAL = [
  { s: "AAPL", p: 0, prev: 0, d: 0 },
  { s: "MSFT", p: 0, prev: 0, d: 0 },
  { s: "NVDA", p: 0, prev: 0, d: 0 },
  { s: "TSLA", p: 0, prev: 0, d: 0 },
  { s: "GOOGL", p: 0, prev: 0, d: 0 },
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
            <line
              x1={x + cw / 2}
              y1={wy}
              x2={x + cw / 2}
              y2={wbot}
              stroke={color}
              strokeWidth="1"
              opacity="0.5"
            />
            <rect
              x={x}
              y={cy}
              width={cw}
              height={ch}
              fill={color}
              opacity="0.35"
              rx="1"
            />
          </g>
        );
      })}
    </svg>
  );
}

export default function Hero({ onSignIn }) {
  const [tickers, setTickers] = useState(INITIAL);

  useEffect(() => {
    async function loadPrices() {
      try {
        const { data } = await api.get("/market/symbols");

        setTickers(
          data.symbols.map(s => ({
            s: s.symbol,
            p: s.price,
            prev: s.price,
            d: 0,
          }))
        );
      } catch (err) {
        console.error(err);
      }
    }

    loadPrices();

    const socket = getSocket();
    if (!socket) return;

    const onPrice = ({ symbol, price }) => {
      setTickers(prev =>
        prev.map(stock => {
          if (stock.s !== symbol) return stock;

          const change = ((price - stock.prev) / stock.prev) * 100;

          return {
            ...stock,
            prev: stock.p,
            p: price,
            d: isFinite(change) ? change : 0,
          };
        })
      );
    };

    socket.on("market:price", onPrice);

    return () => socket.off("market:price", onPrice);
  }, []);

  return (
    <div className="hero">
      <div className="hero-grid-bg" />
      <div className="hero-noise" />

      <div className="hero-ticker-wrap">
        <div className="hero-ticker-track">
          {[...tickers, ...tickers].map((t, i) => (
            <div className="hero-ticker-item" key={i}>
              <span className="ht-sym">{t.s}</span>

              <span className="ht-price">
                ${t.p.toFixed(2)}
              </span>

              <span className={`ht-delta ${t.d >= 0 ? "up" : "down"}`}>
                {t.d >= 0 ? "+" : ""}
                {t.d.toFixed(2)}%
              </span>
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

        <div className="hero-actions">
          <button
            className="btn btn-primary hero-cta"
            onClick={onSignIn}
          >
            Open Trading Terminal
          </button>
        </div>
      </div>

      <div className="hero-visual">
        <div className="hero-chart-panel">
          <CandleChart />

          <div className="hcp-axis">
            <span>09:30</span>
            <span>10:30</span>
            <span>11:30</span>
            <span>12:30</span>
          </div>
        </div>
      </div>
    </div>
  );
}