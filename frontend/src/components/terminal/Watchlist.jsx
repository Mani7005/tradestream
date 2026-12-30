import { fmt, signedPercent } from "../../lib/format.js";
import { COMPANIES, SYMBOLS, dayChange } from "../../lib/trading.js";

export default function Watchlist({ quotes, selected, onSelect }) {
  return (
    <nav className="panel watchlist" aria-label="Watchlist">
      <h2 className="panel-title">Watchlist</h2>
      <ul>
        {SYMBOLS.map((symbol) => {
          const quote = quotes[symbol];
          const change = dayChange(quote);
          const tone = change ? (change.amount >= 0 ? "up" : "down") : "";
          return (
            <li key={symbol}>
              <button type="button" className="watch" aria-current={symbol === selected} onClick={() => onSelect(symbol)}>
                <span className="watch-symbol">{symbol}</span>
                <span className={`num ${tone}`}>{quote ? fmt(quote.price) : "—"}</span>
                <span className="watch-name">{COMPANIES[symbol]}</span>
                <span className={`num small ${tone}`}>{change ? signedPercent(change.percent) : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
