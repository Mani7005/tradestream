import "./dashboard.css";

const COMPANY_NAMES = {
  AAPL: "Apple Inc.",
  TSLA: "Tesla",
  NVDA: "NVIDIA",
  MSFT: "Microsoft",
  GOOGL: "Alphabet",
};

const fmt = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function MarketOverview({
  symbols,
  selectedSymbol,
  setSelectedSymbol,
}) {
  return (
    <section style={{ marginBottom: 40 }}>
      <div className="section-title">
        Market Overview
      </div>

      <div className="market-grid">
        {symbols.map((stock) => (
          <div
            key={stock.symbol}
            className={`market-card ${
              selectedSymbol === stock.symbol
                ? "market-card-active"
                : ""
            }`}
            onClick={() => setSelectedSymbol(stock.symbol)}
          >
            <div className="market-header">
              <div>
                <div className="market-symbol">
                  {stock.symbol}
                </div>

                <div className="market-company">
                  {COMPANY_NAMES[stock.symbol]}
                </div>
              </div>

              <div className="live-dot" />
            </div>

            <div className="market-price">
              ${fmt(stock.price)}
            </div>

            <div className="market-footer">
              Click to view chart
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}