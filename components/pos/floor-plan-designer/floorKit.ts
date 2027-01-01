import { TABLE_SHAPE_SIZES, makeTablePlacement, type DesignerElement, type DrawRequest, type FloorPlanLayout, type PlacedTable, type Point, type TableVisualShape } from "./types";
import type { PosTableConfigurationRecord } from "@/app/actions/posTableConfiguration";

export const PX_PER_M = 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function bounds(points: Point[]) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  return { left, top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
}
export const isClockwise = (b: Point[]) => b.reduce((s, p, i) => { const q = b[(i + 1) % b.length]; return s + p.x * q.y - q.x * p.y; }, 0) > 0;

export const autoTableScale = (b: Point[], count: number) => {
  const { w, h } = bounds(b);
  return clamp(Math.sqrt((w * h) / Math.max(1, count)) / 260, 0.6, 1.25);
};
const sized = (shape: TableVisualShape, k: number) => ({ width: TABLE_SHAPE_SIZES[shape].width * k, height: TABLE_SHAPE_SIZES[shape].height * k });

export function resizeFloor(layout: FloorPlanLayout, lengthM: number, widthM: number, count: number): FloorPlanLayout {
  const o = bounds(layout.boundary);
  const fx = (lengthM * PX_PER_M) / o.w, fy = (widthM * PX_PER_M) / o.h;
  const move = (p: Point) => ({ x: o.left + (p.x - o.left) * fx, y: o.top + (p.y - o.top) * fy });
  const boundary = layout.boundary.map(move);
  const k = autoTableScale(boundary, count);
  return {
    ...layout,
    boundary,
    tables: layout.tables.map((t) => ({ ...t, ...move(t), ...(t.locked ? {} : sized(t.shape, k)) })),
    elements: layout.elements.map((e) => {
      if (e.kind === "door" || e.kind === "window") {
        // Openings keep their real size; only their centre moves with the wall.
        const a = (e.rotation * Math.PI) / 180;
        const dx = e.points ? e.points[2] - e.points[0] : Math.cos(a) * e.width;
        const dy = e.points ? e.points[3] - e.points[1] : Math.sin(a) * e.width;
        const c = move({ x: e.x + dx / 2, y: e.y + dy / 2 });
        return { ...e, x: c.x - dx / 2, y: c.y - dy / 2 };
      }
      return { ...e, ...move(e), width: e.width * fx, height: e.height * fy, points: e.points?.map((v, i) => v * (i % 2 ? fy : fx)) };
    }),
  };
}

/** Snaps a dragged door/window onto the nearest wall, swinging into the room. */
export function snapOpening(d: DrawRequest, boundary: Point[]) {
  const p = d.points ?? [0, 0, d.width, d.height];
  const drag = Math.hypot(p[2] - p[0], p[3] - p[1]);
  const length = drag < 30 ? 100 : drag;
  const c = { x: d.x + (p[0] + p[2]) / 2, y: d.y + (p[1] + p[3]) / 2 };
  let best = { dist: 80, x: d.x + p[0], y: d.y + p[1], width: length, rotation: (Math.atan2(p[3] - p[1], p[2] - p[0]) * 180) / Math.PI };
  const cw = isClockwise(boundary);
  boundary.forEach((point, i) => {
    const next = boundary[(i + 1) % boundary.length];
    const [a, b] = cw ? [point, next] : [next, point];
    const total = Math.hypot(b.x - a.x, b.y - a.y);
    if (!total) return;
    const ux = (b.x - a.x) / total, uy = (b.y - a.y) / total;
    const along = (c.x - a.x) * ux + (c.y - a.y) * uy;
    const dist = Math.hypot(c.x - a.x - ux * clamp(along, 0, total), c.y - a.y - uy * clamp(along, 0, total));
    if (dist >= best.dist) return;
    const width = Math.min(length, total);
    const start = clamp(along - width / 2, 0, total - width);
    best = { dist, x: a.x + ux * start, y: a.y + uy * start, width, rotation: (Math.atan2(uy, ux) * 180) / Math.PI };
  });
  return { x: best.x, y: best.y, width: best.width, height: 4, rotation: best.rotation, points: undefined };
}

/** Places tables on a free grid, shrinking them until all fit (or the minimum size is reached). */
export function arrangeTables(layout: FloorPlanLayout, records: PosTableConfigurationRecord[], total: number, inside: (p: Point, w: number, h: number) => boolean) {
  const o = bounds(layout.boundary);
  const doors = layout.elements.filter((e: DesignerElement) => e.kind === "door");
  let best: PlacedTable[] = [];
  for (let k = autoTableScale(layout.boundary, total); k >= 0.599; k -= 0.05) {
    const placed: PlacedTable[] = [];
    for (const record of records) {
      const t = makeTablePlacement(record, { x: 0, y: 0 });
      Object.assign(t, sized(t.shape, k));
      search: for (let y = o.top + 20; y < o.top + o.h; y += 30) {
        for (let x = o.left + 20; x < o.left + o.w; x += 30) {
          const clash = [...layout.tables, ...placed].some((u) => Math.abs(x - u.x) < (t.width + u.width) / 2 + 70 * k && Math.abs(y - u.y) < (t.height + u.height) / 2 + 70 * k);
          if (clash || doors.some((d) => Math.hypot(x - d.x, y - d.y) < d.width + t.width / 2 + 40) || !inside({ x, y }, t.width, t.height)) continue;
          placed.push({ ...t, x, y });
          break search;
        }
      }
    }
    if (placed.length > best.length) best = placed;
    if (best.length === records.length) break;
  }
  return best;
}
