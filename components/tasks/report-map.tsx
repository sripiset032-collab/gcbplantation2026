import { openRing, type PolygonGeometry } from "@/lib/geo";
import { metresPerDegree } from "@/lib/growth";
import type { WorkCircle } from "@/lib/work-areas";

export interface ReportMapPlot {
  id: string;
  name: string;
  boundary: PolygonGeometry | null;
  circles: WorkCircle[];
}

/** Plot outlines (yellow) and the circles drawn as worked (blue), as a small SVG for print. */
export function ReportMap({ plots, width = 340, height = 170 }: { plots: ReportMapPlot[]; width?: number; height?: number }) {
  const pts: [number, number][] = [];
  for (const p of plots) {
    pts.push(...openRing(p.boundary));
    for (const c of p.circles) pts.push([c.lng, c.lat]);
  }
  if (!pts.length) return null;
  const lat0 = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const { mx, my } = metresPerDegree(lat0);
  const xs = (lng: number) => lng * mx;
  const ys = (lat: number) => -lat * my;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const grow = (x: number, y: number, r = 0) => {
    minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r); minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
  };
  for (const p of plots) {
    for (const [lng, lat] of openRing(p.boundary)) grow(xs(lng), ys(lat));
    for (const c of p.circles) grow(xs(c.lng), ys(c.lat), c.r);
  }
  const pad = 8;
  const scale = Math.min((width - pad * 2) / Math.max(1, maxX - minX), (height - pad * 2) / Math.max(1, maxY - minY));
  const X = (x: number) => pad + (x - minX) * scale;
  const Y = (y: number) => pad + (y - minY) * scale;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full rounded-md bg-[#3f5f2a]" role="img" aria-label="แผนที่พื้นที่ที่ทำจริง">
      {plots.map((p) => {
        const ring = openRing(p.boundary);
        const cx = ring.length ? ring.reduce((s, q) => s + X(xs(q[0])), 0) / ring.length : null;
        const cy = ring.length ? ring.reduce((s, q) => s + Y(ys(q[1])), 0) / ring.length : null;
        return (
          <g key={p.id}>
            {ring.length > 2 && (
              <polygon points={ring.map(([lng, lat]) => `${X(xs(lng)).toFixed(1)},${Y(ys(lat)).toFixed(1)}`).join(" ")} fill="#ffffff14" stroke="#fde047" strokeWidth={1.6} />
            )}
            {p.circles.map((c, i) =>
              c.pts ? (
                <polygon key={i} points={c.pts.map(([lng, lat]) => `${X(xs(lng)).toFixed(1)},${Y(ys(lat)).toFixed(1)}`).join(" ")} fill="#0ea5e966" stroke="#38bdf8" strokeWidth={1} />
              ) : (
                <circle key={i} cx={X(xs(c.lng))} cy={Y(ys(c.lat))} r={Math.max(1.5, c.r * scale)} fill="#0ea5e966" stroke="#38bdf8" strokeWidth={1} />
              ),
            )}
            {cx !== null && cy !== null && (
              <text x={cx} y={cy} fill="#fff" fontSize={11} fontWeight={700} textAnchor="middle" style={{ paintOrder: "stroke", stroke: "#0008", strokeWidth: 3 }}>
                {p.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
