"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  getPosTableConfigurationDataAction,
  type PosTableConfigurationData,
  type PosTableConfigurationRecord,
} from "@/app/actions/posTableConfiguration";

type Point = { x: number; y: number };
type CanvasPoint = { x: number; y: number };
type TableShape = "round" | "square" | "rect" | "long";
type ChairPreset = "perimeter" | "sides" | "compact";
type OutlineShape = "rectangle" | "square" | "l" | "u" | "wide" | "custom";
type ArchitecturalElementKind = "wall" | "partition" | "door" | "window";
type DoorSwing = "in" | "out";
type DoorHinge = "start" | "end";
type ToolMode = "select" | "edit-boundary" | "add-boundary" | "draw-boundary" | ArchitecturalElementKind;
type ZonePlacement = { id: string; name: string; x: number; y: number; w: number; h: number; color: string };
type WallSegment = { id: string; kind: ArchitecturalElementKind; start: Point; end: Point; doorSwing?: DoorSwing; doorHinge?: DoorHinge };
type TablePlacement = {
  tableNo: string;
  tableGroup: string;
  x: number;
  y: number;
  shape: TableShape;
  rotation: number;
  width: number;
  height: number;
  chairPreset: ChairPreset;
};
type FloorLayout = {
  groupKey: string;
  groupId: string;
  groupName: string;
  floorName: string;
  outline: OutlineShape;
  boundary: Point[];
  tables: TablePlacement[];
  walls: WallSegment[];
  zones: ZonePlacement[];
};
type FloorGroupOption = { key: string; groupId: string; name: string; tableCount: number };
type DragOperation =
  | { kind: "table"; pointerId: number; tableKey: string; start: CanvasPoint; origin: Point }
  | { kind: "table-resize"; pointerId: number; tableKey: string; start: CanvasPoint; width: number; height: number; rotation: number; shape: TableShape }
  | { kind: "table-rotate"; pointerId: number; tableKey: string; center: CanvasPoint; startAngle: number; rotation: number }
  | { kind: "zone"; pointerId: number; zoneId: string; start: CanvasPoint; x: number; y: number }
  | { kind: "zone-resize"; pointerId: number; zoneId: string; start: CanvasPoint; width: number; height: number }
  | { kind: "boundary"; pointerId: number; index: number }
  | { kind: "wall-point"; pointerId: number; wallId: string; endpoint: "start" | "end" };
type TableHit = { placement: TablePlacement; control: "resize" | "rotate" | null };
type ZoneHit = { zone: ZonePlacement; resize: boolean };

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 560;
const STORAGE_KEY = "mila-table-layout-designer-v1";
const TABLE_RECORD_TRANSFER_TYPE = "application/x-mila-table-record";
const LOCAL_GROUP: FloorGroupOption = { key: "local:floor", groupId: "", name: "Main dining room", tableCount: 0 };
const COLOR_SWATCHES = ["#C68C53", "#8C6239", "#7A9A79", "#7895A7", "#B9796C", "#C3A35B"];
const NUDGE_STEPS = [2, 4, 8, 16];
const ARCHITECTURAL_LABELS: Record<ArchitecturalElementKind, string> = { wall: "Wall", partition: "Partition", door: "Door", window: "Window" };
const TABLE_GEOMETRY: Record<TableShape, { width: number; height: number }> = {
  round: { width: 82, height: 82 },
  square: { width: 82, height: 82 },
  rect: { width: 112, height: 74 },
  long: { width: 142, height: 68 },
};
const OUTLINE_PRESETS: Record<Exclude<OutlineShape, "custom">, Point[]> = {
  rectangle: [{ x: 8, y: 10 }, { x: 92, y: 10 }, { x: 92, y: 90 }, { x: 8, y: 90 }],
  square: [{ x: 25, y: 8 }, { x: 75, y: 8 }, { x: 75, y: 92 }, { x: 25, y: 92 }],
  l: [{ x: 7, y: 10 }, { x: 92, y: 10 }, { x: 92, y: 40 }, { x: 70, y: 40 }, { x: 70, y: 90 }, { x: 7, y: 90 }],
  u: [{ x: 8, y: 9 }, { x: 92, y: 9 }, { x: 92, y: 91 }, { x: 70, y: 91 }, { x: 70, y: 38 }, { x: 30, y: 38 }, { x: 30, y: 91 }, { x: 8, y: 91 }],
  wide: [{ x: 5, y: 18 }, { x: 95, y: 18 }, { x: 95, y: 82 }, { x: 5, y: 82 }],
};
const OUTLINE_LABELS: Record<OutlineShape, string> = {
  rectangle: "Rectangle",
  square: "Square",
  l: "L-shaped",
  u: "U-shaped",
  wide: "Wide room",
  custom: "Custom polygon",
};

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const roundTo = (value: number, places = 2) => Number(value.toFixed(places));
const safeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const normalizedText = (value: string) => value.trim().toUpperCase();
const isArchitecturalElementKind = (value: unknown): value is ArchitecturalElementKind => value === "wall" || value === "partition" || value === "door" || value === "window";
const validShape = (value: unknown): value is TableShape => value === "round" || value === "square" || value === "rect" || value === "long";
const validChairPreset = (value: unknown): value is ChairPreset => value === "perimeter" || value === "sides" || value === "compact";

function tableRecordKey(record: Pick<PosTableConfigurationRecord, "tableNo" | "tableGroup"> | Pick<TablePlacement, "tableNo" | "tableGroup">) {
  return JSON.stringify([normalizedText(record.tableGroup), normalizedText(record.tableNo)]);
}

function groupKeyForRecord(record: Pick<PosTableConfigurationRecord, "groupId" | "tableGroup">) {
  if (record.groupId.trim()) return `group:${normalizedText(record.groupId)}`;
  if (record.tableGroup.trim()) return `raw:${normalizedText(record.tableGroup)}`;
  return "ungrouped";
}

function groupKeyForMaster(group: { groupId: string; groupName: string }) {
  if (group.groupId.trim()) return `group:${normalizedText(group.groupId)}`;
  if (group.groupName.trim()) return `raw:${normalizedText(group.groupName)}`;
  return "ungrouped";
}

function buildFloorOptions(data: PosTableConfigurationData): FloorGroupOption[] {
  const options = new Map<string, FloorGroupOption>();
  for (const group of data.groups) {
    const key = groupKeyForMaster(group);
    options.set(key, { key, groupId: group.groupId, name: group.groupName || group.groupId || "Ungrouped", tableCount: group.tableCount });
  }
  for (const table of data.tables) {
    const key = groupKeyForRecord(table);
    if (!options.has(key)) {
      options.set(key, {
        key,
        groupId: table.groupId,
        name: table.groupName || table.tableGroup || "Ungrouped",
        tableCount: data.tables.filter((row) => groupKeyForRecord(row) === key).length,
      });
    }
  }
  return [...options.values()].sort((a, b) => {
    if (a.key === "ungrouped") return 1;
    if (b.key === "ungrouped") return -1;
    return a.name.localeCompare(b.name);
  });
}

function shapeForCapacity(capacity: number | null): TableShape {
  if (capacity !== null && capacity >= 8) return "long";
  if (capacity !== null && capacity >= 5) return "rect";
  if (capacity === 4) return "square";
  return "round";
}

function defaultLayout(group: FloorGroupOption): FloorLayout {
  return {
    groupKey: group.key,
    groupId: group.groupId,
    groupName: group.name,
    floorName: group.name,
    outline: "l",
    boundary: OUTLINE_PRESETS.l.map((point) => ({ ...point })),
    tables: [],
    walls: [],
    zones: [],
  };
}

function normalizeBoundary(value: unknown, fallback: Point[]) {
  if (!Array.isArray(value)) return fallback.map((point) => ({ ...point }));
  const points = value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const source = item as Record<string, unknown>;
    if (typeof source.x !== "number" || typeof source.y !== "number" || !Number.isFinite(source.x) || !Number.isFinite(source.y)) return [];
    return [{ x: clamp(source.x), y: clamp(source.y) }];
  });
  return points.length >= 3 ? points : fallback.map((point) => ({ ...point }));
}

function normalizeLayout(value: unknown, group: FloorGroupOption): FloorLayout {
  const base = defaultLayout(group);
  if (!value || typeof value !== "object") return base;
  const source = value as Record<string, unknown>;
  const outline: OutlineShape = source.outline === "rectangle" || source.outline === "square" || source.outline === "l" || source.outline === "u" || source.outline === "wide" || source.outline === "custom"
    ? source.outline
    : base.outline;
  const rawTables = Array.isArray(source.tables) ? source.tables : [];
  const tables = rawTables.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Record<string, unknown>;
    const tableNo = typeof row.tableNo === "string" ? row.tableNo.trim().slice(0, 60) : "";
    if (!tableNo) return [];
    const tableGroup = typeof row.tableGroup === "string" ? row.tableGroup.trim().slice(0, 80) : "";
    const shape = validShape(row.shape) ? row.shape : "round";
    const geometry = TABLE_GEOMETRY[shape];
    const width = typeof row.width === "number" && Number.isFinite(row.width) ? Math.max(48, Math.min(240, row.width)) : geometry.width;
    const height = typeof row.height === "number" && Number.isFinite(row.height) ? Math.max(44, Math.min(200, row.height)) : geometry.height;
    const rawRotation = typeof row.rotation === "number" && Number.isFinite(row.rotation) ? row.rotation : 0;
    const rotation = ((rawRotation % 360) + 360) % 360;
    const chairPreset = validChairPreset(row.chairPreset) ? row.chairPreset : "perimeter";
    return [{
      tableNo,
      tableGroup,
      x: typeof row.x === "number" && Number.isFinite(row.x) ? clamp(row.x) : 50,
      y: typeof row.y === "number" && Number.isFinite(row.y) ? clamp(row.y) : 50,
      shape,
      rotation,
      width,
      height,
      chairPreset,
    } satisfies TablePlacement];
  });
  const rawWalls = Array.isArray(source.walls) ? source.walls : [];
  const walls = rawWalls.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Record<string, unknown>;
    const start = row.start as Record<string, unknown> | undefined;
    const end = row.end as Record<string, unknown> | undefined;
    if (!start || !end || typeof start.x !== "number" || typeof start.y !== "number" || typeof end.x !== "number" || typeof end.y !== "number"
      || !Number.isFinite(start.x) || !Number.isFinite(start.y) || !Number.isFinite(end.x) || !Number.isFinite(end.y)) return [];
    const kind = isArchitecturalElementKind(row.kind) ? row.kind : "wall";
    return [{
      id: typeof row.id === "string" ? row.id : safeId(),
      kind,
      start: { x: clamp(start.x), y: clamp(start.y) },
      end: { x: clamp(end.x), y: clamp(end.y) },
      ...(kind === "door" ? {
        doorSwing: row.doorSwing === "out" ? "out" as const : "in" as const,
        doorHinge: row.doorHinge === "end" ? "end" as const : "start" as const,
      } : {}),
    } satisfies WallSegment];
  });
  const rawZones = Array.isArray(source.zones) ? source.zones : [];
  const zones = rawZones.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim().slice(0, 50) : "Zone";
    const color = typeof row.color === "string" && /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : COLOR_SWATCHES[0];
    return [{
      id: typeof row.id === "string" ? row.id : safeId(),
      name: name || "Zone",
      x: typeof row.x === "number" ? clamp(row.x) : 10,
      y: typeof row.y === "number" ? clamp(row.y) : 58,
      w: typeof row.w === "number" ? Math.max(8, Math.min(60, row.w)) : 24,
      h: typeof row.h === "number" ? Math.max(8, Math.min(45, row.h)) : 20,
      color,
    } satisfies ZonePlacement];
  });
  const floorName = typeof source.floorName === "string" && source.floorName.trim() ? source.floorName.trim().slice(0, 60) : group.name;
  return {
    groupKey: group.key,
    groupId: group.groupId,
    groupName: group.name,
    floorName,
    outline,
    boundary: normalizeBoundary(source.boundary, OUTLINE_PRESETS[outline === "custom" ? "l" : outline]),
    tables,
    walls,
    zones,
  };
}

function readSavedLayoutMap(data?: PosTableConfigurationData): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { layouts?: unknown };
      if (parsed.layouts && typeof parsed.layouts === "object" && !Array.isArray(parsed.layouts)) {
        return parsed.layouts as Record<string, unknown>;
      }
    }

    // Migrate layouts saved by the earlier Table Configuration editor.
    const legacyRaw = window.localStorage.getItem("table-configuration-layout");
    const legacy = legacyRaw ? JSON.parse(legacyRaw) as unknown : null;
    if (!Array.isArray(legacy) || legacy.length === 0) return {};
    const groups = data ? buildFloorOptions(data) : [LOCAL_GROUP];
    const legacyRows = legacy.flatMap((rawArea) => {
      if (!rawArea || typeof rawArea !== "object") return [];
      const area = rawArea as Record<string, unknown>;
      const rawTables = Array.isArray(area.tables) ? area.tables : Array.isArray(area.items) ? area.items : [];
      return rawTables.flatMap((rawTable) => {
        if (!rawTable || typeof rawTable !== "object") return [];
        const table = rawTable as Record<string, unknown>;
        const tableNo = String(table.tableNo ?? table.name ?? "").trim();
        if (!tableNo) return [];
        const tableGroup = String(table.tableGroup ?? "").trim();
        const record = data?.tables.find((row) => normalizedText(row.tableNo) === normalizedText(tableNo)
          && (!tableGroup || normalizedText(row.tableGroup) === normalizedText(tableGroup)));
        return [{ area, table, record }];
      });
    });
    const migrated: Record<string, unknown> = {};
    groups.forEach((group, groupIndex) => {
      const matchingRows = legacyRows.filter((row) => row.record
        ? groupKeyForRecord(row.record) === group.key
        : groupIndex === 0);
      const sourceArea = matchingRows[0]?.area
        ?? (legacy[groupIndex] && typeof legacy[groupIndex] === "object" ? legacy[groupIndex] as Record<string, unknown> : legacy[0] as Record<string, unknown>);
      const tables = matchingRows.map(({ table, record }) => ({
        tableNo: String(table.tableNo ?? table.name ?? "").trim(),
        tableGroup: String(record?.tableGroup ?? table.tableGroup ?? "").trim(),
        x: typeof table.x === "number" ? table.x : 50,
        y: typeof table.y === "number" ? table.y : 50,
        shape: validShape(table.shape) ? table.shape : "round",
        rotation: typeof table.rotation === "number" ? table.rotation : 0,
        width: typeof table.width === "number" ? table.width : typeof table.w === "number" ? table.w : undefined,
        height: typeof table.height === "number" ? table.height : typeof table.h === "number" ? table.h : undefined,
        chairPreset: validChairPreset(table.chairPreset) ? table.chairPreset : "perimeter",
      }));
      migrated[group.key] = {
        floorName: typeof sourceArea.name === "string" && sourceArea.name.trim() ? sourceArea.name : group.name,
        outline: sourceArea.outline === "room" ? "rectangle" : sourceArea.outline,
        boundary: sourceArea.boundary,
        tables,
        walls: sourceArea.walls,
        zones: sourceArea.zones,
      };
    });
    return migrated;
  } catch {
    return {};
  }
}

function pointInPolygon(point: Point, polygon: Point[]) {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current, current += 1) {
    const a = polygon[current];
    const b = polygon[previous];
    const crosses = (a.y > point.y) !== (b.y > point.y)
      && point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || Number.EPSILON) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointToCanvas(point: Point): CanvasPoint {
  return { x: point.x * CANVAS_WIDTH / 100, y: point.y * CANVAS_HEIGHT / 100 };
}

function canvasToPercent(point: CanvasPoint): Point {
  return { x: clamp(point.x / CANVAS_WIDTH * 100), y: clamp(point.y / CANVAS_HEIGHT * 100) };
}

function canvasPolygon(layout: FloorLayout) {
  return layout.boundary.map(pointToCanvas);
}

function footprintInside(point: Point, width: number, height: number, boundary: Point[]) {
  const halfX = (width / 2 + 8) / CANVAS_WIDTH * 100;
  const halfY = (height / 2 + 8) / CANVAS_HEIGHT * 100;
  const samples = [
    { x: point.x, y: point.y },
    { x: point.x - halfX, y: point.y - halfY },
    { x: point.x + halfX, y: point.y - halfY },
    { x: point.x - halfX, y: point.y + halfY },
    { x: point.x + halfX, y: point.y + halfY },
  ];
  return samples.every((sample) => pointInPolygon(sample, boundary));
}

function overlapScore(point: Point, width: number, height: number, occupied: TablePlacement[]) {
  return occupied.reduce((score, other) => {
    const overlapX = (width + other.width) / 2 + 20 - Math.abs(point.x - other.x) * CANVAS_WIDTH / 100;
    const overlapY = (height + other.height) / 2 + 20 - Math.abs(point.y - other.y) * CANVAS_HEIGHT / 100;
    return score + (overlapX > 0 && overlapY > 0 ? overlapX * overlapY : 0);
  }, 0);
}

function autoArrangeRecords(records: PosTableConfigurationRecord[], layout: FloorLayout) {
  const candidatePoints: Point[] = [];
  for (let y = 72; y <= CANVAS_HEIGHT - 52; y += 78) {
    for (let x = 74; x <= CANVAS_WIDTH - 62; x += 92) candidatePoints.push({ x: x / CANVAS_WIDTH * 100, y: y / CANVAS_HEIGHT * 100 });
  }
  const placements: TablePlacement[] = [];
  let crowdedCount = 0;
  for (const record of records) {
    const shape = shapeForCapacity(record.seatingCapacity);
    const size = TABLE_GEOMETRY[shape];
    const available = candidatePoints.find((candidate) => footprintInside(candidate, size.width, size.height, layout.boundary)
      && overlapScore(candidate, size.width, size.height, placements) === 0);
    const point = available ?? candidatePoints.reduce((best, candidate) => {
      const bestScore = overlapScore(best, size.width, size.height, placements) + (pointInPolygon(best, layout.boundary) ? 0 : 1e9);
      const candidateScore = overlapScore(candidate, size.width, size.height, placements) + (pointInPolygon(candidate, layout.boundary) ? 0 : 1e9);
      return candidateScore < bestScore ? candidate : best;
    }, candidatePoints[0] ?? { x: 50, y: 50 });
    if (!available) crowdedCount += 1;
    placements.push({
      tableNo: record.tableNo,
      tableGroup: record.tableGroup,
      x: roundTo(point.x),
      y: roundTo(point.y),
      shape,
      rotation: 0,
      width: size.width,
      height: size.height,
      chairPreset: "perimeter",
    });
  }
  return { placements, crowdedCount };
}

function distanceToSegment(point: CanvasPoint, start: CanvasPoint, end: CanvasPoint) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy || 1;
  const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (start.x + ratio * dx), point.y - (start.y + ratio * dy));
}

function hitToleranceForCanvas(canvas: HTMLCanvasElement, touch: boolean) {
  const rect = canvas.getBoundingClientRect();
  const cssPixels = touch ? 24 : 13;
  return cssPixels * Math.max(CANVAS_WIDTH / Math.max(rect.width, 1), CANVAS_HEIGHT / Math.max(rect.height, 1));
}

function hitBoundaryPoint(layout: FloorLayout, point: CanvasPoint, tolerance: number) {
  const points = canvasPolygon(layout);
  let bestIndex: number | null = null;
  let bestDistance = tolerance;
  points.forEach((vertex, index) => {
    const distance = Math.hypot(point.x - vertex.x, point.y - vertex.y);
    if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
  });
  return bestIndex;
}

function hitTable(layout: FloorLayout, point: CanvasPoint, selectedKey: string | null, tolerance: number): TableHit | null {
  for (let index = layout.tables.length - 1; index >= 0; index -= 1) {
    const placement = layout.tables[index];
    const center = pointToCanvas(placement);
    const radians = placement.rotation * Math.PI / 180;
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const localX = dx * Math.cos(radians) + dy * Math.sin(radians);
    const localY = -dx * Math.sin(radians) + dy * Math.cos(radians);
    const key = tableRecordKey(placement);
    const rotate = key === selectedKey && Math.hypot(localX, localY + placement.height / 2 + 34) <= tolerance;
    const resize = key === selectedKey && Math.hypot(localX - (placement.width / 2 + 8), localY - (placement.height / 2 + 8)) <= tolerance;
    if (rotate) return { placement, control: "rotate" };
    if (resize) return { placement, control: "resize" };
    if (Math.abs(localX) <= placement.width / 2 + 9 && Math.abs(localY) <= placement.height / 2 + 9) return { placement, control: null };
  }
  return null;
}

function hitZone(layout: FloorLayout, point: CanvasPoint, selectedId: string | null, tolerance: number): ZoneHit | null {
  for (let index = layout.zones.length - 1; index >= 0; index -= 1) {
    const zone = layout.zones[index];
    const x = zone.x / 100 * CANVAS_WIDTH;
    const y = zone.y / 100 * CANVAS_HEIGHT;
    const w = zone.w / 100 * CANVAS_WIDTH;
    const h = zone.h / 100 * CANVAS_HEIGHT;
    const resize = zone.id === selectedId && Math.hypot(point.x - (x + w), point.y - (y + h)) <= tolerance;
    if (resize || (point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h)) return { zone, resize };
  }
  return null;
}

function hitWallEndpoint(layout: FloorLayout, point: CanvasPoint, selectedId: string | null, tolerance: number) {
  if (!selectedId) return null;
  const wall = layout.walls.find((item) => item.id === selectedId);
  if (!wall) return null;
  const start = pointToCanvas(wall.start);
  const end = pointToCanvas(wall.end);
  if (Math.hypot(point.x - start.x, point.y - start.y) <= tolerance) return { wall, endpoint: "start" as const };
  if (Math.hypot(point.x - end.x, point.y - end.y) <= tolerance) return { wall, endpoint: "end" as const };
  return null;
}

function doorInteriorNormalSign(layout: FloorLayout, start: CanvasPoint, end: CanvasPoint): 1 | -1 {
  const polygon = canvasPolygon(layout);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const normal = { x: -dy / length, y: dx / length };
  const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const offset = Math.min(16, Math.max(6, length * 0.06));
  const positive = pointInPolygon({ x: midpoint.x + normal.x * offset, y: midpoint.y + normal.y * offset }, polygon);
  const negative = pointInPolygon({ x: midpoint.x - normal.x * offset, y: midpoint.y - normal.y * offset }, polygon);
  if (positive !== negative) return positive ? 1 : -1;
  if (polygon.length < 3) return 1;
  const centroid = polygon.reduce((sum, point) => ({ x: sum.x + point.x / polygon.length, y: sum.y + point.y / polygon.length }), { x: 0, y: 0 });
  const positiveDistance = Math.hypot(midpoint.x + normal.x * offset - centroid.x, midpoint.y + normal.y * offset - centroid.y);
  const negativeDistance = Math.hypot(midpoint.x - normal.x * offset - centroid.x, midpoint.y - normal.y * offset - centroid.y);
  return positiveDistance <= negativeDistance ? 1 : -1;
}

function doorArcGeometry(layout: FloorLayout, door: WallSegment) {
  const start = pointToCanvas(door.start);
  const end = pointToCanvas(door.end);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const interiorSign = doorInteriorNormalSign(layout, start, end);
  const swingSign = (door.doorSwing === "out" ? -1 : 1) * interiorSign;
  const normal = { x: -dy / length * swingSign, y: dx / length * swingSign };
  const hinge = door.doorHinge === "end" ? end : start;
  const closed = door.doorHinge === "end" ? { x: -dx / length, y: -dy / length } : { x: dx / length, y: dy / length };
  const startAngle = Math.atan2(closed.y, closed.x);
  const openAngle = Math.atan2(normal.y, normal.x);
  let sweep = openAngle - startAngle;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  return {
    hinge,
    radius: length,
    startAngle,
    sweep,
    leafEnd: { x: hinge.x + normal.x * length, y: hinge.y + normal.y * length },
  };
}

function hitDoorSymbol(layout: FloorLayout, door: WallSegment, point: CanvasPoint, tolerance: number) {
  const geometry = doorArcGeometry(layout, door);
  if (!geometry) return false;
  if (distanceToSegment(point, geometry.hinge, geometry.leafEnd) <= tolerance + 3) return true;
  const steps = 12;
  let previous = { x: geometry.hinge.x + Math.cos(geometry.startAngle) * geometry.radius, y: geometry.hinge.y + Math.sin(geometry.startAngle) * geometry.radius };
  for (let index = 1; index <= steps; index += 1) {
    const angle = geometry.startAngle + geometry.sweep * index / steps;
    const current = { x: geometry.hinge.x + Math.cos(angle) * geometry.radius, y: geometry.hinge.y + Math.sin(angle) * geometry.radius };
    if (distanceToSegment(point, previous, current) <= tolerance + 3) return true;
    previous = current;
  }
  return false;
}

function hitWall(layout: FloorLayout, point: CanvasPoint, tolerance: number) {
  for (let index = layout.walls.length - 1; index >= 0; index -= 1) {
    const wall = layout.walls[index];
    const onOpening = distanceToSegment(point, pointToCanvas(wall.start), pointToCanvas(wall.end)) <= tolerance;
    if (onOpening || wall.kind === "door" && hitDoorSymbol(layout, wall, point, tolerance)) return wall;
  }
  return null;
}

function hexToRgba(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawSeat(ctx: CanvasRenderingContext2D, index: number, count: number, width: number, height: number, preset: ChairPreset, shape: TableShape) {
  if (count <= 0) return;
  let x: number;
  let y: number;
  let angle: number;
  if (preset === "sides" && shape !== "round") {
    const edgePosition = index / count * 4;
    const side = Math.floor(edgePosition);
    const fraction = edgePosition - side;
    if (side === 0) { x = -width / 2 + fraction * width; y = -height / 2 - 11; angle = -Math.PI / 2; }
    else if (side === 1) { x = width / 2 + 11; y = -height / 2 + fraction * height; angle = 0; }
    else if (side === 2) { x = width / 2 - fraction * width; y = height / 2 + 11; angle = Math.PI / 2; }
    else { x = -width / 2 - 11; y = height / 2 - fraction * height; angle = Math.PI; }
  } else {
    const compact = preset === "compact" ? 0.82 : 1;
    angle = (-90 + 360 * index / count) * Math.PI / 180;
    x = Math.cos(angle) * (width / 2 + 11) * compact;
    y = Math.sin(angle) * (height / 2 + 11) * compact;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI / 2);
  ctx.beginPath();
  ctx.roundRect(-7, -4.5, 14, 9, 3);
  ctx.fillStyle = "#fffdfa";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#c8b49d";
  ctx.stroke();
  ctx.restore();
}

function drawArchitecturalElement(ctx: CanvasRenderingContext2D, layout: FloorLayout, element: WallSegment) {
  const start = pointToCanvas(element.start);
  const end = pointToCanvas(element.end);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const normal = { x: -dy / length, y: dx / length };
  ctx.save();

  if (element.kind === "wall" || element.kind === "partition") {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = element.kind === "wall" ? "#5a3920" : "#ad8763";
    ctx.lineWidth = element.kind === "wall" ? 7 : 4;
    ctx.lineCap = "round";
    ctx.setLineDash(element.kind === "partition" ? [8, 6] : []);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (element.kind === "door") {
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = "#fdfbf7";
    ctx.lineWidth = 15;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(start.x - normal.x * 8, start.y - normal.y * 8);
    ctx.lineTo(start.x + normal.x * 8, start.y + normal.y * 8);
    ctx.moveTo(end.x - normal.x * 8, end.y - normal.y * 8);
    ctx.lineTo(end.x + normal.x * 8, end.y + normal.y * 8);
    ctx.strokeStyle = "#8c6239";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const geometry = doorArcGeometry(layout, element);
    if (geometry) {
      ctx.beginPath();
      ctx.arc(geometry.hinge.x, geometry.hinge.y, geometry.radius, geometry.startAngle, geometry.startAngle + geometry.sweep, geometry.sweep < 0);
      ctx.strokeStyle = "#8c6239";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(geometry.hinge.x, geometry.hinge.y);
      ctx.lineTo(geometry.leafEnd.x, geometry.leafEnd.y);
      ctx.strokeStyle = "#4a2810";
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(geometry.hinge.x, geometry.hinge.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#4a2810";
      ctx.fill();
    }
  } else {
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = "#fdfbf7";
    ctx.lineWidth = 17;
    ctx.stroke();

    const drawRail = (offset: number, color: string, width: number) => {
      ctx.beginPath();
      ctx.moveTo(start.x + normal.x * offset, start.y + normal.y * offset);
      ctx.lineTo(end.x + normal.x * offset, end.y + normal.y * offset);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    drawRail(-6, "#8c6239", 2.2);
    drawRail(6, "#8c6239", 2.2);
    drawRail(-2, "#7895a7", 1.5);
    drawRail(2, "#7895a7", 1.5);
    ctx.beginPath();
    ctx.moveTo(start.x - normal.x * 8, start.y - normal.y * 8);
    ctx.lineTo(start.x + normal.x * 8, start.y + normal.y * 8);
    ctx.moveTo(end.x - normal.x * 8, end.y - normal.y * 8);
    ctx.lineTo(end.x + normal.x * 8, end.y + normal.y * 8);
    ctx.strokeStyle = "#8c6239";
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawFloorPlan(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  records: PosTableConfigurationRecord[],
  selectedTableKey: string | null,
  selectedZoneId: string | null,
  selectedWallId: string | null,
  selectedBoundaryIndex: number | null,
  toolMode: ToolMode,
  gridEnabled: boolean,
  boundaryDraft: Point[],
  wallDraftStart: Point | null,
  pointerPosition: CanvasPoint,
  touchHandleScale: number,
) {
  const visibleHandleScale = Math.max(1, touchHandleScale);
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.fillStyle = "#faf6f0";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const polygon = canvasPolygon(layout);
  if (polygon.length >= 3) {
    ctx.beginPath();
    polygon.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.fillStyle = "#fdfbf7";
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (gridEnabled) {
      ctx.fillStyle = "rgba(140, 98, 57, .2)";
      for (let y = 20; y < CANVAS_HEIGHT; y += 24) {
        for (let x = 20; x < CANVAS_WIDTH; x += 24) {
          ctx.beginPath();
          ctx.arc(x, y, 1.15, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
    ctx.beginPath();
    polygon.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.strokeStyle = "#a9825f";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  for (const zone of layout.zones) {
    const x = zone.x / 100 * CANVAS_WIDTH;
    const y = zone.y / 100 * CANVAS_HEIGHT;
    const w = zone.w / 100 * CANVAS_WIDTH;
    const h = zone.h / 100 * CANVAS_HEIGHT;
    const selected = zone.id === selectedZoneId;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fillStyle = hexToRgba(zone.color, 0.2);
    ctx.fill();
    ctx.lineWidth = selected ? 2.5 : 1.4;
    ctx.strokeStyle = selected ? "#4a2810" : hexToRgba(zone.color, 0.9);
    ctx.setLineDash(selected ? [7, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#4a2810";
    ctx.font = "700 12px Inter, system-ui, sans-serif";
    ctx.fillText(zone.name, x + 10, y + 19, Math.max(30, w - 16));
    if (selected) {
      ctx.beginPath();
      ctx.arc(x + w, y + h, 12 * visibleHandleScale, 0, Math.PI * 2);
      ctx.fillStyle = "#fdfbf7";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#4a2810";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 8 * visibleHandleScale, 0, Math.PI * 2);
      ctx.fillStyle = "#4a2810";
      ctx.fill();
    }
  }

  const architectureDrawOrder = [...layout.walls].sort((a, b) => {
    const aOpening = a.kind === "door" || a.kind === "window" ? 1 : 0;
    const bOpening = b.kind === "door" || b.kind === "window" ? 1 : 0;
    return aOpening - bOpening;
  });
  for (const element of architectureDrawOrder) {
    const start = pointToCanvas(element.start);
    const end = pointToCanvas(element.end);
    const selected = element.id === selectedWallId;
    drawArchitecturalElement(ctx, layout, element);
    if (selected) {
      for (const point of [start, end]) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 12 * visibleHandleScale, 0, Math.PI * 2);
        ctx.fillStyle = "#fdfbf7";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#4a2810";
        ctx.stroke();
      }
    }
  }

  const recordKeys = new Set(records.map(tableRecordKey));
  for (const placement of layout.tables) {
    const key = tableRecordKey(placement);
    if (!recordKeys.has(key)) continue;
    const record = records.find((item) => tableRecordKey(item) === key);
    if (!record) continue;
    const center = pointToCanvas(placement);
    const selected = key === selectedTableKey;
    const capacity = record.seatingCapacity === null ? 0 : Math.max(0, Math.round(record.seatingCapacity));
    const width = placement.width;
    const height = placement.height;
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(placement.rotation * Math.PI / 180);
    for (let index = 0; index < capacity; index += 1) drawSeat(ctx, index, capacity, width, height, placement.chairPreset, placement.shape);
    if (selected) {
      ctx.beginPath();
      ctx.roundRect(-width / 2 - 9, -height / 2 - 9, width + 18, height + 18, 12);
      ctx.strokeStyle = "rgba(140, 98, 57, .72)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [x, y] of [[-width / 2 - 9, -height / 2 - 9], [width / 2 + 9, -height / 2 - 9], [-width / 2 - 9, height / 2 + 9], [width / 2 + 9, height / 2 + 9]]) {
        ctx.beginPath();
        ctx.arc(x, y, 10 * visibleHandleScale, 0, Math.PI * 2);
        ctx.fillStyle = "#fdfbf7";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "#8c6239";
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(width / 2 + 8, height / 2 + 8, 13 * visibleHandleScale, 0, Math.PI * 2);
      ctx.fillStyle = "#8c6239";
      ctx.fill();
      ctx.strokeStyle = "#fdfbf7";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -height / 2 - 7);
      ctx.lineTo(0, -height / 2 - 26);
      ctx.strokeStyle = "#8c6239";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -height / 2 - 35, 13 * visibleHandleScale, 0, Math.PI * 2);
      ctx.fillStyle = "#8c6239";
      ctx.fill();
      ctx.fillStyle = "#fffdfa";
      ctx.font = "800 14px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("↻", 0, -height / 2 - 35);
    }
    ctx.beginPath();
    if (placement.shape === "round") ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(-width / 2, -height / 2, width, height, placement.shape === "long" ? 17 : 12);
    ctx.fillStyle = selected ? "#f0dfcb" : "#f3e9dd";
    ctx.fill();
    ctx.strokeStyle = selected ? "#8c6239" : "#9a7655";
    ctx.lineWidth = selected ? 2.5 : 1.7;
    ctx.stroke();
    ctx.fillStyle = "#4a2810";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 13px Inter, system-ui, sans-serif";
    ctx.fillText(record.tableNo, 0, capacity === 0 ? 1 : -4, Math.max(30, width - 14));
    ctx.fillStyle = "#795a3c";
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.fillText(record.seatingCapacity === null ? "Capacity —" : `${record.seatingCapacity} seats`, 0, capacity === 0 ? 17 : 13, Math.max(40, width - 12));
    ctx.restore();
  }

  if (toolMode === "edit-boundary" || toolMode === "add-boundary") {
    polygon.forEach((point, index) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, (index === selectedBoundaryIndex ? 15 : 12) * visibleHandleScale, 0, Math.PI * 2);
      ctx.fillStyle = index === selectedBoundaryIndex ? "#f0dfcb" : "#fdfbf7";
      ctx.fill();
      ctx.lineWidth = index === selectedBoundaryIndex ? 3 : 2;
      ctx.strokeStyle = "#8c6239";
      ctx.stroke();
    });
  }

  if (toolMode === "draw-boundary" && boundaryDraft.length > 0) {
    const points = boundaryDraft.map(pointToCanvas);
    ctx.beginPath();
    points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
    ctx.lineTo(pointerPosition.x, pointerPosition.y);
    ctx.strokeStyle = "#8c6239";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    points.forEach((point) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 8 * visibleHandleScale, 0, Math.PI * 2);
      ctx.fillStyle = "#fdfbf7";
      ctx.fill();
      ctx.strokeStyle = "#8c6239";
      ctx.stroke();
    });
  }
  if (isArchitecturalElementKind(toolMode) && wallDraftStart) {
    const draftElement: WallSegment = {
      id: "draft",
      kind: toolMode,
      start: wallDraftStart,
      end: canvasToPercent(pointerPosition),
      ...(toolMode === "door" ? { doorSwing: "in", doorHinge: "start" } : {}),
    };
    ctx.save();
    ctx.globalAlpha = 0.65;
    drawArchitecturalElement(ctx, layout, draftElement);
    ctx.restore();
  }

  ctx.fillStyle = "rgba(74, 40, 16, .72)";
  ctx.font = "800 10px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(layout.floorName.toUpperCase(), 26, 30);
}

export default function TableLayoutDesignerWorkspace() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragOperation | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [tableData, setTableData] = useState<PosTableConfigurationData | null>(null);
  const [tableInventoryLoading, setTableInventoryLoading] = useState(true);
  const [tableInventoryError, setTableInventoryError] = useState("");
  const [layouts, setLayouts] = useState<Record<string, FloorLayout>>({});
  const [selectedGroupKey, setSelectedGroupKey] = useState("");
  const [selectedTableKey, setSelectedTableKey] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null);
  const [selectedBoundaryIndex, setSelectedBoundaryIndex] = useState<number | null>(null);
  const [pendingTableKey, setPendingTableKey] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<ToolMode>("select");
  const [boundaryDraft, setBoundaryDraft] = useState<Point[]>([]);
  const [wallDraftStart, setWallDraftStart] = useState<Point | null>(null);
  const [pointerPosition, setPointerPosition] = useState<CanvasPoint>({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 });
  const [gridEnabled, setGridEnabled] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saveMessage, setSaveMessage] = useState("Not saved");
  const [toast, setToast] = useState("");
  const [isTouchTerminal, setIsTouchTerminal] = useState(false);
  const [showFloorEditor, setShowFloorEditor] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [nudgeStepIndex, setNudgeStepIndex] = useState(1);
  const [rotationStep, setRotationStep] = useState(15);

  const floorOptions = useMemo(() => {
    if (!tableData) return [LOCAL_GROUP];
    const groups = buildFloorOptions(tableData);
    return groups.length ? groups : [LOCAL_GROUP];
  }, [tableData]);
  const selectedGroup = floorOptions.find((group) => group.key === selectedGroupKey) ?? floorOptions[0] ?? LOCAL_GROUP;
  const activeGroupKey = selectedGroup.key;
  const activeLayout = useMemo(() => layouts[activeGroupKey] ?? defaultLayout(selectedGroup), [layouts, activeGroupKey, selectedGroup]);
  const floorRecords = useMemo(() => tableData?.tables.filter((record) => groupKeyForRecord(record) === activeGroupKey) ?? [], [tableData, activeGroupKey]);
  const recordByKey = useMemo(() => new Map(floorRecords.map((record) => [tableRecordKey(record), record])), [floorRecords]);
  const selectedPlacement = selectedTableKey ? activeLayout.tables.find((table) => tableRecordKey(table) === selectedTableKey) ?? null : null;
  const selectedRecord = selectedPlacement ? recordByKey.get(tableRecordKey(selectedPlacement)) ?? null : null;
  const selectedZone = selectedZoneId ? activeLayout.zones.find((zone) => zone.id === selectedZoneId) ?? null : null;
  const selectedWall = selectedWallId ? activeLayout.walls.find((wall) => wall.id === selectedWallId) ?? null : null;
  const placedKeys = useMemo(() => new Set(activeLayout.tables.map(tableRecordKey)), [activeLayout.tables]);
  const unassignedRecords = useMemo(() => floorRecords.filter((record) => !placedKeys.has(tableRecordKey(record))), [floorRecords, placedKeys]);
  const placedCount = floorRecords.filter((record) => placedKeys.has(tableRecordKey(record))).length;
  const nudgeStep = NUDGE_STEPS[nudgeStepIndex] ?? NUDGE_STEPS[1];

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 2600);
  }, []);

  const updateActiveLayout = (updater: (layout: FloorLayout) => FloorLayout) => {
    const key = activeGroupKey || LOCAL_GROUP.key;
    setLayouts((current) => ({ ...current, [key]: updater(current[key] ?? defaultLayout(selectedGroup)) }));
    setDirty(true);
    setSaveMessage("Unsaved changes");
  };

  const loadInventory = useCallback(async () => {
    setTableInventoryLoading(true);
    setTableInventoryError("");
    try {
      const result = await getPosTableConfigurationDataAction();
      if (!result.success || !result.data) {
        const saved = readSavedLayoutMap();
        setTableData(null);
        setTableInventoryError(result.error || "Unable to load live POS table records.");
        setLayouts({ [LOCAL_GROUP.key]: normalizeLayout(saved[LOCAL_GROUP.key], LOCAL_GROUP) });
        setSelectedGroupKey(LOCAL_GROUP.key);
        setSaveMessage(Object.keys(saved).length ? "Saved" : "Not saved");
        return;
      }
      const saved = readSavedLayoutMap(result.data);
      const options = buildFloorOptions(result.data);
      const groups = options.length ? options : [LOCAL_GROUP];
      const nextLayouts: Record<string, FloorLayout> = {};
      groups.forEach((group) => { nextLayouts[group.key] = normalizeLayout(saved[group.key], group); });
      setTableData(result.data);
      setLayouts(nextLayouts);
      setSelectedGroupKey(groups[0].key);
      setSaveMessage(Object.keys(saved).length ? "Saved" : "Not saved");
    } catch {
      const saved = readSavedLayoutMap();
      setTableData(null);
      setTableInventoryError("Unable to connect to the MSSQL table inventory.");
      setLayouts({ [LOCAL_GROUP.key]: normalizeLayout(saved[LOCAL_GROUP.key], LOCAL_GROUP) });
      setSelectedGroupKey(LOCAL_GROUP.key);
      setSaveMessage(Object.keys(saved).length ? "Saved" : "Not saved");
    } finally {
      setTableInventoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => { void loadInventory(); });
    return () => {
      window.cancelAnimationFrame(frame);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [loadInventory]);

  useEffect(() => {
    const touchQueries = [
      window.matchMedia("(pointer: coarse)"),
      window.matchMedia("(any-pointer: coarse)"),
      window.matchMedia("(hover: none)"),
    ];
    const update = () => setIsTouchTerminal(touchQueries.some((query) => query.matches));
    const frame = window.requestAnimationFrame(update);
    touchQueries.forEach((query) => query.addEventListener("change", update));
    return () => {
      window.cancelAnimationFrame(frame);
      touchQueries.forEach((query) => query.removeEventListener("change", update));
    };
  }, []);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(rect.width * ratio));
    const pixelHeight = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelWidth / CANVAS_WIDTH, 0, 0, pixelHeight / CANVAS_HEIGHT, 0, 0);
    const touchHandleScale = isTouchTerminal ? Math.max(1.25, CANVAS_WIDTH / rect.width) : 1;
    drawFloorPlan(context, activeLayout, floorRecords, selectedTableKey, selectedZoneId, selectedWallId, selectedBoundaryIndex, toolMode, gridEnabled, boundaryDraft, wallDraftStart, pointerPosition, touchHandleScale);
  }, [activeLayout, floorRecords, selectedTableKey, selectedZoneId, selectedWallId, selectedBoundaryIndex, toolMode, gridEnabled, boundaryDraft, wallDraftStart, pointerPosition, isTouchTerminal]);

  useEffect(() => {
    drawCanvas();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => drawCanvas());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [drawCanvas]);

  const clearSelection = () => {
    setSelectedTableKey(null);
    setSelectedZoneId(null);
    setSelectedWallId(null);
    setSelectedBoundaryIndex(null);
  };

  const resetTools = () => {
    setToolMode("select");
    setBoundaryDraft([]);
    setWallDraftStart(null);
    setSelectedBoundaryIndex(null);
    setPendingTableKey(null);
  };

  const chooseOutline = (outline: Exclude<OutlineShape, "custom">) => {
    updateActiveLayout((layout) => ({ ...layout, outline, boundary: OUTLINE_PRESETS[outline].map((point) => ({ ...point })) }));
    setToolMode("edit-boundary");
    setBoundaryDraft([]);
    setSelectedBoundaryIndex(0);
    setSelectedTableKey(null);
    setSelectedZoneId(null);
    setSelectedWallId(null);
  };

  const addBoundaryPoint = (point: Point) => {
    let nearest = { distance: Number.POSITIVE_INFINITY, index: 0, x: point.x, y: point.y };
    for (let index = 0; index < activeLayout.boundary.length; index += 1) {
      const a = activeLayout.boundary[index];
      const b = activeLayout.boundary[(index + 1) % activeLayout.boundary.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy || 1;
      const ratio = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
      const x = a.x + ratio * dx;
      const y = a.y + ratio * dy;
      const distance = Math.hypot((point.x - x) * CANVAS_WIDTH / 100, (point.y - y) * CANVAS_HEIGHT / 100);
      if (distance < nearest.distance) nearest = { distance, index, x, y };
    }
    if (nearest.distance > 44) { notify("Tap closer to a floor edge to add a point."); return; }
    const boundary = activeLayout.boundary.map((item) => ({ ...item }));
    boundary.splice(nearest.index + 1, 0, { x: nearest.x, y: nearest.y });
    updateActiveLayout((layout) => ({ ...layout, outline: "custom", boundary }));
    setSelectedBoundaryIndex(nearest.index + 1);
    setToolMode("edit-boundary");
    notify("Boundary point added. Drag it to reshape the floor.");
  };

  const removeBoundaryPoint = () => {
    if (selectedBoundaryIndex === null || activeLayout.boundary.length <= 3) return;
    const boundary = activeLayout.boundary.filter((_, index) => index !== selectedBoundaryIndex);
    updateActiveLayout((layout) => ({ ...layout, outline: "custom", boundary }));
    setSelectedBoundaryIndex(Math.min(selectedBoundaryIndex, boundary.length - 1));
  };

  const finishBoundary = () => {
    if (boundaryDraft.length < 3) { notify("Add at least three points to finish a floor outline."); return; }
    updateActiveLayout((layout) => ({ ...layout, outline: "custom", boundary: boundaryDraft.map((point) => ({ ...point })) }));
    setBoundaryDraft([]);
    setToolMode("edit-boundary");
    setSelectedBoundaryIndex(0);
    notify("Custom floor outline saved to this draft.");
  };

  const addZone = () => {
    const paletteIndex = activeLayout.zones.length % COLOR_SWATCHES.length;
    const zone: ZonePlacement = {
      id: safeId(),
      name: activeLayout.zones.length ? `Zone ${activeLayout.zones.length + 1}` : "Dining zone",
      x: 12 + (activeLayout.zones.length % 3) * 5,
      y: 59,
      w: 24,
      h: 19,
      color: COLOR_SWATCHES[paletteIndex],
    };
    updateActiveLayout((layout) => ({ ...layout, zones: [...layout.zones, zone] }));
    setSelectedZoneId(zone.id);
    setSelectedTableKey(null);
    setSelectedWallId(null);
    setToolMode("select");
    notify("Zone added. Drag it on the floor; use its corner handle to resize.");
  };

  const startWallTool = (kind: ArchitecturalElementKind) => {
    clearSelection();
    setBoundaryDraft([]);
    setWallDraftStart(null);
    setToolMode(kind);
  };

  const createPlacement = (record: PosTableConfigurationRecord, point: CanvasPoint): TablePlacement => {
    const position = canvasToPercent(snapEnabled ? { x: Math.round(point.x / 24) * 24, y: Math.round(point.y / 24) * 24 } : point);
    const shape = shapeForCapacity(record.seatingCapacity);
    const size = TABLE_GEOMETRY[shape];
    return {
      tableNo: record.tableNo,
      tableGroup: record.tableGroup,
      x: position.x,
      y: position.y,
      shape,
      rotation: 0,
      width: size.width,
      height: size.height,
      chairPreset: "perimeter",
    };
  };

  const placeRecord = (record: PosTableConfigurationRecord, point: CanvasPoint) => {
    const key = tableRecordKey(record);
    if (activeLayout.tables.some((table) => tableRecordKey(table) === key)) {
      notify(`${record.tableNo} is already on this floor.`);
      setPendingTableKey(null);
      return;
    }
    const placement = createPlacement(record, point);
    updateActiveLayout((layout) => ({ ...layout, tables: [...layout.tables, placement] }));
    setSelectedTableKey(key);
    setSelectedZoneId(null);
    setSelectedWallId(null);
    setPendingTableKey(null);
    setToolMode("select");
    notify(`${record.tableNo} placed.`);
  };

  const autoArrange = () => {
    if (!floorRecords.length) { notify("This TableGroup has no live POS tables to arrange."); return; }
    const result = autoArrangeRecords(floorRecords, activeLayout);
    updateActiveLayout((layout) => ({ ...layout, tables: result.placements }));
    clearSelection();
    setPendingTableKey(null);
    setToolMode("select");
    notify(result.crowdedCount ? `Auto-arranged ${result.placements.length} tables; ${result.crowdedCount} may need manual spacing.` : `Auto-arranged ${result.placements.length} tables from ${selectedGroup.name}.`);
  };

  const clearCurrentFloor = () => {
    if (!window.confirm(`Clear all floor contents from ${activeLayout.floorName}?`)) return;
    updateActiveLayout((layout) => ({ ...layout, tables: [], zones: [], walls: [] }));
    clearSelection();
    resetTools();
    notify("Floor contents cleared. The boundary and TableGroup assignment remain.");
  };

  const saveLayout = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 2, layouts }));
      setDirty(false);
      setSaveMessage(`Saved · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      notify("Floor layout saved.");
    } catch {
      setSaveMessage("Save failed");
      notify("Could not save the floor layout.");
    }
  };

  const exportJson = () => {
    const allLayouts = Object.values(layouts);
    const payload = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      coordinateSystem: {
        unit: "percent",
        origin: "top-left",
        canvasWidth: CANVAS_WIDTH,
        canvasHeight: CANVAS_HEIGHT,
        bTopAndBLeft: "Top-left of each table footprint, normalized to 0-100 percent of the reference canvas.",
      },
      Tbl_FloorLayouts: allLayouts.map((layout) => ({
        TableGroup: layout.groupId || layout.groupName,
        FloorName: layout.floorName,
        Outline: layout.outline,
        PolygonPoints: layout.boundary.map((point) => ({ x: roundTo(point.x), y: roundTo(point.y) })),
        Walls: layout.walls.map((element) => ({
          Kind: element.kind,
          X1: roundTo(element.start.x),
          Y1: roundTo(element.start.y),
          X2: roundTo(element.end.x),
          Y2: roundTo(element.end.y),
          ...(element.kind === "door" ? {
            DoorSwing: element.doorSwing === "out" ? "outward" : "inward",
            DoorHinge: element.doorHinge ?? "start",
          } : {}),
        })),
        Zones: layout.zones.map((zone) => ({ Name: zone.name, X: roundTo(zone.x), Y: roundTo(zone.y), Width: roundTo(zone.w), Height: roundTo(zone.h), Color: zone.color })),
      })),
      Tbl_Tables: allLayouts.flatMap((layout) => layout.tables.map((table) => {
        const record = tableData?.tables.find((row) => tableRecordKey(row) === tableRecordKey(table));
        const widthPercent = table.width / CANVAS_WIDTH * 100;
        const heightPercent = table.height / CANVAS_HEIGHT * 100;
        return {
          TableNo: table.tableNo,
          TableGroup: record?.tableGroup || table.tableGroup || layout.groupId,
          SeatingCapacity: record?.seatingCapacity ?? null,
          BTop: roundTo(table.y - heightPercent / 2),
          BLEFT: roundTo(table.x - widthPercent / 2),
          TableShape: table.shape,
          Rotation: roundTo(table.rotation),
          WidthPercent: roundTo(widthPercent),
          HeightPercent: roundTo(heightPercent),
          ChairPreset: table.chairPreset,
        };
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `floor-layout-${(selectedGroup.groupId || selectedGroup.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "export"}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    notify("JSON exported with Tbl_FloorLayouts and Tbl_Tables field mappings.");
  };

  const selectedGroupChanged = (key: string) => {
    setSelectedGroupKey(key);
    clearSelection();
    resetTools();
  };

  const canvasPointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement> | ReactDragEvent<HTMLCanvasElement>): CanvasPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH, (event.clientX - rect.left) / rect.width * CANVAS_WIDTH)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT, (event.clientY - rect.top) / rect.height * CANVAS_HEIGHT)),
    };
  };

  const beginPointerOperation = (event: ReactPointerEvent<HTMLCanvasElement>, operation: DragOperation) => {
    dragRef.current = operation;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer capture may be unavailable in embedded browsers */ }
  };

  const handleCanvasPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    if (dragRef.current && dragRef.current.pointerId !== event.pointerId) return;
    const point = canvasPointFromEvent(event);
    const hitTolerance = hitToleranceForCanvas(event.currentTarget, isTouchTerminal || event.pointerType !== "mouse");
    setPointerPosition(point);

    if (toolMode === "draw-boundary") {
      const normalized = canvasToPercent(point);
      setBoundaryDraft((current) => [...current, normalized]);
      return;
    }
    if (toolMode === "add-boundary") {
      addBoundaryPoint(canvasToPercent(point));
      return;
    }
    if (isArchitecturalElementKind(toolMode)) {
      const normalized = canvasToPercent(point);
      if (!wallDraftStart) {
        setWallDraftStart(normalized);
        return;
      }
      const element: WallSegment = {
        id: safeId(),
        kind: toolMode,
        start: wallDraftStart,
        end: normalized,
        ...(toolMode === "door" ? { doorSwing: "in", doorHinge: "start" } : {}),
      };
      updateActiveLayout((layout) => ({ ...layout, walls: [...layout.walls, element] }));
      setWallDraftStart(null);
      setSelectedWallId(element.id);
      setSelectedTableKey(null);
      setSelectedZoneId(null);
      setToolMode("select");
      notify(`${ARCHITECTURAL_LABELS[element.kind]} added.`);
      return;
    }

    if (toolMode === "edit-boundary") {
      const index = hitBoundaryPoint(activeLayout, point, hitTolerance);
      if (index !== null) {
        setSelectedBoundaryIndex(index);
        setSelectedTableKey(null);
        setSelectedZoneId(null);
        setSelectedWallId(null);
        beginPointerOperation(event, { kind: "boundary", pointerId: event.pointerId, index });
        return;
      }
    }

    const endpointHit = hitWallEndpoint(activeLayout, point, selectedWallId, hitTolerance);
    if (endpointHit) {
      beginPointerOperation(event, { kind: "wall-point", pointerId: event.pointerId, wallId: endpointHit.wall.id, endpoint: endpointHit.endpoint });
      return;
    }

    const tableHit = hitTable(activeLayout, point, selectedTableKey, hitTolerance);
    if (tableHit) {
      const key = tableRecordKey(tableHit.placement);
      setSelectedTableKey(key);
      setSelectedZoneId(null);
      setSelectedWallId(null);
      if (tableHit.control === "rotate") {
        const center = pointToCanvas(tableHit.placement);
        beginPointerOperation(event, {
          kind: "table-rotate",
          pointerId: event.pointerId,
          tableKey: key,
          center,
          startAngle: Math.atan2(point.y - center.y, point.x - center.x),
          rotation: tableHit.placement.rotation,
        });
      } else if (tableHit.control === "resize") {
        beginPointerOperation(event, {
          kind: "table-resize",
          pointerId: event.pointerId,
          tableKey: key,
          start: point,
          width: tableHit.placement.width,
          height: tableHit.placement.height,
          rotation: tableHit.placement.rotation,
          shape: tableHit.placement.shape,
        });
      } else {
        beginPointerOperation(event, { kind: "table", pointerId: event.pointerId, tableKey: key, start: point, origin: { x: tableHit.placement.x, y: tableHit.placement.y } });
      }
      return;
    }

    const zoneHit = hitZone(activeLayout, point, selectedZoneId, hitTolerance);
    if (zoneHit) {
      setSelectedZoneId(zoneHit.zone.id);
      setSelectedTableKey(null);
      setSelectedWallId(null);
      if (zoneHit.resize) {
        beginPointerOperation(event, { kind: "zone-resize", pointerId: event.pointerId, zoneId: zoneHit.zone.id, start: point, width: zoneHit.zone.w, height: zoneHit.zone.h });
      } else {
        beginPointerOperation(event, { kind: "zone", pointerId: event.pointerId, zoneId: zoneHit.zone.id, start: point, x: zoneHit.zone.x, y: zoneHit.zone.y });
      }
      return;
    }

    const wallHit = hitWall(activeLayout, point, Math.max(11, hitTolerance * 0.58));
    if (wallHit) {
      setSelectedWallId(wallHit.id);
      setSelectedTableKey(null);
      setSelectedZoneId(null);
      setToolMode("select");
      return;
    }

    if (pendingTableKey) {
      const record = floorRecords.find((row) => tableRecordKey(row) === pendingTableKey);
      if (record) placeRecord(record, point);
      else { setPendingTableKey(null); notify("That table is no longer in the live table group."); }
      return;
    }

    clearSelection();
    setToolMode("select");
  };

  const handleCanvasPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const point = canvasPointFromEvent(event);
    const operation = dragRef.current;
    if (!operation || operation.pointerId !== event.pointerId) {
      if (wallDraftStart || toolMode === "draw-boundary") setPointerPosition(point);
      return;
    }
    const normalized = canvasToPercent(point);
    const snappedCanvas = snapEnabled ? { x: Math.round(point.x / 24) * 24, y: Math.round(point.y / 24) * 24 } : point;
    const snapped = canvasToPercent(snappedCanvas);
    if (operation.kind === "table") {
      const dx = (point.x - operation.start.x) / CANVAS_WIDTH * 100;
      const dy = (point.y - operation.start.y) / CANVAS_HEIGHT * 100;
      const next = snapEnabled
        ? canvasToPercent({ x: Math.round((operation.origin.x / 100 * CANVAS_WIDTH + point.x - operation.start.x) / 24) * 24, y: Math.round((operation.origin.y / 100 * CANVAS_HEIGHT + point.y - operation.start.y) / 24) * 24 })
        : { x: clamp(operation.origin.x + dx), y: clamp(operation.origin.y + dy) };
      updateActiveLayout((layout) => ({ ...layout, tables: layout.tables.map((table) => tableRecordKey(table) === operation.tableKey ? { ...table, x: next.x, y: next.y } : table) }));
    } else if (operation.kind === "table-resize") {
      const dx = point.x - operation.start.x;
      const dy = point.y - operation.start.y;
      const radians = operation.rotation * Math.PI / 180;
      const localX = dx * Math.cos(radians) + dy * Math.sin(radians);
      const localY = -dx * Math.sin(radians) + dy * Math.cos(radians);
      const width = Math.max(48, Math.min(240, operation.width + localX));
      const height = Math.max(44, Math.min(200, operation.height + localY));
      const isRound = operation.shape === "round" || operation.shape === "square";
      const uniform = Math.max(48, Math.min(200, operation.width + Math.max(localX, localY)));
      updateActiveLayout((layout) => ({ ...layout, tables: layout.tables.map((table) => tableRecordKey(table) === operation.tableKey ? { ...table, width: isRound ? uniform : width, height: isRound ? uniform : height } : table) }));
    } else if (operation.kind === "table-rotate") {
      let delta = (Math.atan2(point.y - operation.center.y, point.x - operation.center.x) - operation.startAngle) * 180 / Math.PI;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      const rotation = ((operation.rotation + delta) % 360 + 360) % 360;
      updateActiveLayout((layout) => ({ ...layout, tables: layout.tables.map((table) => tableRecordKey(table) === operation.tableKey ? { ...table, rotation: roundTo(rotation, 1) } : table) }));
    } else if (operation.kind === "zone") {
      const dx = (point.x - operation.start.x) / CANVAS_WIDTH * 100;
      const dy = (point.y - operation.start.y) / CANVAS_HEIGHT * 100;
      updateActiveLayout((layout) => ({ ...layout, zones: layout.zones.map((zone) => zone.id === operation.zoneId ? { ...zone, x: clamp(operation.x + dx, 0, 100 - zone.w), y: clamp(operation.y + dy, 0, 100 - zone.h) } : zone) }));
    } else if (operation.kind === "zone-resize") {
      const dw = (point.x - operation.start.x) / CANVAS_WIDTH * 100;
      const dh = (point.y - operation.start.y) / CANVAS_HEIGHT * 100;
      updateActiveLayout((layout) => ({ ...layout, zones: layout.zones.map((zone) => zone.id === operation.zoneId ? { ...zone, w: Math.max(8, Math.min(60, 100 - zone.x, operation.width + dw)), h: Math.max(8, Math.min(45, 100 - zone.y, operation.height + dh)) } : zone) }));
    } else if (operation.kind === "boundary") {
      updateActiveLayout((layout) => ({ ...layout, outline: "custom", boundary: layout.boundary.map((vertex, index) => index === operation.index ? snapped : vertex) }));
    } else if (operation.kind === "wall-point") {
      updateActiveLayout((layout) => ({ ...layout, walls: layout.walls.map((wall) => wall.id === operation.wallId ? { ...wall, [operation.endpoint]: normalized } : wall) }));
    }
  };

  const handleCanvasPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handleDrop = (event: ReactDragEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const key = event.dataTransfer.getData(TABLE_RECORD_TRANSFER_TYPE) || event.dataTransfer.getData("text/plain");
    const record = floorRecords.find((row) => tableRecordKey(row) === key);
    if (record) placeRecord(record, canvasPointFromEvent(event));
  };

  const changeTableShape = (shape: TableShape) => {
    if (!selectedTableKey) return;
    const geometry = TABLE_GEOMETRY[shape];
    updateActiveLayout((layout) => ({ ...layout, tables: layout.tables.map((table) => tableRecordKey(table) === selectedTableKey ? { ...table, shape, width: geometry.width, height: geometry.height } : table) }));
  };

  const changeTableProperty = (property: "width" | "height" | "rotation" | "chairPreset", value: number | ChairPreset) => {
    if (!selectedTableKey) return;
    updateActiveLayout((layout) => ({
      ...layout,
      tables: layout.tables.map((table) => {
        if (tableRecordKey(table) !== selectedTableKey) return table;
        if ((property === "width" || property === "height") && (table.shape === "round" || table.shape === "square")) {
          const uniform = Math.max(48, Math.min(200, Number(value)));
          return { ...table, width: uniform, height: uniform };
        }
        return { ...table, [property]: value };
      }),
    }));
  };

  const nudgeSelectedTable = (dx: -1 | 0 | 1, dy: -1 | 0 | 1) => {
    if (!selectedTableKey) return;
    updateActiveLayout((layout) => ({
      ...layout,
      tables: layout.tables.map((table) => tableRecordKey(table) === selectedTableKey ? {
        ...table,
        x: clamp(table.x + dx * nudgeStep / CANVAS_WIDTH * 100),
        y: clamp(table.y + dy * nudgeStep / CANVAS_HEIGHT * 100),
      } : table),
    }));
  };

  const nudgeSelectedArchitecturalElement = (dx: -1 | 0 | 1, dy: -1 | 0 | 1) => {
    if (!selectedWallId) return;
    const shiftX = dx * nudgeStep / CANVAS_WIDTH * 100;
    const shiftY = dy * nudgeStep / CANVAS_HEIGHT * 100;
    updateActiveLayout((layout) => ({
      ...layout,
      walls: layout.walls.map((element) => {
        if (element.id !== selectedWallId) return element;
        const minX = Math.min(element.start.x, element.end.x);
        const maxX = Math.max(element.start.x, element.end.x);
        const minY = Math.min(element.start.y, element.end.y);
        const maxY = Math.max(element.start.y, element.end.y);
        const boundedX = shiftX < 0 ? Math.max(shiftX, -minX) : Math.min(shiftX, 100 - maxX);
        const boundedY = shiftY < 0 ? Math.max(shiftY, -minY) : Math.min(shiftY, 100 - maxY);
        return {
          ...element,
          start: { x: element.start.x + boundedX, y: element.start.y + boundedY },
          end: { x: element.end.x + boundedX, y: element.end.y + boundedY },
        };
      }),
    }));
  };

  const flipSelectedDoorSwing = () => {
    if (!selectedWallId) return;
    updateActiveLayout((layout) => ({
      ...layout,
      walls: layout.walls.map((element) => element.id === selectedWallId && element.kind === "door"
        ? { ...element, doorSwing: element.doorSwing === "out" ? "in" : "out", doorHinge: element.doorHinge ?? "start" }
        : element),
    }));
  };

  const flipSelectedDoorHinge = () => {
    if (!selectedWallId) return;
    updateActiveLayout((layout) => ({
      ...layout,
      walls: layout.walls.map((element) => element.id === selectedWallId && element.kind === "door"
        ? { ...element, doorHinge: element.doorHinge === "end" ? "start" : "end", doorSwing: element.doorSwing ?? "in" }
        : element),
    }));
  };

  const removeSelectedTable = () => {
    if (!selectedTableKey || !selectedPlacement) return;
    const tableNo = selectedPlacement.tableNo;
    updateActiveLayout((layout) => ({ ...layout, tables: layout.tables.filter((table) => tableRecordKey(table) !== selectedTableKey) }));
    setSelectedTableKey(null);
    notify(`${tableNo} returned to the unassigned dock.`);
  };

  const updateSelectedZone = (property: "name" | "color" | "x" | "y" | "w" | "h", value: string | number) => {
    if (!selectedZoneId) return;
    updateActiveLayout((layout) => ({
      ...layout,
      zones: layout.zones.map((zone) => {
        if (zone.id !== selectedZoneId) return zone;
        if (property === "name") return { ...zone, name: String(value).slice(0, 50) };
        if (property === "color") return { ...zone, color: String(value) };
        if (property === "w") return { ...zone, w: Math.max(8, Math.min(60, 100 - zone.x, Number(value))) };
        if (property === "h") return { ...zone, h: Math.max(8, Math.min(45, 100 - zone.y, Number(value))) };
        if (property === "x") return { ...zone, x: clamp(Number(value), 0, 100 - zone.w) };
        return { ...zone, y: clamp(Number(value), 0, 100 - zone.h) };
      }),
    }));
  };

  const removeSelectedZone = () => {
    if (!selectedZoneId) return;
    updateActiveLayout((layout) => ({ ...layout, zones: layout.zones.filter((zone) => zone.id !== selectedZoneId) }));
    setSelectedZoneId(null);
  };

  const removeSelectedWall = () => {
    if (!selectedWallId) return;
    updateActiveLayout((layout) => ({ ...layout, walls: layout.walls.filter((wall) => wall.id !== selectedWallId) }));
    setSelectedWallId(null);
  };

  const updateSelectedWallKind = (kind: ArchitecturalElementKind) => {
    if (!selectedWallId) return;
    updateActiveLayout((layout) => ({ ...layout, walls: layout.walls.map((element) => {
      if (element.id !== selectedWallId) return element;
      const updated: WallSegment = { ...element, kind };
      if (kind === "door") {
        updated.doorSwing = element.doorSwing ?? "in";
        updated.doorHinge = element.doorHinge ?? "start";
      } else {
        delete updated.doorSwing;
        delete updated.doorHinge;
      }
      return updated;
    }) }));
  };

  const goBack = () => {
    if (dirty && !window.confirm("You have unsaved floor layout changes. Leave without saving?")) return;
    router.push("/pos");
  };

  const modeLabel = toolMode === "draw-boundary"
    ? `Custom outline · ${boundaryDraft.length} points · click Finish when ready`
    : toolMode === "add-boundary"
      ? "Tap close to the room edge to add a point"
      : toolMode === "edit-boundary"
        ? "Drag a boundary point to reshape the room"
        : isArchitecturalElementKind(toolMode)
          ? wallDraftStart ? `Second point · ${ARCHITECTURAL_LABELS[toolMode]}` : `${ARCHITECTURAL_LABELS[toolMode]} tool`
          : pendingTableKey
            ? "Tap the floor to place the selected table"
            : "Drag tables to reposition · tap an item to edit";

  return (
    <div className="fld-screen fixed inset-0 flex flex-col overflow-hidden">
      <header className="fld-topbar flex items-center">
        <button className="fld-back" type="button" onClick={goBack} aria-label="Back to Point of Sale"><span aria-hidden="true">←</span><span className="fld-back-label">Back to POS</span></button>
        <span className="fld-brand" aria-hidden="true">⌂</span>
        <div className="fld-title"><h1>Floor plan designer</h1><p>Touch-friendly top-view table layout</p></div>
        <div className="fld-spacer" />
        <span className={`fld-connection ${tableData ? "is-live" : tableInventoryLoading ? "is-loading" : "is-offline"}`}>
          <i aria-hidden="true" />{tableData ? `MSSQL connected · ${tableData.tables.length} tables` : tableInventoryLoading ? "Connecting to MSSQL" : "MSSQL unavailable"}
        </span>
        <span className={`fld-save-state ${dirty ? "is-dirty" : ""}`} role="status">{saveMessage}</span>
        <button className="fld-button" type="button" onClick={saveLayout} disabled={!dirty}>Save</button>
        
      </header>

      <div className="fld-toolbar">
        <label className="fld-floor-select"><span>Floor / TableGroup</span><select value={activeGroupKey} onChange={(event) => selectedGroupChanged(event.target.value)} disabled={tableInventoryLoading || floorOptions.length <= 1 && !tableData}>
          {floorOptions.map((group) => <option key={group.key} value={group.key}>{group.name}{group.tableCount ? ` · ${group.tableCount}` : ""}</option>)}
        </select></label>
        <span className="fld-toolbar-separator" />
        <button className="fld-button" type="button" onClick={autoArrange} disabled={!floorRecords.length}>✣ Auto-arrange</button>
        <button className="fld-button" type="button" aria-pressed={gridEnabled} onClick={() => setGridEnabled((current) => !current)}>▦ Grid {gridEnabled ? "On" : "Off"}</button>
        
        <div className="fld-toolbar-spacer" />
        <button className="fld-button fld-danger" type="button" onClick={clearCurrentFloor}>Clear floor</button>
      </div>

      <main className={`fld-workspace ${showFloorEditor ? "" : "is-tools-collapsed"} ${showInspector ? "" : "is-inspector-collapsed"}`}>
        <aside id="fld-floor-editor" className="fld-panel fld-tools-panel" aria-label="Floor boundary and drawing tools" aria-hidden={!showFloorEditor}>
          <div className="fld-panel-head"><div><p className="fld-eyebrow">Layout tools</p><h2>Floor editor</h2></div><span className="fld-count">{activeLayout.boundary.length} pts</span></div>
          <div className="fld-panel-scroll">
            <label className="fld-field"><span>Floor name</span><input value={activeLayout.floorName} maxLength={60} onChange={(event) => updateActiveLayout((layout) => ({ ...layout, floorName: event.target.value.slice(0, 60) }))} /></label>
            <section className="fld-tool-section">
              <div className="fld-section-title"><strong>Polygon boundary</strong><small>{OUTLINE_LABELS[activeLayout.outline]}</small></div>
              <div className="fld-template-grid" role="group" aria-label="Floor boundary templates">
                {([
                  ["rectangle", "▭", "Rectangle"], ["square", "□", "Square"], ["l", "⌞", "L shape"], ["u", "∪", "U shape"], ["wide", "▱", "Wide room"],
                ] as const).map(([outline, icon, label]) => <button key={outline} type="button" className={activeLayout.outline === outline ? "is-active" : ""} onClick={() => chooseOutline(outline)}><span aria-hidden="true">{icon}</span>{label}</button>)}
              </div>
              <div className="fld-tool-grid">
                <button type="button" className={toolMode === "edit-boundary" ? "is-active" : ""} aria-pressed={toolMode === "edit-boundary"} onClick={() => { setToolMode((current) => current === "edit-boundary" ? "select" : "edit-boundary"); setSelectedBoundaryIndex(null); setBoundaryDraft([]); setWallDraftStart(null); }}>⌖ Edit points</button>
                <button type="button" className={toolMode === "add-boundary" ? "is-active" : ""} aria-pressed={toolMode === "add-boundary"} onClick={() => { setToolMode("add-boundary"); setSelectedBoundaryIndex(null); clearSelection(); notify("Tap close to a polygon edge to insert a point."); }}>＋ Add point</button>
                <button type="button" className={toolMode === "draw-boundary" ? "is-active" : ""} aria-pressed={toolMode === "draw-boundary"} onClick={() => { setToolMode("draw-boundary"); setBoundaryDraft([]); setWallDraftStart(null); clearSelection(); notify("Tap three or more points around the room, then finish the polygon."); }}>✎ Draw custom</button>
                <button type="button" onClick={() => chooseOutline("rectangle")}>↺ Reset room</button>
              </div>
              {toolMode === "draw-boundary" && <div className="fld-inline-actions"><button className="fld-button fld-small-primary" type="button" disabled={boundaryDraft.length < 3} onClick={finishBoundary}>Finish outline</button><button className="fld-button fld-small" type="button" onClick={() => { setBoundaryDraft([]); setToolMode("select"); }}>Cancel</button></div>}
              <div className="fld-inline-actions"><button className="fld-button fld-small" type="button" disabled={selectedBoundaryIndex === null || activeLayout.boundary.length <= 3} onClick={removeBoundaryPoint}>Remove selected point</button><span className="fld-muted">Minimum 3 points</span></div>
            </section>
            <section className="fld-tool-section">
              <div className="fld-section-title"><strong>Architectural elements</strong><small>{activeLayout.walls.length} items</small></div>
              <div className="fld-wall-tools">
                <button type="button" className={toolMode === "wall" ? "is-active" : ""} aria-pressed={toolMode === "wall"} onClick={() => startWallTool("wall")}>━ Wall</button>
                <button type="button" className={toolMode === "partition" ? "is-active" : ""} aria-pressed={toolMode === "partition"} onClick={() => startWallTool("partition")}>┄ Partition</button>
                <button type="button" className={toolMode === "door" ? "is-active" : ""} aria-pressed={toolMode === "door"} onClick={() => startWallTool("door")}>＋ Door</button>
                <button type="button" className={toolMode === "window" ? "is-active" : ""} aria-pressed={toolMode === "window"} onClick={() => startWallTool("window")}>▤ Window</button>
              </div>
            </section>
            <section className="fld-tool-section">
              <div className="fld-section-title"><strong>Color-coded zones</strong><small>{activeLayout.zones.length} zones</small></div>
              <button className="fld-add-zone" type="button" onClick={addZone}><span aria-hidden="true">＋</span> Add floor zone</button>
            </section>
            {tableInventoryError && <div className="fld-warning" role="status">{tableInventoryError}</div>}
          </div>
        </aside>

        <section className="fld-canvas-panel" aria-label="Top view floor plan">
          <div className="fld-canvas-toolbar">
            <button className={`fld-panel-toggle ${showFloorEditor ? "is-active" : ""}`} type="button" aria-expanded={showFloorEditor} aria-controls="fld-floor-editor" onClick={() => setShowFloorEditor((current) => !current)}><span aria-hidden="true">☷</span><span>Editor</span></button>
            <div className="fld-canvas-title"><span className="fld-floor-dot" /><strong>{activeLayout.floorName || selectedGroup.name}</strong><small>{placedCount} / {floorRecords.length} placed</small></div>
            <span className="fld-toolbar-spacer" />
            <span className="fld-mode-pill">{modeLabel}</span>
            <button className={`fld-panel-toggle ${showInspector ? "is-active" : ""}`} type="button" aria-expanded={showInspector} aria-controls="fld-item-inspector" onClick={() => setShowInspector((current) => !current)}><span aria-hidden="true">⚙</span><span>Details</span></button>
          </div>
          <div className="fld-stage-wrap">
            <div className="fld-stage-frame">
              <canvas
                ref={canvasRef}
                className="fld-canvas"
                aria-label={`${activeLayout.floorName} 2D floor plan. Drag tables, zones, and boundary points to edit.`}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onWheel={(event) => { if (event.ctrlKey || event.metaKey) event.preventDefault(); }}
                onContextMenu={(event) => event.preventDefault()}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
              />
              {!placedCount && !tableInventoryLoading && <div className="fld-canvas-empty"><span className="fld-empty-icon">⌂</span><strong>{tableData ? floorRecords.length ? "Place a table on this floor" : "No tables in this group" : "Floor canvas ready"}</strong>{!tableData && <span>No live table records available.</span>}</div>}
            </div>
          </div>
          <div className="fld-canvas-foot"><span>{toolMode === "select" && pendingTableKey ? "Tap a spot on the floor to place the selected table." : modeLabel}</span><span>{OUTLINE_LABELS[activeLayout.outline]} · {activeLayout.tables.filter((table) => recordByKey.has(tableRecordKey(table))).length} tables · {gridEnabled ? "Grid on" : "Grid off"}</span></div>
        </section>

        <aside id="fld-item-inspector" className="fld-panel fld-inspector" aria-label="Selected item details" aria-hidden={!showInspector}>
          <div className="fld-panel-head"><div><p className="fld-eyebrow">{selectedPlacement ? "Selected table" : selectedZone ? "Selected zone" : selectedWall ? "Selected element" : "Floor details"}</p><h2>{selectedPlacement?.tableNo || selectedZone?.name || (selectedWall ? ARCHITECTURAL_LABELS[selectedWall.kind] : "Inspector")}</h2></div>{selectedPlacement && selectedRecord && <span className="fld-capacity-chip">{selectedRecord.seatingCapacity ?? "—"} seats</span>}</div>
          <div className="fld-panel-scroll">
            {selectedPlacement && selectedRecord ? (
              <section className="fld-inspect-section">
                <div className="fld-summary-card"><span className="fld-table-mini">◉</span><span><strong>{selectedRecord.tableNo}</strong><small>{selectedRecord.groupName || selectedRecord.tableGroup || "Unassigned group"}</small></span></div>
                <label className="fld-field"><span>Table number</span><input readOnly value={selectedRecord.tableNo} /></label>
                <label className="fld-field"><span>Table group</span><input readOnly value={selectedRecord.tableGroup || "—"} /></label>
                <label className="fld-field"><span>Seating capacity</span><input readOnly value={selectedRecord.seatingCapacity === null ? "Not recorded" : `${selectedRecord.seatingCapacity} seats`} /></label>
                <div className="fld-control-block"><div className="fld-section-title"><strong>Table shape</strong></div><div className="fld-shape-grid">
                  {([
                    ["round", "◯", "Round"], ["square", "□", "Square"], ["rect", "▭", "Rectangle"], ["long", "▬", "Long"],
                  ] as const).map(([shape, icon, label]) => <button key={shape} type="button" className={selectedPlacement.shape === shape ? "is-active" : ""} aria-pressed={selectedPlacement.shape === shape} onClick={() => changeTableShape(shape)}><span aria-hidden="true">{icon}</span>{label}</button>)}
                </div></div>
                <div className="fld-control-block"><div className="fld-section-title"><strong>Size</strong><small>{Math.round(selectedPlacement.width)} × {Math.round(selectedPlacement.height)} px</small></div>
                  <label className="fld-range"><span>Width</span><input type="range" min={48} max={240} step={2} value={selectedPlacement.width} onChange={(event) => changeTableProperty("width", Number(event.target.value))} /></label>
                  <label className="fld-range"><span>Height</span><input type="range" min={44} max={200} step={2} value={selectedPlacement.height} onChange={(event) => changeTableProperty("height", Number(event.target.value))} /></label>
                </div>
                <div className="fld-control-block"><div className="fld-section-title"><strong>Rotation</strong><small>{Math.round(selectedPlacement.rotation)}°</small></div>
                  <div className="fld-rotate-row"><button type="button" aria-label={`Rotate table left ${rotationStep} degrees`} onClick={() => changeTableProperty("rotation", (selectedPlacement.rotation + 360 - rotationStep) % 360)}>↶ {rotationStep}°</button><input aria-label="Table rotation angle" type="range" min={0} max={359} step={1} value={Math.round(selectedPlacement.rotation)} onChange={(event) => changeTableProperty("rotation", Number(event.target.value))} /><button type="button" aria-label={`Rotate table right ${rotationStep} degrees`} onClick={() => changeTableProperty("rotation", (selectedPlacement.rotation + rotationStep) % 360)}>↷ {rotationStep}°</button></div>
                  <button className="fld-step-toggle" type="button" onClick={() => setRotationStep((current) => current === 15 ? 5 : 15)}>Rotation nudge: {rotationStep}°</button>
                </div>
                <div className="fld-control-block"><div className="fld-section-title"><strong>Chair placement preset</strong><small>{selectedRecord.seatingCapacity ?? 0} chairs</small></div><div className="fld-chair-grid">
                  {([
                    ["perimeter", "◌", "Perimeter"], ["sides", "▤", "Sides"], ["compact", "⦿", "Compact"],
                  ] as const).map(([preset, icon, label]) => <button key={preset} type="button" className={selectedPlacement.chairPreset === preset ? "is-active" : ""} aria-pressed={selectedPlacement.chairPreset === preset} onClick={() => changeTableProperty("chairPreset", preset)}><span aria-hidden="true">{icon}</span>{label}</button>)}
                </div></div>
                <div className="fld-control-block fld-position-control"><div className="fld-section-title"><strong>Position fine-tune</strong></div>
                  <div className="fld-nudge-pad" role="group" aria-label="Nudge table position">
                    <span />
                    <button type="button" aria-label={`Nudge table up ${nudgeStep} pixels`} onClick={() => nudgeSelectedTable(0, -1)}>↑</button>
                    <span />
                    <button type="button" aria-label={`Nudge table left ${nudgeStep} pixels`} onClick={() => nudgeSelectedTable(-1, 0)}>←</button>
                    <div className="fld-nudge-step"><button type="button" aria-label="Smaller nudge step" disabled={nudgeStepIndex === 0} onClick={() => setNudgeStepIndex((current) => Math.max(0, current - 1))}>−</button><strong>{nudgeStep}px</strong><button type="button" aria-label="Larger nudge step" disabled={nudgeStepIndex === NUDGE_STEPS.length - 1} onClick={() => setNudgeStepIndex((current) => Math.min(NUDGE_STEPS.length - 1, current + 1))}>＋</button></div>
                    <button type="button" aria-label={`Nudge table right ${nudgeStep} pixels`} onClick={() => nudgeSelectedTable(1, 0)}>→</button>
                    <span />
                    <button type="button" aria-label={`Nudge table down ${nudgeStep} pixels`} onClick={() => nudgeSelectedTable(0, 1)}>↓</button>
                    <span />
                  </div>
                </div>
                <div className="fld-coordinates"><span>Position</span><strong>Left {roundTo(selectedPlacement.x - selectedPlacement.width / CANVAS_WIDTH * 50)}% · Top {roundTo(selectedPlacement.y - selectedPlacement.height / CANVAS_HEIGHT * 50)}%</strong></div>
                <button className="fld-remove" type="button" onClick={removeSelectedTable}>Return table to unassigned dock</button>
              </section>
            ) : selectedZone ? (
              <section className="fld-inspect-section">
                <label className="fld-field"><span>Zone label</span><input value={selectedZone.name} maxLength={50} onChange={(event) => updateSelectedZone("name", event.target.value)} /></label>
                <div className="fld-control-block"><div className="fld-section-title"><strong>Zone color</strong></div><div className="fld-colors" role="group" aria-label="Zone color">
                  {COLOR_SWATCHES.map((color) => <button key={color} type="button" className={selectedZone.color === color ? "is-active" : ""} style={{ "--swatch": color } as CSSProperties} aria-label={`Set zone color ${color}`} aria-pressed={selectedZone.color === color} onClick={() => updateSelectedZone("color", color)} />)}
                </div></div>
                <label className="fld-range"><span>Width · {Math.round(selectedZone.w)}%</span><input type="range" min={8} max={60} step={1} value={selectedZone.w} onChange={(event) => updateSelectedZone("w", Number(event.target.value))} /></label>
                <label className="fld-range"><span>Height · {Math.round(selectedZone.h)}%</span><input type="range" min={8} max={45} step={1} value={selectedZone.h} onChange={(event) => updateSelectedZone("h", Number(event.target.value))} /></label>
                <button className="fld-remove" type="button" onClick={removeSelectedZone}>Delete zone</button>
              </section>
            ) : selectedWall ? (
              <section className="fld-inspect-section">
                <div className="fld-control-block"><div className="fld-section-title"><strong>Element type</strong></div><div className="fld-wall-choice">
                  {([
                    ["wall", "━", "Wall"], ["partition", "┄", "Partition"], ["door", "◴", "Door"], ["window", "▤", "Window"],
                  ] as const).map(([kind, icon, label]) => <button key={kind} type="button" className={selectedWall.kind === kind ? "is-active" : ""} aria-pressed={selectedWall.kind === kind} onClick={() => updateSelectedWallKind(kind)}><span aria-hidden="true">{icon}</span>{label}</button>)}
                </div></div>
                {selectedWall.kind === "door" && <div className="fld-control-block"><div className="fld-section-title"><strong>Door swing</strong><small>{selectedWall.doorSwing === "out" ? "Outward" : "Inward"}</small></div><div className="fld-wall-choice">
                  <button type="button" className={selectedWall.doorSwing === "out" ? "is-active" : ""} aria-label="Flip door swing inward or outward" aria-pressed={selectedWall.doorSwing === "out"} onClick={flipSelectedDoorSwing}>↻ Flip Swing</button>
                  <button type="button" className={selectedWall.doorHinge === "end" ? "is-active" : ""} aria-label={`Switch hinge to ${selectedWall.doorHinge === "end" ? "start" : "end"} endpoint`} aria-pressed={selectedWall.doorHinge === "end"} onClick={flipSelectedDoorHinge}>Hinge: {selectedWall.doorHinge === "end" ? "End" : "Start"}</button>
                </div></div>}
                <div className="fld-control-block fld-position-control"><div className="fld-section-title"><strong>Position fine-tune</strong><small>{nudgeStep}px</small></div>
                  <div className="fld-nudge-pad" role="group" aria-label="Nudge architectural element position">
                    <span />
                    <button type="button" aria-label={`Move element up ${nudgeStep} pixels`} onClick={() => nudgeSelectedArchitecturalElement(0, -1)}>↑</button>
                    <span />
                    <button type="button" aria-label={`Move element left ${nudgeStep} pixels`} onClick={() => nudgeSelectedArchitecturalElement(-1, 0)}>←</button>
                    <div className="fld-nudge-step"><button type="button" aria-label="Smaller nudge step" disabled={nudgeStepIndex === 0} onClick={() => setNudgeStepIndex((current) => Math.max(0, current - 1))}>−</button><strong>{nudgeStep}px</strong><button type="button" aria-label="Larger nudge step" disabled={nudgeStepIndex === NUDGE_STEPS.length - 1} onClick={() => setNudgeStepIndex((current) => Math.min(NUDGE_STEPS.length - 1, current + 1))}>＋</button></div>
                    <button type="button" aria-label={`Move element right ${nudgeStep} pixels`} onClick={() => nudgeSelectedArchitecturalElement(1, 0)}>→</button>
                    <span />
                    <button type="button" aria-label={`Move element down ${nudgeStep} pixels`} onClick={() => nudgeSelectedArchitecturalElement(0, 1)}>↓</button>
                    <span />
                  </div>
                </div>
                <button className="fld-remove" type="button" onClick={removeSelectedWall}>Delete {ARCHITECTURAL_LABELS[selectedWall.kind]}</button>
              </section>
            ) : (
              <section className="fld-inspect-section">
                <div className="fld-overview-card"><span className="fld-overview-icon">⌂</span><div><strong>{selectedGroup.name}</strong><small>{floorRecords.length} live POS tables · {placedCount} placed</small></div></div>
                <div className="fld-stat-grid"><div><strong>{activeLayout.boundary.length}</strong><span>boundary points</span></div><div><strong>{activeLayout.zones.length}</strong><span>zones</span></div><div><strong>{activeLayout.walls.length}</strong><span>architectural elements</span></div><div><strong>{unassignedRecords.length}</strong><span>unassigned</span></div></div>
              </section>
            )}
          </div>
        </aside>
      </main>

      <section className="fld-dock" aria-label="Unassigned tables for selected floor">
        <div className="fld-dock-head"><div><p className="fld-eyebrow">Unassigned tables · {selectedGroup.name}</p><strong>Available tables</strong></div><span className="fld-dock-count">{unassignedRecords.length} available</span></div>
        <div className="fld-dock-scroll">
          {tableInventoryLoading ? <div className="fld-dock-empty">Loading live table records…</div>
            : !tableData ? <div className="fld-dock-empty">No live table records available.</div>
              : unassignedRecords.length === 0 ? <div className="fld-dock-empty">All tables in this TableGroup are placed on the floor.</div>
                : unassignedRecords.map((record) => {
                  const key = tableRecordKey(record);
                  const selected = pendingTableKey === key;
                  return <button key={key} className={`fld-dock-card ${selected ? "is-selected" : ""}`} type="button" draggable={!isTouchTerminal} onClick={() => { setPendingTableKey(selected ? null : key); clearSelection(); setToolMode("select"); }} onDragStart={(event) => {
                    event.dataTransfer.setData(TABLE_RECORD_TRANSFER_TYPE, key);
                    event.dataTransfer.setData("text/plain", key);
                    event.dataTransfer.effectAllowed = "copy";
                    setPendingTableKey(key);
                  }} title={`${record.tableNo} · ${record.seatingCapacity ?? "Capacity not recorded"} seats · ${record.groupName || record.tableGroup}`}>
                    <span className="fld-dock-mark">◉</span><span className="fld-dock-card-main"><strong>{record.tableNo}</strong><small>{record.seatingCapacity === null ? "Capacity not recorded" : `${record.seatingCapacity} seats`}</small></span><span className="fld-dock-place">{selected ? "Selected" : "Place"}</span>
                  </button>;
                })}
        </div>
      </section>

      <footer className="fld-footer"><span><strong>{activeLayout.floorName}</strong> · {OUTLINE_LABELS[activeLayout.outline]}</span><span>{placedCount} / {floorRecords.length} tables placed</span></footer>
      {toast && <div className="fld-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}
