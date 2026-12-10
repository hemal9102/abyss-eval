export function Sparkline({ values, color = "#c8ff3d" }: { values: number[]; color?: string }) {
  if (!values.length) return <svg className="spark" viewBox="0 0 100 30" />;
  const max = Math.max(1, ...values);
  const step = 100 / Math.max(1, values.length - 1);
  const points = values.map((value, i) => `${i * step},${28 - (value / max) * 24}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
