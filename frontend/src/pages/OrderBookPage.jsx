import React, { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { getSocket, onReconnect } from "../lib/socket.js";

const SYMBOLS = ["AAPL", "TSLA", "NVDA", "GOOGL", "MSFT"];

export default function OrderBookPage() {
  const [symbol, setSymbol] = useState("AAPL");
  const [book,   setBook]   = useState({ bids: [], asks: [] });
  const [trades, setTrades] = useState([]);

  useEffect(() => {
    let active = true;
    setTrades([]);
    const load = () => api.get(`/orders/book/${symbol}`).then(
      ({ data }) => { if (active) setBook(data); },
      (err) => console.warn("Failed to load the order book", err)
    );
    load();

    const socket = getSocket();
    if (!socket) return () => { active = false; };

    socket.emit("subscribe_market", symbol);
    // The server forgets the subscription when the connection drops.
    const stopReconnect = onReconnect(() => { socket.emit("subscribe_market", symbol); load(); });

    const onBook  = snap => { if (snap.symbol === symbol) setBook(snap); };
    const onTrade = trade => {
      if (trade.symbol === symbol) setTrades(prev => [trade, ...prev].slice(0, 30));
    };

    socket.on("orderbook:update", onBook);
    socket.on("trade", onTrade);

    return () => {
      active = false;
      stopReconnect();
      socket.emit("unsubscribe_market", symbol);
      socket.off("orderbook:update", onBook);
      socket.off("trade", onTrade);
    };
  }, [symbol]);

  const maxQty = Math.max(
    ...book.bids.map(b => b.quantity),
    ...book.asks.map(a => a.quantity),
    1
  );

  const spread = book.asks[0] && book.bids[0]
    ? (book.asks[0].price - book.bids[0].price).toFixed(2)
    : "—";

  return (
    <div>
      <div className="symbol-tabs">
        {SYMBOLS.map(s => (
          <button
            key={s}
            type="button"
            className={`sym-tab${s === symbol ? " active" : ""}`}
            onClick={() => setSymbol(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="ob-layout">
        <div className="card ob-book">
          <div className="ob-book-header">
            <span className="ob-book-title">Depth</span>
            {book.bids[0] && book.asks[0] && (
              <div className="ob-spread-badge">
                <span className="mono-sm">Spread {spread}</span>
              </div>
            )}
          </div>

          <div className="depth-columns">
            <div>
              <div className="depth-side-label depth-label-buy">Bids</div>
              {book.bids.length === 0 ? (
                <div className="empty empty-compact">No bids</div>
              ) : book.bids.map((b, i) => (
                <div className="depth-row" key={i}>
                  <div className="depth-bar buy" style={{ width: `${(b.quantity / maxQty) * 100}%` }} />
                  <span className="depth-price-buy">${b.price.toFixed(2)}</span>
                  <span className="depth-qty">{b.quantity.toLocaleString()}</span>
                </div>
              ))}
            </div>

            <div>
              <div className="depth-side-label depth-label-sell">Asks</div>
              {book.asks.length === 0 ? (
                <div className="empty empty-compact">No asks</div>
              ) : book.asks.map((a, i) => (
                <div className="depth-row" key={i}>
                  <div className="depth-bar sell" style={{ width: `${(a.quantity / maxQty) * 100}%` }} />
                  <span className="depth-price-sell">${a.price.toFixed(2)}</span>
                  <span className="depth-qty">{a.quantity.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-label mb">Live Executions</div>
          {trades.length === 0 ? (
            <div className="empty">Waiting for trades on {symbol}…</div>
          ) : (
            <div className="trade-feed">
              {trades.map((t, i) => (
                <div className="feed-row" key={i}>
                  <span className="feed-price">${Number(t.price).toFixed(2)}</span>
                  <span className="feed-qty">{t.quantity} sh</span>
                  <span className="feed-time">
                    {new Date(t.executed_at || Date.now()).toLocaleTimeString([], {
                      hour: "2-digit", minute: "2-digit", second: "2-digit",
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
