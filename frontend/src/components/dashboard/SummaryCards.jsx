const fmt = n =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SummaryCards({ portfolio }) {
  const totalPnl = (portfolio.positions || []).reduce(
    (sum, p) => sum + (Number(p.unrealizedPnl) || 0), 0
  );
  const pnlPositive = totalPnl >= 0;

  const stats = [
    { label: "Cash Balance",   value: `$${fmt(portfolio.user.balance)}`,      cls: "",       sub: "Available to trade" },
    { label: "Holdings Value", value: `$${fmt(portfolio.totalMarketValue)}`,   cls: "gold",   sub: `${portfolio.positions.length} positions` },
    { label: "Net Worth",      value: `$${fmt(portfolio.netWorth)}`,           cls: "",       sub: "Total account value" },
    {
      label: "Unrealized P&L",
      value: `${pnlPositive ? "+" : "-"}$${fmt(Math.abs(totalPnl))}`,
      cls: pnlPositive ? "green" : "red",
      sub: "Open positions",
    },
  ];

  return (
    <div className="stat-row">
      {stats.map(s => (
        <div className="stat-cell" key={s.label}>
          <span className="stat-label">{s.label}</span>
          <span className={`stat-value ${s.cls}`}>{s.value}</span>
          <span className="stat-sub">{s.sub}</span>
        </div>
      ))}
    </div>
  );
}
