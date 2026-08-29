import React, { useEffect, useState, useRef } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";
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

  async function load() {
    const [{ data: p }, { data: m }] = await Promise.all([
      api.get("/portfolio"),
      api.get("/market/symbols"),
    ]);
    setPortfolio(p);
    setSymbols(m.symbols);

    const histories = await Promise.all(
      m.symbols.map(async ({ symbol, price }) => {
        try {
          const { data } = await api.get(`/market/candles/${symbol}?intervalMinutes=5`);
          const points = data.candles.map((candle) => ({
            time: new Date(candle.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            price: Number(candle.close),
          }));
          return [symbol, points.length ? points : [{ price, time: "" }]];
        } catch (err) {
          console.warn(`Failed to load chart history for ${symbol}`, err);
          return [symbol, [{ price, time: "" }]];
        }
      })
    );
    setHistory(Object.fromEntries(histories));
  }

  useEffect(() => {
    load();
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
      setHistory(h => ({
        ...h,
        [symbol]: [
          ...(h[symbol] || []),
          {
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
            price,
          },
        ].slice(-120),
      }));
    };

    socket.on("market:price", onPrice);
    socket.on("portfolio:update", load);
    return () => {
      socket.off("market:price", onPrice);
      socket.off("portfolio:update", load);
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
