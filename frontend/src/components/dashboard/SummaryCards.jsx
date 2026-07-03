import "./dashboard.css";

const fmt = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function SummaryCards({ portfolio }) {
  const cards = [
    {
      
      title: "Cash Balance",
      value: portfolio.user.balance,
      subtitle: "Available Buying Power",
    },
    {
     
      title: "Holdings Value",
      value: portfolio.totalMarketValue,
      subtitle: "Current Market Value",
    },
    {
      
      title: "Net Worth",
      value: portfolio.netWorth,
      subtitle: "Assets + Cash",
    },
  ];

  return (
    <section className="summary-grid">
      {cards.map((card) => (
        <div key={card.title} className="summary-card">
          <div className="summary-icon">{card.icon}</div>

          <div className="summary-title">{card.title}</div>

          <div className="summary-value">
            ${fmt(card.value)}
          </div>

          <div className="summary-subtitle">
            {card.subtitle}
          </div>
        </div>
      ))}
    </section>
  );
}