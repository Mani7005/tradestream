const fmt = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function HoldingsSection({ portfolio, symbols }) {
  return (
    <div className="bottom-layout">
      <div className="holdings-card">
        <div className="section-header">
          <h3>Your Holdings</h3>
          <span>{portfolio.positions.length} Positions</span>
        </div>

        <table className="holdings-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Qty</th>
              <th>Avg. Price</th>
              <th>Current</th>
              <th>Value</th>
              <th>P&amp;L</th>
            </tr>
          </thead>

          <tbody>
            {portfolio.positions.length === 0 ? (
              <tr>
                <td colSpan="6">No positions yet</td>
              </tr>
            ) : (
              portfolio.positions.map((p) => {
                const qty = p.quantity ?? p.shares ?? 0;
                const avgPrice = p.averagePrice ?? p.average_price ?? 0;
                const currentPrice = p.currentPrice ?? avgPrice;
                const marketValue = p.marketValue ?? qty * currentPrice;
                const pnl = p.unrealizedPnl ?? marketValue - qty * avgPrice;
                const pnlPct =
                  p.unrealizedPnlPct ?? (avgPrice ? (pnl / (qty * avgPrice)) * 100 : 0);
                const positive = pnl >= 0;

                return (
                  <tr key={p.symbol}>
                    <td>
                      <div className="holdings-symbol">
                        <strong>{p.symbol}</strong>
                      </div>
                    </td>
                    <td className="mono">{qty}</td>
                    <td className="mono">${Number(avgPrice).toFixed(2)}</td>
                    <td className="mono">${Number(currentPrice).toFixed(2)}</td>
                    <td className="mono">${fmt(marketValue)}</td>
                    <td className={`mono ${positive ? "up" : "down"}`}>
                      {positive ? "+" : ""}${fmt(pnl)}
                      <br />
                      <small className="pnl-pct">
                        ({positive ? "+" : ""}
                        {pnlPct.toFixed(2)}%)
                      </small>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="activity-card">
        <div className="section-header">
          <h3>Market Activity</h3>
        </div>

        {symbols.map((s) => (
          <div className="activity-row" key={s.symbol}>
            <div>
              <strong>{s.symbol}</strong>
              <small>NASDAQ</small>
            </div>
            <div className="activity-price">${Number(s.price).toFixed(2)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
