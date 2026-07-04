import React from "react";
import Dashboard from "./Dashboard.jsx";
import Trade from "./Trade.jsx";
import OrderBookPage from "./OrderBookPage.jsx";
import Portfolio from "./Portfolio.jsx";
import TradeHistory from "./TradeHistory.jsx";

/*
 * Single continuous scrolling experience.
 * Every section keeps its own data fetching / websocket subscriptions
 * exactly as before — only the layout changed from separate routes to
 * stacked, scroll-snapped sections with a fixed, scroll-spying navbar.
 */
export const SECTIONS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "trade", label: "Trade" },
  { id: "orderbook", label: "Order Book" },
  { id: "portfolio", label: "Portfolio" },
  { id: "history", label: "History" },
];

export default function Home() {
  return (
    <>
      <section id="dashboard" className="scroll-section">
        <div className="scroll-section-inner">
          <Dashboard />
        </div>
      </section>

      <section id="trade" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Trading Terminal</div>
          <Trade />
        </div>
      </section>

      <section id="orderbook" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Market Depth</div>
          <OrderBookPage />
        </div>
      </section>

      <section id="portfolio" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Account</div>
          <Portfolio />
        </div>
      </section>

      <section id="history" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Transactions</div>
          <TradeHistory />
        </div>
      </section>
    </>
  );
}
