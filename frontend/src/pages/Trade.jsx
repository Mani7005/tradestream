import React, { useEffect, useState, useCallback } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";

const SYMBOLS = ["AAPL", "TSLA", "NVDA", "GOOGL", "MSFT"];

const STATUS_CLS = {
  FILLED:    "status-filled",
  PARTIAL:   "status-partial",
  OPEN:      "status-open",
  CANCELLED: "status",
  PENDING:   "status",
};

export default function Trade() {
  const [symbol,    setSymbol]    = useState("AAPL");
  const [side,      setSide]      = useState("BUY");
  const [orderType, setOrderType] = useState("LIMIT");
  const [price,     setPrice]     = useState("");
  const [stopPrice, setStopPrice] = useState("");
  const [quantity,  setQuantity]  = useState(10);
  const [orders,    setOrders]    = useState([]);
  const [message,   setMessage]   = useState(null);
  const [error,     setError]     = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadOrders = useCallback(async () => {
    const { data } = await api.get("/orders");
    setOrders(data.orders);
  }, []);

  useEffect(() => {
    loadOrders();
    const socket = getSocket();
    if (!socket) return;
    socket.on("order:update", loadOrders);
    return () => socket.off("order:update", loadOrders);
  }, [loadOrders]);

  async function submit(e) {
    e.preventDefault();
    setMessage(null); setError(null); setSubmitting(true);
    try {
      const { data } = await api.post("/orders", {
        symbol, side, orderType,
        quantity: Number(quantity),
        price:     orderType === "LIMIT"     ? Number(price)     : undefined,
        stopPrice: orderType === "STOP_LOSS" ? Number(stopPrice) : undefined,
      });
      setMessage(`Order #${data.order.id} placed — ${data.order.status}`);
      loadOrders();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to place order");
    } finally {
      setSubmitting(false);
    }
  }

  async function cancel(id) {
    try {
      await api.delete(`/orders/${id}`);
      loadOrders();
    } catch {}
  }

  const openOrders = orders.filter(o => ["OPEN","PARTIAL","PENDING"].includes(o.status));
  const recentOrders = orders.slice(0, 20);

  return (
    <div className="trade-layout">
      {/* — order form — */}
      <div className="trade-form-col">
        <div className="card">
          <div className="card-label mb">New Order</div>

          <div className="symbol-tabs">
            {SYMBOLS.map(s => (
              <div
                key={s}
                className={`sym-tab${s === symbol ? " active" : ""}`}
                onClick={() => setSymbol(s)}
              >
                {s}
              </div>
            ))}
          </div>

          <div className="side-toggle">
            <button
              type="button"
              className={`side-btn${side === "BUY"  ? " active-buy"  : ""}`}
              onClick={() => {
                setSide("BUY");
                // Buy orders must reserve a known maximum spend. A limit price is
                // therefore required until a max-notional market-order flow exists.
                if (orderType !== "LIMIT") setOrderType("LIMIT");
              }}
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
                <option value="MARKET" disabled={side === "BUY"}>Market</option>
                <option value="STOP_LOSS" disabled={side === "BUY"}>Stop Loss</option>
              </select>
              {side === "BUY" && <small>Buy orders require a limit price so funds can be reserved.</small>}
            </div>

            {orderType === "LIMIT" && (
              <div className="field">
                <label>Limit Price ($)</label>
                <input
                  type="number" step="0.01" min="0.01"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
            )}

            {orderType === "STOP_LOSS" && (
              <div className="field">
                <label>Stop Trigger Price ($)</label>
                <input
                  type="number" step="0.01" min="0.01"
                  value={stopPrice}
                  onChange={e => setStopPrice(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
            )}

            <div className="field">
              <label>Quantity (shares)</label>
              <input
                type="number" min="1" step="1"
                value={quantity}
                onChange={e => setQuantity(e.target.value)}
                required
              />
            </div>

            {orderType === "LIMIT" && price && quantity && (
              <div className="order-preview">
                <div className="op-row">
                  <span>Estimated Value</span>
                  <span>${(Number(price) * Number(quantity)).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="op-row">
                  <span>Symbol</span>
                  <span className="mono">{symbol}</span>
                </div>
                <div className="op-row">
                  <span>Side</span>
                  <span className={side === "BUY" ? "up" : "down"}>{side}</span>
                </div>
              </div>
            )}

            <button
              className={`btn btn-full mt ${side === "BUY" ? "btn-buy" : "btn-sell"}`}
              type="submit"
              disabled={submitting}
            >
              {submitting ? "Placing…" : `${side === "BUY" ? "Buy" : "Sell"} ${symbol}`}
            </button>

            {message && <div className="success-msg">{message}</div>}
            {error   && <div className="error-msg">{error}</div>}
          </form>
        </div>

        {/* open orders compact */}
        {openOrders.length > 0 && (
          <div className="card" style={{ marginTop: 12 }}>
            <div className="card-label mb">Open Orders ({openOrders.length})</div>
            {openOrders.map(o => (
              <div className="open-order-row" key={o.id}>
                <div className="oor-left">
                  <span className={`badge ${o.side === "BUY" ? "buy" : "sell"}`}>{o.side}</span>
                  <span className="mono" style={{ color: "var(--text)" }}>{o.symbol}</span>
                  <span className="mono-sm">{o.remaining_quantity}/{o.quantity} sh</span>
                  {o.price && <span className="mono-sm">${Number(o.price).toFixed(2)}</span>}
                </div>
                <button className="btn-ghost btn-sm" onClick={() => cancel(o.id)}>Cancel</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* — orders table — */}
      <div className="card">
        <div className="card-label mb">Order History</div>
        {recentOrders.length === 0 ? (
          <div className="empty">No orders yet. Place your first order above.</div>
        ) : (
          <table className="ts-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Symbol</th>
                <th>Side</th>
                <th>Type</th>
                <th>Price</th>
                <th>Qty</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {recentOrders.map(o => (
                <tr key={o.id}>
                  <td className="mono-sm">{o.id}</td>
                  <td className="symbol-cell">{o.symbol}</td>
                  <td><span className={`badge ${o.side === "BUY" ? "buy" : "sell"}`}>{o.side}</span></td>
                  <td className="type-cell">{o.order_type}</td>
                  <td className="mono">{o.price ? `$${Number(o.price).toFixed(2)}` : "—"}</td>
                  <td className="mono">{o.remaining_quantity}/{o.quantity}</td>
                  <td>
                    <span className={`badge ${STATUS_CLS[o.status] || "status"}`}>
                      {o.status}
                    </span>
                  </td>
                  <td>
                    {["OPEN","PARTIAL","PENDING"].includes(o.status) && (
                      <button className="btn-ghost btn-sm" onClick={() => cancel(o.id)}>Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
