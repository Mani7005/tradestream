import { Wallet, PieChart, TrendingUp, Activity } from "lucide-react";

const fmt = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function SummaryCards({ portfolio }) {
  const totalPnl = (portfolio.positions || []).reduce(
    (sum, p) => sum + (Number(p.unrealizedPnl) || 0),
    0
  );
  const pnlPositive = totalPnl >= 0;

  return (
    <div className="summary-grid">
      <div className="summary-card">
        <div className="summary-icon">
          <Wallet size={18} />
        </div>
        <div className="summary-title">Cash Balance</div>
        <div className="summary-value">${fmt(portfolio.user.balance)}</div>
        <div className="summary-sub">Available to trade</div>
      </div>

      <div className="summary-card">
        <div className="summary-icon">
          <PieChart size={18} />
        </div>
        <div className="summary-title">Holdings Value</div>
        <div className="summary-value gold">${fmt(portfolio.totalMarketValue)}</div>
        <div className="summary-sub">{portfolio.positions.length} holdings</div>
      </div>

      <div className="summary-card">
        <div className="summary-icon">
          <TrendingUp size={18} />
        </div>
        <div className="summary-title">Net Worth</div>
        <div className="summary-value">${fmt(portfolio.netWorth)}</div>
        <div className="summary-sub">Total account value</div>
      </div>

      <div className="summary-card">
        <div className="summary-icon">
          <Activity size={18} />
        </div>
        <div className="summary-title">Unrealized P&amp;L</div>
        <div className={`summary-value ${pnlPositive ? "green" : "red"}`}>
          {pnlPositive ? "+" : "-"}${fmt(Math.abs(totalPnl))}
        </div>
        <div className="summary-sub">Across open positions</div>
      </div>
    </div>
  );
}
