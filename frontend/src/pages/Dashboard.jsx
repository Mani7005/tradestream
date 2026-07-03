import React, { useEffect, useState, useRef } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";
import LiveChart from "../components/dashboard/LiveChart";

const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Sparkline({ data = [] }) {
  if (data.length < 2) return <svg className="sparkline" viewBox="0 0 100 32" />;
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${30 - ((v - min) / range) * 26}`).join(" ");
  const up = data[data.length - 1] >= data[0];
  return (
    <svg className="sparkline" viewBox="0 0 100 32" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={up ? "var(--green)" : "var(--red)"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Dashboard() {
  const [portfolio, setPortfolio] = useState(null);
  const [symbols, setSymbols] = useState([]);
  const prevPrices = useRef({});
  const [flashes, setFlashes] = useState({});
  const [history, setHistory] = useState({});
  const MAX_POINTS = 100;
  const [selectedSymbol, setSelectedSymbol] = useState("AAPL");

  async function load() {
    const [{ data: p }, { data: m }] = await Promise.all([
      api.get("/portfolio"),
      api.get("/market/symbols"),
    ]);
    setPortfolio(p);
    setSymbols(m.symbols);
    setHistory(h => {
      const next = { ...h };
      m.symbols.forEach(s => { if (!next[s.symbol]) next[s.symbol] = Array(20).fill(s.price); });
      return next;
    });
  }

  useEffect(() => {
    load();
    const socket = getSocket();
    if (!socket) return;

    const onPrice = ({ symbol, price }) => {
      const prev = prevPrices.current[symbol];
      if (prev) {
        const dir = price > prev ? "up" : price < prev ? "down" : null;
        if (dir) {
          setFlashes(f => ({ ...f, [symbol]: dir }));
          setTimeout(() => setFlashes(f => { const n = { ...f }; delete n[symbol]; return n; }), 700);
        }
      }
      prevPrices.current[symbol] = price;
      setSymbols(prev => prev.map(s => s.symbol === symbol ? { ...s, price } : s));
      setHistory(h => ({
  ...h,
  [symbol]: [
    ...(h[symbol] || []),
    {
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
         }),
      price,
    },
  ].slice(-100),
}));
    };
    socket.on("market:price", onPrice);
    socket.on("portfolio:update", load);
    return () => { socket.off("market:price", onPrice); socket.off("portfolio:update", load); };
  }, []);

  if (!portfolio) return <div className="main"><div style={{ color: "var(--text-3)", fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 20, marginTop: 80, textAlign: "center" }}>Loading market data...</div></div>;

  return (
  <div>
    <div className="page-heading">Overview</div>

    <div className="grid g3 mb2">
      <div className="card">
        <div className="card-label">Cash Balance</div>
        <div className="card-value">${fmt(portfolio.user.balance)}</div>
      </div>

      <div className="card">
        <div className="card-label">Holdings Value</div>
        <div className="card-value gold">
          ${fmt(portfolio.totalMarketValue)}
        </div>
      </div>

      <div className="card">
        <div className="card-label">Net Worth</div>
        <div className="card-value">
          ${fmt(portfolio.netWorth)}
        </div>
      </div>
    </div>

    <LiveChart
      symbol={selectedSymbol}
      history={history[selectedSymbol] || []}
    />

    <div className="card" style={{ marginTop: 24 }}>
  <div className="card-label" style={{ marginBottom: 16 }}>
    Live Market
  </div>

  <table>
    <thead>
      <tr>
        <th>Symbol</th>
        <th>Last Price</th>
        <th>Status</th>
      </tr>
    </thead>

    <tbody>
      {symbols.map((s) => {
        const flash = flashes[s.symbol];

        return (
          <tr
            key={s.symbol}
            onClick={() => setSelectedSymbol(s.symbol)}
            style={{ cursor: "pointer" }}
          >
            <td>{s.symbol}</td>

            <td
              className={`mono ${
                flash ? `flash-${flash}` : ""
              }`}
            >
              ${Number(s.price).toFixed(2)}
            </td>

            <td>
              {flash === "up"
                ? "🟢"
                : flash === "down"
                ? "🔴"
                : "⚪"}
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
</div>
  </div>
);
}