import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { getSocket, onReconnect } from "../../lib/socket.js";
import { fmt } from "../../lib/format.js";

const LEVELS = 6;
const time = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function Level({ level, side, most, onPick }) {
  return (
    <button type="button" className={`level ${side}`} title="Use this price in the order form" onClick={() => onPick(level.price)}>
      <span className="depth" style={{ width: `${(level.quantity / most) * 100}%` }} />
      <span className="num">{fmt(level.price)}</span>
      <span className="num">{level.quantity.toLocaleString("en-US")}</span>
    </button>
  );
}

export default function OrderBook({ symbol, onPick }) {
  const [book, setBook] = useState(null);
  const [recent, setRecent] = useState([]);

  useEffect(() => {
    let active = true;
    setBook(null);
    setRecent([]);
    const load = () => api.get(`/orders/book/${symbol}`).then(
      ({ data }) => { if (active) setBook(data); },
      (err) => console.warn("Could not load the order book", err)
    );
    load();

    const onBook = (next) => { if (next.symbol === symbol) setBook(next); };
    const onTrade = (trade) => { if (trade.symbol === symbol) setRecent((all) => [trade, ...all].slice(0, 8)); };
    const socket = getSocket();
    socket?.emit("subscribe_market", symbol);
    socket?.on("orderbook:update", onBook);
    socket?.on("trade", onTrade);
    // The server forgets the subscription when the connection drops.
    const stopReconnect = onReconnect(() => { socket?.emit("subscribe_market", symbol); load(); });

    return () => {
      active = false;
      stopReconnect();
      socket?.emit("unsubscribe_market", symbol);
      socket?.off("orderbook:update", onBook);
      socket?.off("trade", onTrade);
    };
  }, [symbol]);

  const asks = book?.asks.slice(0, LEVELS) ?? [];
  const bids = book?.bids.slice(0, LEVELS) ?? [];
  const most = Math.max(1, ...asks.map((l) => l.quantity), ...bids.map((l) => l.quantity));

  return (
    <section className="panel book" aria-label={`Order book for ${symbol}`}>
      <h2 className="panel-title">Order book</h2>
      <div className="book-head"><span>Price</span><span>Shares</span></div>
      {[...asks].reverse().map((l) => <Level key={l.price} level={l} side="ask" most={most} onPick={onPick} />)}
      <div className="spread">
        {asks[0] && bids[0] ? <>Spread <span className="num">{fmt(asks[0].price - bids[0].price)}</span></> : book ? "No offers on both sides yet" : "Loading…"}
      </div>
      {bids.map((l) => <Level key={l.price} level={l} side="bid" most={most} onPick={onPick} />)}

      {recent.length > 0 && (
        <>
          <h2 className="panel-title">Latest trades on TradeStream</h2>
          {recent.map((t) => (
            <div className="recent" key={t.id}>
              <span className="num">{fmt(t.price)}</span>
              <span className="num">{t.quantity}</span>
              <span className="num dim">{time(t.executed_at)}</span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
