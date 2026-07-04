import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

function fmt(n) {
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  return <div className="chart-tooltip">${fmt(payload[0].value)}</div>;
}

export default function LiveChart({ symbol, history = [] }) {
  const first = history[0]?.price;
  const last = history[history.length - 1]?.price;
  const change = first != null && last != null ? last - first : 0;
  const changePct = first ? (change / first) * 100 : 0;
  const isUp = change >= 0;
  const lineColor = isUp ? "var(--gold)" : "var(--red)";

  return (
    <>
      <div className="chart-symbol-row">
        <div>
          <div className="chart-price-block">
            <span className="chart-price">{last != null ? `$${fmt(last)}` : "—"}</span>
            <span className={`chart-change ${isUp ? "up" : "down"}`}>
              {history.length > 1 ? `${isUp ? "+" : ""}${fmt(change)} (${isUp ? "+" : ""}${changePct.toFixed(2)}%)` : ""}
            </span>
          </div>
          <small className="chart-caption">{symbol} &middot; Live Market Price</small>
        </div>

        <span className="live-badge">
          <span className="live-pulse" />
          Live
        </span>
      </div>

      <div className="chart-canvas-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={lineColor} stopOpacity={0.28} />
                <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="time" hide />
            <Tooltip content={<ChartTooltip />} />
            <Area
              type="monotone"
              dataKey="price"
              stroke={lineColor}
              strokeWidth={2.5}
              fill="url(#chartFill)"
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
