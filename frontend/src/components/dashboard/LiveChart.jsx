import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, ComposedChart, Area, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceDot, ReferenceLine,
} from "recharts";
import { api } from "../../lib/api.js";
import { getSocket } from "../../lib/socket.js";
import { useAuth } from "../../lib/authContext.jsx";
import { RANGES, addTick, lastTradingDays, updateCandles, tradeMarkers, priceDomain } from "./chartData.js";

const fmt = n =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clock = (t, seconds) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", ...(seconds && { second: "2-digit" }) });
const day = t => new Date(t).toLocaleDateString([], { day: "numeric", month: "short" });

const sideColor = side => (side === "BUY" ? "var(--green)" : "var(--red)");

function ChartTooltip({ active, payload, range, markers }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="chart-tooltip">
      <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 2 }}>
        {range === "LIVE" ? clock(point.t, true) : `${day(point.t)}, ${clock(point.t)}`}
      </div>
      {point.open == null ? `$${fmt(point.close)}` : (
        <div className="ohlc">
          <span>Open</span><span>${fmt(point.open)}</span>
          <span>High</span><span>${fmt(point.high)}</span>
          <span>Low</span><span>${fmt(point.low)}</span>
          <span>Close</span><span>${fmt(point.close)}</span>
        </div>
      )}
      {markers.filter(m => m.t === point.t).map(m => (
        <div key={m.id} style={{ color: sideColor(m.side) }}>
          You {m.side === "BUY" ? "bought" : "sold"} {m.quantity} @ ${fmt(m.price)}
        </div>
      ))}
    </div>
  );
}

/** One candle. The bar spans low to high; the body between open and close is drawn inside it. */
function Candle({ x, y, width, height, payload }) {
  const { open, high, low, close } = payload;
  const color = close >= open ? "var(--green)" : "var(--red)";
  const perDollar = high > low ? height / (high - low) : 0;
  const bodyTop = y + (high - Math.max(open, close)) * perDollar;
  const bodyHeight = Math.max(1, Math.abs(close - open) * perDollar);
  const middle = x + width / 2;
  return (
    <g>
      <line x1={middle} x2={middle} y1={y} y2={y + height} stroke={color} />
      <rect x={x} y={bodyTop} width={width} height={bodyHeight} fill={color} />
    </g>
  );
}

export default function LiveChart({ symbol }) {
  const { user } = useAuth();
  const [range, setRange] = useState("LIVE");
  const [style, setStyle] = useState("line");
  const [points, setPoints] = useState(null); // null while loading
  const [trades, setTrades] = useState([]);
  const [simulated, setSimulated] = useState(false);
  const [online, setOnline] = useState(() => getSocket()?.connected ?? false);

  // Load the past for this symbol and range, then let live prices extend it.
  useEffect(() => {
    let current = true;
    const { intervalMinutes, days } = RANGES[range];
    const socket = getSocket();

    async function load() {
      try {
        // The ticks endpoint also says whether prices are simulated, so every range asks it.
        const [ticks, candles] = await Promise.all([
          api.get(`/market/ticks/${symbol}`),
          intervalMinutes && api.get(`/market/candles/${symbol}?intervalMinutes=${intervalMinutes}`),
        ]);
        if (!current) return;
        setSimulated(ticks.data.simulated);
        setPoints(candles
          ? lastTradingDays(candles.data.candles.map(({ timestamp, ...ohlc }) => ({ t: timestamp, ...ohlc })), days)
          : ticks.data.ticks.map(({ timestamp, price }) => ({ t: timestamp, close: price })));
      } catch (err) {
        console.warn(`Failed to load chart history for ${symbol}`, err);
        if (current) setPoints(p => p ?? []);
      }
    }

    const onPrice = (tick) => {
      if (tick.symbol !== symbol) return;
      const now = Date.now();
      setPoints(p => p && (intervalMinutes
        ? updateCandles(p, tick.price, now, RANGES[range])
        : addTick(p, tick.price, now)));
    };
    const onConnect = () => { setOnline(true); load(); }; // fills the gap after a lost connection
    const onDisconnect = () => setOnline(false);

    setPoints(null);
    load();
    setOnline(socket?.connected ?? false);
    socket?.on("market:price", onPrice);
    socket?.on("connect", onConnect);
    socket?.on("disconnect", onDisconnect);
    return () => {
      current = false;
      socket?.off("market:price", onPrice);
      socket?.off("connect", onConnect);
      socket?.off("disconnect", onDisconnect);
    };
  }, [symbol, range]);

  useEffect(() => {
    const socket = getSocket();
    const loadTrades = () =>
      api.get("/portfolio/trades").then(({ data }) => setTrades(data.trades), () => {});
    loadTrades();
    socket?.on("portfolio:update", loadTrades);
    return () => socket?.off("portfolio:update", loadTrades);
  }, []);

  const data = points ?? [];
  const markers = useMemo(() => tradeMarkers(trades, data, symbol, user?.id), [trades, points, symbol, user?.id]);

  const live = range === "LIVE";
  const candlesticks = style === "candles" && !live;
  const first = data[0]?.open ?? data[0]?.close;
  const last = data.at(-1)?.close;
  const change = last != null ? last - first : 0;
  const isUp = change >= 0;
  const sign = isUp ? "+" : "-";
  const color = isUp ? "var(--green)" : "var(--red)";
  const axis = { stroke: "none", tick: { fill: "var(--text-2)", fontSize: 10 } };

  return (
    <>
      <div className="chart-top-row">
        <div>
          <div className="chart-price-block">
            <span className="chart-price">{last != null ? `$${fmt(last)}` : "—"}</span>
            <span className={`chart-change ${isUp ? "up" : "down"}`}>
              {data.length > 1 && `${sign}$${fmt(Math.abs(change))} (${sign}${Math.abs((change / first) * 100).toFixed(2)}%)`}
            </span>
          </div>
          <span className="chart-caption">
            {symbol} · {simulated ? "Simulated live price" : "Live market price"} · {RANGES[range].caption}
          </span>
        </div>
        <div className="chart-controls">
          {Object.entries(RANGES).map(([key, { label }]) => (
            <button
              key={key} type="button" aria-pressed={key === range}
              className={`chart-pill${key === range ? " active" : ""}`}
              onClick={() => setRange(key)}
            >{label}</button>
          ))}
          {!live && (
            <button
              type="button" aria-pressed={candlesticks}
              className={`chart-pill${candlesticks ? " active" : ""}`}
              onClick={() => setStyle(candlesticks ? "line" : "candles")}
            >Candles</button>
          )}
          <span className={`live-dot${online ? "" : " offline"}`}>{online ? "Live" : "Reconnecting"}</span>
        </div>
      </div>

      <div className="chart-canvas-wrap">
        {data.length < 2 ? (
          <div className="chart-empty">
            {!points ? "Loading chart…" : live ? "Waiting for prices…" : "Collecting price history. A new point is added every few minutes while the market is open."}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={420}>
            <ComposedChart data={data} margin={{ top: 8, right: 0, left: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="live-chart-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%"   stopColor={color} stopOpacity={0.15} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" />
              {/* Live time runs evenly; candles sit side by side so nights and weekends leave no gap. */}
              <XAxis
                dataKey="t" {...axis} minTickGap={48}
                {...(live ? { type: "number", scale: "time", domain: ["dataMin", "dataMax"] } : { type: "category" })}
                tickFormatter={t => (range === "5D" ? day(t) : clock(t))}
              />
              <YAxis
                orientation="right" width={62} {...axis}
                domain={priceDomain(data, markers)} allowDataOverflow tickCount={6}
                tickFormatter={v => fmt(v)}
              />
              <Tooltip content={<ChartTooltip range={range} markers={markers} />} cursor={{ stroke: "var(--border-hi)", fill: "var(--border)" }} />
              {candlesticks ? (
                <Bar dataKey={p => [p.low, p.high]} shape={<Candle />} isAnimationActive={false} />
              ) : (
                <Area
                  type="linear" dataKey="close" stroke={color} strokeWidth={1.5}
                  fill="url(#live-chart-fill)" dot={false} isAnimationActive={false}
                />
              )}
              <ReferenceLine y={last} stroke={color} strokeDasharray="2 4" />
              {markers.map(m => (
                <ReferenceDot
                  key={m.id} x={m.t} y={m.price} r={4}
                  fill={sideColor(m.side)} stroke="var(--text)" strokeWidth={1.5}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </>
  );
}
