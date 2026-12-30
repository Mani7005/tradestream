import { useState } from "react";
import { useAuth } from "../lib/authContext.jsx";
import { useTradingData } from "../lib/useTradingData.js";
import { availableShares } from "../lib/trading.js";
import TopBar from "../components/terminal/TopBar.jsx";
import Watchlist from "../components/terminal/Watchlist.jsx";
import LiveChart from "../components/terminal/LiveChart.jsx";
import OrderTicket from "../components/terminal/OrderTicket.jsx";
import OrderBook from "../components/terminal/OrderBook.jsx";
import AccountPanel from "../components/terminal/AccountPanel.jsx";
import "../components/terminal/terminal.css";

export default function Terminal() {
  const { user, logout } = useAuth();
  const data = useTradingData();
  const [symbol, setSymbol] = useState("AAPL");
  const [draft, setDraft] = useState({ side: "BUY", type: "MARKET", quantity: 10, price: "" });
  const { quotes, portfolio, orders, trades, failed } = data;

  if (!portfolio) {
    return (
      <div className="loading" role="status">
        {failed ? "The server isn't answering yet. Trying again…" : "Loading your account…"}
        <button type="button" className="link" onClick={logout}>Sign out</button>
      </div>
    );
  }

  // A price belongs to one stock, so it must not carry over to the next.
  function select(next) {
    if (next === symbol) return;
    setSymbol(next);
    setDraft((d) => ({ ...d, type: "MARKET", price: "" }));
  }

  // On small screens the order form is not next to the panel that was clicked.
  const showTicket = () => document.getElementById("order").scrollIntoView({ block: "nearest" });

  return (
    <div className="terminal">
      <TopBar data={data} user={user} onSignOut={logout} />
      <Watchlist quotes={quotes} selected={symbol} onSelect={select} />
      <LiveChart symbol={symbol} quote={quotes[symbol]} trades={trades} userId={user?.id} />
      <div className="side">
        <OrderTicket
          symbol={symbol} quote={quotes[symbol]} draft={draft} setDraft={setDraft}
          portfolio={portfolio} orders={orders} onPlaced={data.loadOrders}
        />
        <OrderBook
          symbol={symbol}
          onPick={(price) => { setDraft((d) => ({ ...d, type: "LIMIT", price: price.toFixed(2) })); showTicket(); }}
        />
      </div>
      <AccountPanel
        portfolio={portfolio} orders={orders} trades={trades} userId={user?.id}
        onSelect={select} onOrdersChanged={data.loadOrders}
        onSell={(p) => {
          setSymbol(p.symbol);
          setDraft({ side: "SELL", type: "MARKET", quantity: availableShares(portfolio, orders, p.symbol), price: "" });
          showTicket();
        }}
      />
    </div>
  );
}
