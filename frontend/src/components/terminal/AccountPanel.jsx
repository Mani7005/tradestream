import { useState } from "react";
import { api } from "../../lib/api.js";
import { fmt, signedMoney, signedPercent } from "../../lib/format.js";
import { isWaiting } from "../../lib/trading.js";

const TYPES = { LIMIT: "Limit", MARKET: "Market", STOP_LOSS: "Stop" };
const STATUSES = { OPEN: "Waiting", PENDING: "Waiting", PARTIAL: "Partly filled", FILLED: "Filled", CANCELLED: "Cancelled", REJECTED: "Rejected" };
const when = (t) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const tone = (n) => (n > 0 ? "up" : n < 0 ? "down" : "");
const Side = ({ side }) => <span className={side === "BUY" ? "buy-text" : "sell-text"}>{side === "BUY" ? "Buy" : "Sell"}</span>;

function Table({ head, empty, children }) {
  if (children.length === 0) return <p className="empty">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{head.map((h, i) => <th key={i} className={h.startsWith("#") ? "right" : ""}>{h.replace("#", "")}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Positions({ portfolio, onSelect, onSell }) {
  return (
    <Table head={["Symbol", "#Shares", "#Average cost", "#Price", "#Value", "#Share of holdings", "#P&L", ""]}
      empty="You don't own any shares yet. Pick a stock and place your first order.">
      {portfolio.positions.map((p) => (
        <tr key={p.symbol}>
          <td><button type="button" className="link strong" onClick={() => onSelect(p.symbol)}>{p.symbol}</button></td>
          <td className="right">{p.shares}</td>
          <td className="right">{fmt(p.average_price)}</td>
          <td className="right">{fmt(p.currentPrice)}</td>
          <td className="right">{fmt(p.marketValue)}</td>
          <td className="right">{((p.marketValue / portfolio.totalMarketValue) * 100).toFixed(1)}%</td>
          <td className={`right ${tone(p.unrealizedPnl)}`}>{signedMoney(p.unrealizedPnl)} ({signedPercent(p.unrealizedPnlPct)})</td>
          <td className="right"><button type="button" className="link" onClick={() => onSell(p)}>Sell</button></td>
        </tr>
      ))}
    </Table>
  );
}

function Orders({ orders, onChanged }) {
  const [error, setError] = useState(null);
  async function cancel(id) {
    setError(null);
    try {
      await api.delete(`/orders/${id}`);
    } catch (err) {
      setError(err.response?.data?.error || "The order could not be cancelled. Please try again.");
    }
    onChanged();
  }
  const sorted = [...orders.filter(isWaiting), ...orders.filter((o) => !isWaiting(o))];
  return (
    <>
      {error && <p className="empty down" role="alert">{error}</p>}
      <Table head={["Time", "Symbol", "Side", "Type", "#Price", "#Filled", "Status", ""]} empty="No orders yet.">
        {sorted.map((o) => (
          <tr key={o.id}>
            <td className="dim">{when(o.created_at)}</td>
            <td className="strong">{o.symbol}</td>
            <td><Side side={o.side} /></td>
            <td>{TYPES[o.order_type]}</td>
            <td className="right">{o.stop_price || o.price ? fmt(o.stop_price || o.price) : "Market"}</td>
            <td className="right">{o.quantity - o.remaining_quantity} / {o.quantity}</td>
            <td>{STATUSES[o.status]}</td>
            <td className="right">{isWaiting(o) && <button type="button" className="link" onClick={() => cancel(o.id)}>Cancel</button>}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function downloadCsv(trades, userId) {
  const rows = trades.map((t) => [
    t.id, t.symbol, t.buyer_id === userId ? "BUY" : "SELL", Number(t.price).toFixed(2), t.quantity,
    (t.price * t.quantity).toFixed(2), new Date(t.executed_at).toISOString(),
  ]);
  const csv = [["ID", "Symbol", "Side", "Price", "Shares", "Value", "Time"], ...rows].map((r) => r.join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: "tradestream-trades.csv" }).click();
  URL.revokeObjectURL(url);
}

function Trades({ trades, userId }) {
  return (
    <Table head={["Time", "Symbol", "Side", "#Shares", "#Price", "#Value"]} empty="No trades yet.">
      {trades.map((t) => (
        <tr key={t.id}>
          <td className="dim">{when(t.executed_at)}</td>
          <td className="strong">{t.symbol}</td>
          <td><Side side={t.buyer_id === userId ? "BUY" : "SELL"} /></td>
          <td className="right">{t.quantity}</td>
          <td className="right">{fmt(t.price)}</td>
          <td className="right">{fmt(t.price * t.quantity)}</td>
        </tr>
      ))}
    </Table>
  );
}

export default function AccountPanel({ portfolio, orders, trades, userId, onSelect, onSell, onOrdersChanged }) {
  const [tab, setTab] = useState("positions");
  const waiting = orders.filter(isWaiting).length;
  const tabs = [
    ["positions", "Positions", portfolio.positions.length],
    ["orders", "Orders", waiting],
    ["trades", "Trades", 0],
  ];
  return (
    <section className="panel account-panel" aria-label="Your account">
      <div className="tabs">
        {tabs.map(([id, label, count]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}{count > 0 && <span className="count">{count}</span>}
          </button>
        ))}
        {tab === "trades" && trades.length > 0 && (
          <button type="button" className="link export" onClick={() => downloadCsv(trades, userId)}>Download CSV</button>
        )}
      </div>
      <div className="tab-body">
        {tab === "positions" && <Positions portfolio={portfolio} onSelect={onSelect} onSell={onSell} />}
        {tab === "orders" && <Orders orders={orders} onChanged={onOrdersChanged} />}
        {tab === "trades" && <Trades trades={trades} userId={userId} />}
      </div>
    </section>
  );
}
