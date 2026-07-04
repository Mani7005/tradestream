export default function Sparkline({ data = [] }) {
  if (data.length < 2) return <svg className="sparkline" viewBox="0 0 100 32" />;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 100},${30 - ((v - min) / range) * 26}`)
    .join(" ");
  const up = data[data.length - 1] >= data[0];

  return (
    <svg className="sparkline" viewBox="0 0 100 32" preserveAspectRatio="none">
      <polyline
        points={pts}
        fill="none"
        stroke={up ? "var(--green)" : "var(--red)"}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
