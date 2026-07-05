import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

const fmt = n =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function ChartTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="chart-tooltip">
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>
        {payload[0]?.payload?.time}
      </div>
      ${fmt(payload[0].value)}
    </div>
  );
}

export default function LiveChart({ symbol, history = [] }) {
  const first = history[0]?.price;
  const last  = history[history.length - 1]?.price;
  const change    = first != null && last != null ? last - first : 0;
  const changePct = first ? (change / first) * 100 : 0;
  const isUp      = change >= 0;
  const color     = isUp ? "var(--green)" : "var(--red)";

  const prices = history.map(h => h.price).filter(Boolean);
  const minPrice = prices.length ? Math.min(...prices) * 0.9995 : 0;

  return (
    <>
      <div className="chart-top-row">
        <div>
          <div className="chart-price-block">
            <span className="chart-price">{last != null ? `$${fmt(last)}` : "—"}</span>
            <span className={`chart-change ${isUp ? "up" : "down"}`}>
              {history.length > 1
                ? `${isUp ? "+" : ""}${fmt(change)} (${isUp ? "+" : ""}${changePct.toFixed(2)}%)`
                : ""}
            </span>
          </div>
          <span className="chart-caption">{symbol} · Live Market Price</span>
        </div>
        <span className="live-dot">Live</span>
      </div>

      <div className="chart-canvas-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`fill-${symbol}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%"   stopColor={color} stopOpacity={0.15} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="time" hide />
            <YAxis domain={[minPrice, 'auto']} hide />
            <Tooltip content={<ChartTooltip />} />
            <Area
              type="monotone"
              dataKey="price"
              stroke={color}
              strokeWidth={1.5}
              fill={`url(#fill-${symbol})`}
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
