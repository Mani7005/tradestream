import React, { useEffect, useState, useRef } from "react";
import { api } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";
import LiveChart from "../components/dashboard/LiveChart";
import DashboardHero from "../components/dashboard/DashboardHero";
import SummaryCards from "../components/dashboard/SummaryCards";
import MarketOverview from "../components/dashboard/MarketOverview";

const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Sparkline({ data = [] }) {
  if (data.length < 2) return <svg className="sparkline" viewBox="0 0 100 32" />;
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${30 - ((v - min) / range) * 26}`).join(" ");
  const up = data[data.length - 1] >= data[0];
  return (
    <svg className="sparkline" viewBox="0 0 100 32" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={up ? "var(--green)" : "var(--red)"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Dashboard() {
  const [portfolio, setPortfolio] = useState(null);
  const [symbols, setSymbols] = useState([]);
  const prevPrices = useRef({});
  const [flashes, setFlashes] = useState({});
  const [history, setHistory] = useState({});
  const MAX_POINTS = 100;
  const [selectedSymbol, setSelectedSymbol] = useState("AAPL");

  async function load() {
    const [{ data: p }, { data: m }] = await Promise.all([
      api.get("/portfolio"),
      api.get("/market/symbols"),
    ]);
    setPortfolio(p);
    setSymbols(m.symbols);
    setHistory(h => {
      const next = { ...h };
      m.symbols.forEach(s => { if (!next[s.symbol]) next[s.symbol] = Array(20).fill(s.price); });
      return next;
    });
  }

  useEffect(() => {
    load();
    const socket = getSocket();
    if (!socket) return;

    const onPrice = ({ symbol, price }) => {
      const prev = prevPrices.current[symbol];
      if (prev) {
        const dir = price > prev ? "up" : price < prev ? "down" : null;
        if (dir) {
          setFlashes(f => ({ ...f, [symbol]: dir }));
          setTimeout(() => setFlashes(f => { const n = { ...f }; delete n[symbol]; return n; }), 700);
        }
      }
      prevPrices.current[symbol] = price;
      setSymbols(prev => prev.map(s => s.symbol === symbol ? { ...s, price } : s));
      setHistory(h => ({
  ...h,
  [symbol]: [
    ...(h[symbol] || []),
    {
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
         }),
      price,
    },
  ].slice(-100),
}));
    };
    socket.on("market:price", onPrice);
    socket.on("portfolio:update", load);
    return () => { socket.off("market:price", onPrice); socket.off("portfolio:update", load); };
  }, []);

  if (!portfolio) return <div className="main"><div style={{ color: "var(--text-3)", fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 20, marginTop: 80, textAlign: "center" }}>Loading market data...</div></div>;

  return (
  <div>
    

    <DashboardHero />
    <SummaryCards portfolio={portfolio} />

    <MarketOverview
    symbols={symbols}
    selectedSymbol={selectedSymbol}
    setSelectedSymbol={setSelectedSymbol}
    />

    <LiveChart
      symbol={selectedSymbol}
      history={history[selectedSymbol] || []}
    />

  </div>
);
}