import React from "react";
import Hero from "../components/Hero.jsx";
import Dashboard from "./Dashboard.jsx";
import Trade from "./Trade.jsx";
import OrderBookPage from "./OrderBookPage.jsx";
import Portfolio from "./Portfolio.jsx";
import TradeHistory from "./TradeHistory.jsx";

export const SECTIONS = [
  { id: "hero",      label: "Overview"   },
  { id: "dashboard", label: "Dashboard"  },
  { id: "trade",     label: "Trade"      },
  { id: "orderbook", label: "Order Book" },
  { id: "portfolio", label: "Portfolio"  },
  { id: "history",   label: "History"    },
];

export default function Home() {
  const navigate = useNavigate();

  return (
    <>
      <section id="hero" className="scroll-section">
        <Hero onSignIn={() => {
          document.getElementById("dashboard")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }} />
      </section>

      <section id="dashboard" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Dashboard</div>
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
          <div className="page-heading">Order Book</div>
          <OrderBookPage />
        </div>
      </section>

      <section id="portfolio" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Account</div>
          <div className="page-heading">Portfolio</div>
          <Portfolio />
        </div>
      </section>

      <section id="history" className="scroll-section">
        <div className="scroll-section-inner">
          <div className="section-eyebrow">Transactions</div>
          <div className="page-heading">Trade History</div>
          <TradeHistory />
        </div>
      </section>
    </>
  );
}
