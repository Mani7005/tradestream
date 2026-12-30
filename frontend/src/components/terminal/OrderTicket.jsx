import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { fmt } from "../../lib/format.js";
import { availableCash, availableShares, describeOrder, priceToFillNow } from "../../lib/trading.js";

const HINTS = {
  "BUY MARKET": "Buys at the best price on offer, up to 0.1% above it.",
  "SELL MARKET": "Sells at the best price on offer.",
  "BUY LIMIT": "Buys at your price or lower. Waits until someone sells there.",
  "SELL LIMIT": "Sells at your price or higher. Waits until someone buys there.",
  "SELL STOP_LOSS": "Sells once a trade happens at your stop price or lower.",
};

const errorText = (err, fallback) => err.response?.data?.error || fallback;

/** draft is the order being written. Other panels can fill it in, for example by clicking a price. */
export default function OrderTicket({ symbol, quote, draft, setDraft, portfolio, orders, onPlaced }) {
  const { side, type, quantity, price } = draft;
  const [placed, setPlaced] = useState(null);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const change = (next) => setDraft({ ...draft, ...next });

  useEffect(() => { setPlaced(null); setError(null); }, [symbol]);

  async function submit(e) {
    e.preventDefault();
    setPlaced(null); setError(null); setSending(true);
    const order = { symbol, side, orderType: type, quantity: Number(quantity) };
    try {
      if (type === "LIMIT") order.price = Number(price);
      if (type === "STOP_LOSS") order.stopPrice = Number(price);
      if (type === "MARKET" && side === "BUY") {
        // The exchange must hold the money first, so a buy needs a highest price.
        const highest = priceToFillNow((await api.get(`/orders/book/${symbol}`)).data, "BUY");
        if (!highest) { setError(`Nobody is selling ${symbol} right now. Try again in a moment.`); return; }
        Object.assign(order, { orderType: "LIMIT", price: Number(highest) });
      }
      setPlaced((await api.post("/orders", order)).data.order);
      onPlaced();
    } catch (err) {
      setError(errorText(err, "The order could not be placed. Please try again."));
    } finally {
      setSending(false);
    }
  }

  const each = type === "MARKET" ? quote?.price : Number(price);
  const total = each > 0 && quantity > 0 ? each * quantity : null;
  // The list refreshes on every order update, so the message follows the order until it is done.
  const current = placed && (orders.find((o) => o.id === placed.id) ?? placed);

  return (
    <section className="panel ticket" id="order" aria-label="New order">
      <div className="sides">
        {["BUY", "SELL"].map((s) => (
          <button
            key={s} type="button" className={s.toLowerCase()} aria-pressed={side === s}
            onClick={() => change({ side: s, type: s === "BUY" && type === "STOP_LOSS" ? "MARKET" : type })}
          >{s === "BUY" ? "Buy" : "Sell"}</button>
        ))}
      </div>

      <form onSubmit={submit}>
        <div className="types" role="group" aria-label="Order type">
          {[["MARKET", "Market"], ["LIMIT", "Limit"], ...(side === "SELL" ? [["STOP_LOSS", "Stop"]] : [])].map(([value, label]) => (
            <button
              key={value} type="button" aria-pressed={type === value}
              onClick={() => change({ type: value, price: value === "MARKET" ? "" : price || quote?.price.toFixed(2) || "" })}
            >{label}</button>
          ))}
        </div>

        <label className="field">
          <span>Shares</span>
          <input type="number" min="1" step="1" required value={quantity} onChange={(e) => change({ quantity: e.target.value })} />
        </label>
        {type !== "MARKET" && (
          <label className="field">
            <span>{type === "LIMIT" ? "Limit price" : "Stop price"}</span>
            <input type="number" min="0.01" step="0.01" required value={price} onChange={(e) => change({ price: e.target.value })} />
          </label>
        )}

        <dl className="sums">
          <div><dt>{side === "BUY" ? "Cost" : "Proceeds"}{type === "MARKET" && ", about"}</dt><dd>{total ? `$${fmt(total)}` : "—"}</dd></div>
          {side === "BUY"
            ? <div><dt>Available cash</dt><dd>${fmt(availableCash(portfolio, orders))}</dd></div>
            : <div><dt>Shares you can sell</dt><dd>{availableShares(portfolio, orders, symbol)}</dd></div>}
        </dl>

        <button type="submit" className={`submit ${side.toLowerCase()}`} disabled={sending}>
          {sending ? "Sending…" : `${side === "BUY" ? "Buy" : "Sell"} ${symbol}`}
        </button>
        {current && <p className="result" role="status">{describeOrder(current)}</p>}
        {error && <p className="result down" role="alert">{error}</p>}
        <p className="hint">{HINTS[`${side} ${type}`]}</p>
      </form>
    </section>
  );
}
