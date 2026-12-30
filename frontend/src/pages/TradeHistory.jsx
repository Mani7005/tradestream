import React, { useEffect, useState, useMemo } from "react";
import { api } from "../lib/api.js";
import { getSocket, onReconnect } from "../lib/socket.js";
import { useAuth } from "../lib/authContext.jsx";

export default function TradeHistory() {
  const [trades,  setTrades]  = useState([]);
  const [filter,  setFilter]  = useState("all");
  const [search,  setSearch]  = useState("");
  const { user } = useAuth();

  useEffect(() => {
    const load = () => api.get("/portfolio/trades").then(
      ({ data }) => setTrades(data.trades),
      (err) => console.warn("Failed to load trades", err)
    );
    load();
    const socket = getSocket();
    socket?.on("portfolio:update", load); // sent after each of the user's trades
    const stopReconnect = onReconnect(load);
    return () => {
      socket?.off("portfolio:update", load);
      stopReconnect();
    };
  }, []);

  const filtered = useMemo(() => {
    return trades.filter(t => {
      const isBuyer = t.buyer_id === user?.id;
      const side    = isBuyer ? "buy" : "sell";
      if (filter !== "all" && filter !== side) return false;
      if (search) {
        const q = search.toUpperCase();
        if (!t.symbol.includes(q)) return false;
      }
      return true;
    });
  }, [trades, filter, search, user]);

  const totalVol = filtered.reduce((s, t) => s + Number(t.price) * t.quantity, 0);

  return (
    <div>
      <div className="th-toolbar">
        <div className="th-filters">
          {["all","buy","sell"].map(f => (
            <button
              key={f}
              className={`sym-tab${filter === f ? " active" : ""}`}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All" : f === "buy" ? "Buys" : "Sells"}
            </button>
          ))}
        </div>

        <div className="th-right">
          <input
            className="th-search"
            placeholder="Filter by symbol…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button
            className="btn-ghost btn-sm"
            onClick={() => {
              const rows = [
                ["ID","Symbol","Side","Price","Qty","Value","Time"],
                ...filtered.map(t => {
                  const isBuyer = t.buyer_id === user?.id;
                  return [
                    t.id, t.symbol, isBuyer ? "BUY" : "SELL",
                    Number(t.price).toFixed(2), t.quantity,
                    (Number(t.price) * t.quantity).toFixed(2),
                    new Date(t.executed_at).toISOString(),
                  ];
                }),
              ].map(r => r.join(",")).join("\n");
              const blob = new Blob([rows], { type: "text/csv" });
              const url  = URL.createObjectURL(blob);
              const a    = document.createElement("a");
              a.href = url; a.download = "trade_history.csv"; a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Export CSV
          </button>
        </div>
      </div>

      {filtered.length > 0 && (
        <div className="th-summary">
          <span className="mono-sm">{filtered.length} trades</span>
          <span className="mono-sm" style={{ color: "var(--text-2)" }}>
            Total volume: ${totalVol.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        </div>
      )}

      <div className="card">
        {filtered.length === 0 ? (
          <div className="empty">
            {trades.length === 0 ? "No executed trades yet." : "No trades match your filters."}
          </div>
        ) : (
          <table className="ts-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Symbol</th>
                <th>Side</th>
                <th>Price</th>
                <th>Qty</th>
                <th>Value</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(t => {
                const isBuyer = t.buyer_id === user?.id;
                const value   = Number(t.price) * t.quantity;
                return (
                  <tr key={t.id}>
                    <td className="mono-sm">{t.id}</td>
                    <td className="symbol-cell">{t.symbol}</td>
                    <td>
                      <span className={`badge ${isBuyer ? "buy" : "sell"}`}>
                        {isBuyer ? "Bought" : "Sold"}
                      </span>
                    </td>
                    <td className="mono">${Number(t.price).toFixed(2)}</td>
                    <td className="mono">{t.quantity}</td>
                    <td className="value-cell mono">
                      ${value.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="time-cell">
                      {new Date(t.executed_at).toLocaleString([], {
                        month: "short", day: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
