import { fmt, signedMoney } from "../../lib/format.js";
import { availableCash, isTradingHours } from "../../lib/trading.js";

const QUIET_MS = 2 * 60_000;

function MarketStatus({ online, lastPriceAt }) {
  if (!online) return <span className="status warn">Connection lost. Reconnecting…</span>;
  if (!isTradingHours()) return <span className="status">US market closed</span>;
  // During trading hours with no prices, it may be a holiday, so do not claim it is open.
  if (Date.now() - lastPriceAt > QUIET_MS) return <span className="status">No live trades right now</span>;
  return <span className="status open">US market open</span>;
}

export default function TopBar({ data, user, onSignOut }) {
  const { portfolio, orders, online, lastPriceAt } = data;
  const pnl = portfolio.positions.reduce((sum, p) => sum + p.unrealizedPnl, 0);
  return (
    <header className="topbar">
      <span className="wordmark">TradeStream</span>
      <MarketStatus online={online} lastPriceAt={lastPriceAt} />
      <dl className="account">
        <div><dt>Account value</dt><dd>${fmt(portfolio.netWorth)}</dd></div>
        <div><dt>Available cash</dt><dd>${fmt(availableCash(portfolio, orders))}</dd></div>
        <div><dt>Open P&amp;L</dt><dd className={pnl > 0 ? "up" : pnl < 0 ? "down" : ""}>{signedMoney(pnl)}</dd></div>
      </dl>
      <div className="who">
        <span title={user?.email}>{user?.name || user?.email}</span>
        <button type="button" className="link" onClick={onSignOut}>Sign out</button>
      </div>
    </header>
  );
}
