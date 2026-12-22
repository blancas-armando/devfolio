/** Evenly spaced points that fit a chart, always with the first and the newest one */
export function samplePoints<T>(points: T[], count: number): T[] {
  if (points.length <= count) return points;

  const step = (points.length - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => points[Math.round(i * step)]);
}
