import React, { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { getSocket, onReconnect } from "../lib/socket.js";
import { fmt, signedMoney, signedPercent } from "../lib/format.js";
import { applyPrice } from "../lib/trading.js";
import "../components/dashboard/dashboard.css";


export default function Portfolio() {
  const [data, setData] = useState(null);

  async function load() {
    try {
      const { data: p } = await api.get("/portfolio");
      setData(p);
    } catch (err) {
      console.warn("Failed to load the portfolio", err);
    }
  }

  useEffect(() => {
    load();
    const socket = getSocket();
    if (!socket) return;
    // Only refetch from server when a trade changes our actual portfolio.
    // Price ticks update current prices locally to avoid hammering the API.
    const onPriceTick = ({ symbol, price }) => {
      setData(prev => applyPrice(prev, symbol, price));
    };
    socket.on("portfolio:update", load);
    socket.on("market:price", onPriceTick);
    const stopReconnect = onReconnect(load);
    return () => {
      stopReconnect();
      socket.off("portfolio:update", load);
      socket.off("market:price", onPriceTick);
    };
  }, []);

  if (!data) return <div className="loading-state">Loading portfolio…</div>;

  const totalPnl = data.positions.reduce((s, p) => s + p.unrealizedPnl, 0);
  const totalMv  = data.totalMarketValue;
  const netWorth = data.netWorth;

  return (
    <div>
      {/* stats row */}
      <div className="stat-row" style={{ marginBottom: 16 }}>
        <div className="stat-cell">
          <span className="stat-label">Cash Balance</span>
          <span className="stat-value">${fmt(data.user.balance)}</span>
          <span className="stat-sub">Includes cash held for open orders</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Holdings Value</span>
          <span className="stat-value gold">${fmt(totalMv)}</span>
          <span className="stat-sub">{data.positions.length} {data.positions.length === 1 ? "position" : "positions"}</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Net Worth</span>
          <span className="stat-value">${fmt(netWorth)}</span>
          <span className="stat-sub">Total account value</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Unrealized P&amp;L</span>
          <span className={`stat-value ${totalPnl >= 0 ? "green" : "red"}`}>
            {signedMoney(totalPnl)}
          </span>
          <span className="stat-sub">Open positions</span>
        </div>
      </div>

      {/* allocation + positions */}
      <div className="portfolio-layout">
        {data.positions.length > 0 && (
          <div className="card pf-alloc-card">
            <div className="card-label mb">Allocation</div>
            {data.positions.map(p => {
              const pct = totalMv > 0 ? (p.marketValue / totalMv) * 100 : 0;
              const pos = p.unrealizedPnl >= 0;
              return (
                <div className="alloc-row" key={p.symbol}>
                  <div className="alloc-top">
                    <span className="symbol-cell">{p.symbol}</span>
                    <span className="mono">{pct.toFixed(1)}%</span>
                  </div>
                  <div className="alloc-bar-track">
                    <div
                      className={`alloc-bar-fill ${pos ? "fill-green" : "fill-red"}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="alloc-bottom">
                    <span className="mono-sm">${fmt(p.marketValue)}</span>
                    <span className={`mono-sm ${pos ? "up" : "down"}`}>
                      {signedMoney(p.unrealizedPnl)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="card">
          <div className="card-label mb">Positions</div>
          {data.positions.length === 0 ? (
            <div className="empty">No open positions — place a trade to start.</div>
          ) : (
            <table className="ts-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Shares</th>
                  <th>Avg Cost</th>
                  <th>Market Price</th>
                  <th>Value</th>
                  <th>Unrealized P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {data.positions.map(p => (
                  <tr key={p.symbol}>
                    <td className="symbol-cell">{p.symbol}</td>
                    <td className="mono">{p.shares}</td>
                    <td className="mono">${Number(p.average_price).toFixed(2)}</td>
                    <td className="mono">${Number(p.currentPrice).toFixed(2)}</td>
                    <td className="mono">${fmt(p.marketValue)}</td>
                    <td>
                      <span className={`mono ${p.unrealizedPnl >= 0 ? "up" : "down"}`}>
                        {signedMoney(p.unrealizedPnl)}
                      </span>
                      <span className="pnl-pct muted"> ({signedPercent(p.unrealizedPnlPct)})</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
