import { useAuth } from "../../lib/authContext.jsx";

const INDICES = [
  { name: "S&P 500", value: "6,279.35", change: "+0.42%", up: true },
  { name: "NASDAQ",  value: "22,866.97", change: "+0.38%", up: true },
  { name: "DOW",     value: "44,828.53", change: "-0.10%", up: false },
];

export default function DashboardHeader() {
  const { user } = useAuth();
  const name = user?.name || user?.email?.split("@")[0] || "Trader";
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });

  return (
    <>
      <div className="dashboard-header-row">
        <div>
          <div className="dashboard-greeting">Welcome back, {name}</div>
          <div className="dashboard-date">{today}</div>
        </div>
      </div>

      <div className="indices-bar">
        {INDICES.map(idx => (
          <div className="index-item" key={idx.name}>
            <span className="index-name">{idx.name}</span>
            <span className="index-val">{idx.value}</span>
            <span className={`index-chg ${idx.up ? "up" : "down"}`}>{idx.change}</span>
          </div>
        ))}
      </div>
    </>
  );
}
