const fmt = n =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function HoldingsSection({ portfolio, symbols }) {
  return (
    <div className="bottom-layout">
      <div className="holdings-card">
        <div className="section-header">
          <h3>Your Holdings</h3>
          <span>{portfolio.positions.length} positions</span>
        </div>

        <table className="holdings-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Shares</th>
              <th>Avg. Cost</th>
              <th>Price</th>
              <th>Value</th>
              <th>P&amp;L</th>
            </tr>
          </thead>
          <tbody>
            {portfolio.positions.length === 0 ? (
              <tr>
                <td colSpan="6" className="empty empty-compact" style={{ textAlign: "center" }}>
                  No positions — place a trade to start.
                </td>
              </tr>
            ) : (
              portfolio.positions.map(p => {
                const qty       = p.quantity ?? p.shares ?? 0;
                const avgPrice  = p.averagePrice ?? p.average_price ?? 0;
                const curPrice  = p.currentPrice ?? avgPrice;
                const mv        = p.marketValue ?? qty * curPrice;
                const pnl       = p.unrealizedPnl ?? mv - qty * avgPrice;
                const pnlPct    = p.unrealizedPnlPct ?? (avgPrice ? (pnl / (qty * avgPrice)) * 100 : 0);
                const positive  = pnl >= 0;

                return (
                  <tr key={p.symbol}>
                    <td>
                      <span className="symbol-cell">{p.symbol}</span>
                    </td>
                    <td className="mono">{qty}</td>
                    <td className="mono">${Number(avgPrice).toFixed(2)}</td>
                    <td className="mono">${Number(curPrice).toFixed(2)}</td>
                    <td className="mono">${fmt(mv)}</td>
                    <td>
                      <div className={`holdings-pnl ${positive ? "up" : "down"}`}>
                        {positive ? "+" : ""}${fmt(pnl)}
                        <span className="holdings-pnl-pct">
                          {positive ? "+" : ""}{pnlPct.toFixed(2)}%
                        </span>
                      </div>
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
        {symbols.map(s => (
          <div className="activity-item" key={s.symbol}>
            <div>
              <span className="activity-sym">{s.symbol}</span>
              <span className="activity-exch">NASDAQ</span>
            </div>
            <span className="activity-price">${Number(s.price).toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
