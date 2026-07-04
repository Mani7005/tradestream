import { useAuth } from "../../lib/authContext.jsx";

export default function DashboardHeader() {
  const { user } = useAuth();
  const today = new Date();
  const displayName = user?.name || user?.email?.split("@")[0] || "Trader";

  return (
    <div className="dashboard-header">
      <div>
        <h1>Welcome back, {displayName}</h1>
        <p>
          {today.toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </p>
      </div>

      <div className="market-indices">
        <div className="index-box">
          <span>S&amp;P 500</span>
          <strong>6,279.35</strong>
          <small className="green">+0.42%</small>
        </div>

        <div className="index-box">
          <span>NASDAQ</span>
          <strong>22,866.97</strong>
          <small className="green">+0.38%</small>
        </div>

        <div className="index-box">
          <span>DOW</span>
          <strong>44,828.53</strong>
          <small className="red">&minus;0.10%</small>
        </div>
      </div>
    </div>
  );
}
