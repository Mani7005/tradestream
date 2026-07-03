import React, { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";

const SYMBOLS = ["AAPL", "TSLA", "NVDA", "GOOGL", "MSFT"];

export default function Trade() {
  const [symbol, setSymbol] = useState("AAPL");
  const [side, setSide] = useState("BUY");
  const [orderType, setOrderType] = useState("LIMIT");
  const [price, setPrice] = useState("");
  const [stopPrice, setStopPrice] = useState("");
  const [quantity, setQuantity] = useState(10);
  const [orders, setOrders] = useState([]);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  async function loadOrders() {
    const { data } = await api.get("/orders");
    setOrders(data.orders);
  }

  useEffect(() => {
    loadOrders();
    const socket = getSocket();
    if (!socket) return;
    socket.on("order:update", loadOrders);
    return () => socket.off("order:update", loadOrders);
  }, []);

  async function submit(e) {
    e.preventDefault();
    setMessage(null); setError(null);
    try {
      const { data } = await api.post("/orders", {
        symbol, side, orderType,
        quantity: Number(quantity),
        price: orderType === "LIMIT" ? Number(price) : undefined,
        stopPrice: orderType === "STOP_LOSS" ? Number(stopPrice) : undefined,
      });
      setMessage(`Order #${data.order.id} placed — ${data.order.status}`);
      loadOrders();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to place order");
    }
  }

  async function cancel(id) {
    await api.delete(`/orders/${id}`);
    loadOrders();
  }

  return (
    <div>
      <div className="page-heading">Trade</div>
      <div className="grid g2">

        <div className="card">
          <div className="card-label" style={{ marginBottom: 20 }}>Place Order</div>

          <div className="symbol-tabs">
            {SYMBOLS.map(s => (
              <div key={s} className={`sym-tab${s === symbol ? " active" : ""}`} onClick={() => setSymbol(s)}>{s}</div>
            ))}
          </div>

          <div className="side-toggle">
            <button
              type="button"
              className={`side-btn${side === "BUY" ? " active-buy" : ""}`}
              onClick={() => setSide("BUY")}
            >Buy</button>
            <button
              type="button"
              className={`side-btn${side === "SELL" ? " active-sell" : ""}`}
              onClick={() => setSide("SELL")}
            >Sell</button>
          </div>

          <form onSubmit={submit}>
            <div className="field">
              <label>Order Type</label>
              <select value={orderType} onChange={e => setOrderType(e.target.value)}>
                <option value="LIMIT">Limit</option>
                <option value="MARKET">Market</option>
                <option value="STOP_LOSS">Stop Loss</option>
              </select>
            </div>

            {orderType === "LIMIT" && (
              <div className="field">
                <label>Limit Price ($)</label>
                <input type="number" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="0.00" required />
              </div>
            )}
            {orderType === "STOP_LOSS" && (
              <div className="field">
                <label>Stop Trigger ($)</label>
                <input type="number" step="0.01" value={stopPrice} onChange={e => setStopPrice(e.target.value)} placeholder="0.00" required />
              </div>
            )}

            <div className="field">
              <label>Quantity (shares)</label>
              <input type="number" min="1" value={quantity} onChange={e => setQuantity(e.target.value)} required />
            </div>

            <button
              className={`btn btn-${side === "BUY" ? "buy" : "sell"}`}
              type="submit"
              style={{ width: "100%", marginTop: 4 }}
            >
              {side === "BUY" ? "Buy" : "Sell"} {symbol}
            </button>

            {message && <div style={{ marginTop: 12, color: "var(--green)", fontSize: 12, fontFamily: "var(--font-mono)" }}>{message}</div>}
            {error && <div className="error-msg">{error}</div>}
          </form>
        </div>

        <div className="card">
          <div className="card-label" style={{ marginBottom: 16 }}>Open Orders</div>
          {orders.length === 0
            ? <div className="empty">No orders yet</div>
            : (
              <table>
                <thead>
                  <tr><th>Symbol</th><th>Side</th><th>Type</th><th>Price</th><th>Qty</th><th>Status</th><th></th></tr>
                </thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.id}>
                      <td className="mono">{o.symbol}</td>
                      <td><span className={`badge ${o.side === "BUY" ? "buy" : "sell"}`}>{o.side}</span></td>
                      <td style={{ color: "var(--text-3)", fontSize: 11 }}>{o.order_type}</td>
                      <td className="mono">{o.price ? `$${Number(o.price).toFixed(2)}` : "—"}</td>
                      <td className="mono">{o.remaining_quantity}/{o.quantity}</td>
                      <td><span className="badge status">{o.status}</span></td>
                      <td>
                        {["OPEN","PARTIAL","PENDING"].includes(o.status) && (
                          <button className="btn btn-ghost" onClick={() => cancel(o.id)}>Cancel</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </div>
      </div>
    </div>
  );
}
