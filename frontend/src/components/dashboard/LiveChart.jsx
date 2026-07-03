import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export default function LiveChart({ symbol, history = [] }) {
  return (
    <div className="card" style={{ height: 420 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: 20,
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>{symbol}</h2>
          <small>Live Market Price</small>
        </div>
      </div>

      <ResponsiveContainer width="100%" height="90%">
        <LineChart data={history}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.2} />

          <XAxis
            dataKey="time"
            hide
          />

          <Tooltip />

          <Line
            type="monotone"
            dataKey="price"
            stroke="#3B82F6"
            strokeWidth={3}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}