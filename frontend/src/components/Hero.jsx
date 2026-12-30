import React, { useEffect, useState } from "react";
import "./Hero.css";
import { api } from "../lib/api";
import { getSocket, onReconnect } from "../lib/socket";
import { signedPercent } from "../lib/format";

// first is the price 15 minutes before the page was opened, which the change is measured from.
const INITIAL = ["AAPL", "MSFT", "NVDA", "TSLA", "GOOGL"].map(s => ({ s, first: null, p: null }));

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
        const replies = await Promise.all(INITIAL.map(({ s }) => api.get(`/market/ticks/${s}`)));

        setTickers(
          replies.map(({ data }) => ({
            s: data.symbol,
            first: data.ticks[0]?.price ?? null,
            p: data.ticks.at(-1)?.price ?? null,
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
        prev.map(stock =>
          stock.s === symbol ? { ...stock, first: stock.first ?? price, p: price } : stock
        )
      );
    };

    socket.on("market:price", onPrice);

    const stopReconnect = onReconnect(loadPrices);

    return () => {
      socket.off("market:price", onPrice);
      stopReconnect();
    };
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
                {t.p == null ? "—" : `$${t.p.toFixed(2)}`}
              </span>

              {t.p != null && (
                <span className={`ht-delta ${t.p >= t.first ? "up" : "down"}`}>
                  {signedPercent(((t.p - t.first) / t.first) * 100)}
                </span>
              )}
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

      {/* A drawing, not market data. The real chart is in the dashboard below. */}
      <div className="hero-visual" aria-hidden>
        <div className="hero-chart-panel">
          <CandleChart />
        </div>
      </div>
    </div>
  );
}