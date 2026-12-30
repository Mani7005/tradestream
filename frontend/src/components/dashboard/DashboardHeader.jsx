import { useAuth } from "../../lib/authContext.jsx";

export default function DashboardHeader() {
  const { user } = useAuth();
  const name = user?.name || user?.email?.split("@")[0] || "Trader";
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });

  return (
    <div className="dashboard-header-row">
      <div>
        <div className="dashboard-greeting">Welcome back, {name}</div>
        <div className="dashboard-date">{today}</div>
      </div>
    </div>
  );
}
