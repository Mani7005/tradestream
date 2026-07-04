import LiveChart from "./LiveChart";
import Sparkline from "./Sparkline";

const fmt = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function MarketSection({
  symbols,
  history,
  selectedSymbol,
  setSelectedSymbol,
  flashes,
}) {
  return (
    <div className="market-layout">
      <div className="chart-card">
        <LiveChart symbol={selectedSymbol} history={history[selectedSymbol] || []} />

        <div className="chart-symbol-pills">
          {symbols.map((s) => (
            <button
              key={s.symbol}
              type="button"
              className={`chart-pill${s.symbol === selectedSymbol ? " active" : ""}`}
              onClick={() => setSelectedSymbol(s.symbol)}
            >
              {s.symbol}
            </button>
          ))}
        </div>
      </div>

      <div className="watchlist-card">
        <div className="section-header">
          <h3>Watchlist</h3>
        </div>

        {symbols.map((stock) => {
          const flash = flashes[stock.symbol];
          const points = (history[stock.symbol] || []).map((h) => h.price);

          return (
            <div
              key={stock.symbol}
              className={`watch-row${stock.symbol === selectedSymbol ? " active-row" : ""}`}
              onClick={() => setSelectedSymbol(stock.symbol)}
            >
              <div className="watch-identity">
                <strong>{stock.symbol}</strong>
                <small>NASDAQ</small>
              </div>

              <Sparkline data={points} />

              <div className="watch-price">
                <span
                  className={`watch-price-value ${
                    flash === "up" ? "flash-up green" : flash === "down" ? "flash-down red" : ""
                  }`}
                >
                  ${fmt(stock.price)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
