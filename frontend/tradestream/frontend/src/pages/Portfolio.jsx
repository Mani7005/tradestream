import React, { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";

const fmt = n => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Portfolio() {
  const [data, setData] = useState(null);

  async function load() {
    const { data: p } = await api.get("/portfolio");
    setData(p);
  }

  useEffect(() => {
    load();
    const socket = getSocket();
    if (!socket) return;
    socket.on("portfolio:update", load);
    socket.on("market:price", load);
    return () => { socket.off("portfolio:update", load); socket.off("market:price", load); };
  }, []);

  if (!data) return <div style={{ color: "var(--text-3)", fontFamily: "var(--font-serif)", fontStyle: "italic", marginTop: 80, textAlign: "center" }}>Loading portfolio...</div>;

  const totalPnl = data.positions.reduce((s, p) => s + p.unrealizedPnl, 0);

  return (
    <div>
      <div className="page-heading">Portfolio</div>

      <div className="grid g3 mb2">
        <div className="card">
          <div className="card-label">Cash</div>
          <div className="card-value">${fmt(data.user.balance)}</div>
        </div>
        <div className="card">
          <div className="card-label">Holdings</div>
          <div className="card-value gold">${fmt(data.totalMarketValue)}</div>
        </div>
        <div className="card">
          <div className="card-label">Unrealized P&L</div>
          <div className={`card-value ${totalPnl >= 0 ? "green" : "red"}`}>
            {totalPnl >= 0 ? "+" : ""}${fmt(Math.abs(totalPnl))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-label" style={{ marginBottom: 16 }}>Positions</div>
        {data.positions.length === 0
          ? <div className="empty">No open positions — place a trade to start.</div>
          : (
            <table>
              <thead>
                <tr>
                  <th>Symbol</th><th>Shares</th><th>Avg Cost</th>
                  <th>Market Price</th><th>Value</th><th>Unrealized P&L</th>
                </tr>
              </thead>
              <tbody>
                {data.positions.map(p => (
                  <tr key={p.symbol}>
                    <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600, color: "var(--text)", letterSpacing: 1 }}>{p.symbol}</td>
                    <td className="mono">{p.shares}</td>
                    <td className="mono">${Number(p.average_price).toFixed(2)}</td>
                    <td className="mono">${Number(p.currentPrice).toFixed(2)}</td>
                    <td className="mono">${fmt(p.marketValue)}</td>
                    <td className={`mono ${p.unrealizedPnl >= 0 ? "up" : "down"}`}>
                      {p.unrealizedPnl >= 0 ? "+" : ""}${fmt(p.unrealizedPnl)}&nbsp;
                      <span style={{ fontSize: 10, opacity: 0.7 }}>({p.unrealizedPnlPct.toFixed(2)}%)</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </div>
    </div>
  );
}
