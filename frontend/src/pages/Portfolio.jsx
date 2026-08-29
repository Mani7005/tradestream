import React, { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";
import "../components/dashboard/dashboard.css";

const fmt = n =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
    // Only refetch from server when a trade changes our actual portfolio.
    // Price ticks update current prices locally to avoid hammering the API.
    const onPriceTick = ({ symbol, price }) => {
      setData(prev => {
        if (!prev) return prev;
        const positions = prev.positions.map(p => {
          if (p.symbol !== symbol) return p;
          const currentPrice = Number(price);
          const costBasis = Number(p.average_price) * p.shares;
          const marketValue = currentPrice * p.shares;
          return {
            ...p,
            currentPrice,
            marketValue,
            unrealizedPnl: marketValue - costBasis,
            unrealizedPnlPct: costBasis > 0 ? ((marketValue - costBasis) / costBasis) * 100 : 0,
          };
        });
        const totalMarketValue = positions.reduce((s, p) => s + p.marketValue, 0);
        return { ...prev, positions, totalMarketValue, netWorth: Number(prev.user.balance) + totalMarketValue };
      });
    };
    socket.on("portfolio:update", load);
    socket.on("market:price", onPriceTick);
    return () => {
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
          <span className="stat-sub">Available to trade</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Holdings Value</span>
          <span className="stat-value gold">${fmt(totalMv)}</span>
          <span className="stat-sub">{data.positions.length} positions</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Net Worth</span>
          <span className="stat-value">${fmt(netWorth)}</span>
          <span className="stat-sub">Total account value</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Unrealized P&amp;L</span>
          <span className={`stat-value ${totalPnl >= 0 ? "green" : "red"}`}>
            {totalPnl >= 0 ? "+" : "-"}${fmt(Math.abs(totalPnl))}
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
                      {pos ? "+" : ""}{fmt(p.unrealizedPnl)}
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
                        {p.unrealizedPnl >= 0 ? "+" : ""}${fmt(p.unrealizedPnl)}
                      </span>
                      <span className="pnl-pct muted"> ({p.unrealizedPnlPct.toFixed(2)}%)</span>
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
