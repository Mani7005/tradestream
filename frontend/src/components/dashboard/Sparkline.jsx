export default function Sparkline({ data = [] }) {
  if (data.length < 2) return <svg className="sparkline" viewBox="0 0 80 28" />;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 80},${24 - ((v - min) / range) * 20}`)
    .join(" ");
  const up = data[data.length - 1] >= data[0];

  return (
    <svg className="sparkline" viewBox="0 0 80 28" preserveAspectRatio="none">
      <polyline
        points={pts}
        fill="none"
        stroke={up ? "var(--green)" : "var(--red)"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
    </svg>
  );
}
