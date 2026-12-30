import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import Watchlist from "../components/terminal/Watchlist.jsx";
import LiveChart from "../components/terminal/LiveChart.jsx";
import "../components/terminal/terminal.css";
import "./public.css";

const REFRESH_MS = 10_000;

function usePublicQuotes() {
  const [quotes, setQuotes] = useState({});
  useEffect(() => {
    let timer;
    let stopped = false;
    async function load() {
      if (!document.hidden) try {
        const { data } = await api.get("/market/symbols");
        if (!stopped) setQuotes(Object.fromEntries(data.symbols.map((quote) => [quote.symbol, quote])));
      } catch (err) {
        console.warn("Prices are not available yet", err); // the free server may be waking up
      }
      if (!stopped) timer = setTimeout(load, REFRESH_MS);
    }
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);
  return quotes;
}

export default function Landing() {
  const quotes = usePublicQuotes();
  const [symbol, setSymbol] = useState("AAPL");
  return (
    <div className="landing">
      <header className="landing-head">
        <span className="wordmark">TradeStream</span>
        <Link to="/login" className="link">Sign in</Link>
      </header>

      <main>
        <div className="intro">
          <h1>Practise trading at real market prices</h1>
          <p>Open an account with $100,000 of practice money, buy and sell US stocks, and see how your decisions turn out.</p>
          <div className="actions">
            <Link to="/signup" className="button">Open a practice account</Link>
          </div>
        </div>

        <div className="market">
          <Watchlist quotes={quotes} selected={symbol} onSelect={setSymbol} />
          <LiveChart symbol={symbol} quote={quotes[symbol]} />
        </div>

        <div className="facts">
          <div><h2>A working exchange</h2><p>Orders go into an order book and are matched by price first, then by time.</p></div>
          <div><h2>Three order types</h2><p>Market, limit and stop orders. You can cancel any order that is still waiting.</p></div>
          <div><h2>Always someone to trade with</h2><p>An automated trader quotes a buying and a selling price for all five stocks.</p></div>
        </div>
        <p className="fineprint">TradeStream is a simulator. No real money or shares are involved.</p>
      </main>
    </div>
  );
}
