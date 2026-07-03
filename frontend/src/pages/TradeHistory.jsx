import React, { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/authContext.jsx";

export default function TradeHistory() {
  const [trades, setTrades] = useState([]);
  const { user } = useAuth();

  useEffect(() => {
    api.get("/portfolio/trades").then(({ data }) => setTrades(data.trades));
  }, []);

  return (
    <div>
      <div className="page-heading">History</div>
      <div className="card">
        <div className="card-label" style={{ marginBottom: 16 }}>Executed Trades</div>
        {trades.length === 0
          ? <div className="empty">No executed trades yet.</div>
          : (
            <table>
              <thead>
                <tr><th>Symbol</th><th>Side</th><th>Price</th><th>Qty</th><th>Value</th><th>Time</th></tr>
              </thead>
              <tbody>
                {trades.map(t => {
                  const isBuyer = t.buyer_id === user?.id;
                  const value = Number(t.price) * t.quantity;
                  return (
                    <tr key={t.id}>
                      <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600, color: "var(--text)", letterSpacing: 1 }}>{t.symbol}</td>
                      <td><span className={`badge ${isBuyer ? "buy" : "sell"}`}>{isBuyer ? "Bought" : "Sold"}</span></td>
                      <td className="mono">${Number(t.price).toFixed(2)}</td>
                      <td className="mono">{t.quantity}</td>
                      <td className="mono" style={{ color: "var(--text)" }}>${value.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                      <td style={{ color: "var(--text-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}>
                        {new Date(t.executed_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        }
      </div>
    </div>
  );
}
