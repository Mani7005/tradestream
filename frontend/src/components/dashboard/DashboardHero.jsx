import "./dashboard.css";

export default function DashboardHero() {
  const marketOpen = false;

  return (
    <section className="dashboard-hero">
      <div>
        

        <h1 className="hero-title">
          Trading Dashboard
        </h1>

        
      </div>

      <div
        className={`market-status ${
          marketOpen ? "open" : "closed"
        }`}
      >
        <span className="status-dot" />

        <div>
          <strong>
            {marketOpen ? "US MARKET OPEN" : "US MARKET CLOSED"}
          </strong>

          <p>
            {marketOpen
              ? "Live prices updating..."
              : "Showing latest available prices"}
          </p>
        </div>
      </div>
    </section>
  );
}