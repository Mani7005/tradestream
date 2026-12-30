import React, { useEffect, useState, useRef } from "react";
import { api } from "../lib/api.js";
import { getSocket, onReconnect } from "../lib/socket.js";
import { applyPrice } from "../lib/trading.js";
import DashboardHeader from "../components/dashboard/DashboardHeader";
import SummaryCards from "../components/dashboard/SummaryCards";
import MarketSection from "../components/dashboard/MarketSection";
import HoldingsSection from "../components/dashboard/HoldingsSection";
import "../components/dashboard/dashboard.css";

export default function Dashboard() {
  const [portfolio, setPortfolio]       = useState(null);
  const [symbols, setSymbols]           = useState([]);
  const [history, setHistory]           = useState({});
  const [flashes, setFlashes]           = useState({});
  const [selectedSymbol, setSelectedSymbol] = useState("AAPL");
  const prevPrices = useRef({});

  async function loadPortfolio() {
    try {
      const { data } = await api.get("/portfolio");
      setPortfolio(data);
    } catch (err) {
      console.warn("Failed to load the portfolio", err);
    }
  }

  async function loadMarket() {
    let m;
    try {
      m = (await api.get("/market/symbols")).data;
    } catch (err) {
      console.warn("Failed to load prices", err);
      return;
    }
    setSymbols(m.symbols);

    const histories = await Promise.all(
      m.symbols.map(async ({ symbol, price }) => {
        try {
          const { data } = await api.get(`/market/candles/${symbol}?intervalMinutes=5`);
          const closes = data.candles.slice(-78).map((candle) => Number(candle.close));
          return [symbol, [...closes, price]];
        } catch (err) {
          console.warn(`Failed to load chart history for ${symbol}`, err);
          return [symbol, [price]];
        }
      })
    );
    setHistory(Object.fromEntries(histories));
  }

  useEffect(() => {
    loadPortfolio();
    loadMarket();
    const socket = getSocket();
    if (!socket) return;

    const onPrice = ({ symbol, price }) => {
      const prev = prevPrices.current[symbol];
      if (prev != null) {
        const dir = price > prev ? "up" : price < prev ? "down" : null;
        if (dir) {
          setFlashes(f => ({ ...f, [symbol]: dir }));
          setTimeout(() => setFlashes(f => { const n = { ...f }; delete n[symbol]; return n; }), 800);
        }
      }
      prevPrices.current[symbol] = price;
      setSymbols(prev => prev.map(s => (s.symbol === symbol ? { ...s, price } : s)));
      setPortfolio(p => applyPrice(p, symbol, price));
      // The last sparkline point follows the live price; the earlier ones are 5-minute closes.
      setHistory(h => ({ ...h, [symbol]: [...(h[symbol] || []).slice(0, -1), price] }));
    };

    socket.on("market:price", onPrice);
    socket.on("portfolio:update", loadPortfolio);
    const stopReconnect = onReconnect(() => { loadPortfolio(); loadMarket(); });
    return () => {
      stopReconnect();
      socket.off("market:price", onPrice);
      socket.off("portfolio:update", loadPortfolio);
    };
  }, []);

  if (!portfolio) return <div className="loading-state">Loading market data…</div>;

  return (
    <div>
      <DashboardHeader />
      <SummaryCards portfolio={portfolio} />
      <MarketSection
        symbols={symbols}
        history={history}
        flashes={flashes}
        selectedSymbol={selectedSymbol}
        setSelectedSymbol={setSelectedSymbol}
      />
      <HoldingsSection portfolio={portfolio} symbols={symbols} />
    </div>
  );
}
