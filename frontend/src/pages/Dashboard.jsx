import React, { useEffect, useState, useRef } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";

const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Dashboard() {
  const [portfolio, setPortfolio] = useState(null);
  const [symbols, setSymbols] = useState([]);
  const prevPrices = useRef({});
  const [flashes, setFlashes] = useState({});

  async function load() {
    const [{ data: p }, { data: m }] = await Promise.all([
      api.get("/portfolio"),
      api.get("/market/symbols"),
    ]);
    setPortfolio(p);
    setSymbols(m.symbols);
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
          <div className="card-value gold">${fmt(portfolio.totalMarketValue)}</div>
        </div>
        <div className="card">
          <div className="card-label">Net Worth</div>
          <div className="card-value">${fmt(portfolio.netWorth)}</div>
        </div>
      </div>

      <div className="card">
        <div className="card-label" style={{ marginBottom: 16 }}>Live Market</div>
        <table>
          <thead>
            <tr><th>Symbol</th><th>Last Price</th><th>Change</th></tr>
          </thead>
          <tbody>
            {symbols.map(s => {
              const flash = flashes[s.symbol];
              return (
                <tr key={s.symbol}>
                  <td style={{ fontFamily: "var(--font-mono)", fontWeight: 500, color: "var(--text)", letterSpacing: 1 }}>{s.symbol}</td>
                  <td className={`mono${flash ? ` flash-${flash}` : ""}`}>${Number(s.price).toFixed(2)}</td>
                  <td><span className={flash === "up" ? "up" : flash === "down" ? "down" : ""} style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                    {flash === "up" ? "▲" : flash === "down" ? "▼" : "—"}
                  </span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
