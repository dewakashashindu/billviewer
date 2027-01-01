"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import {
  getPosTableConfigurationDataAction,
  type PosTableConfigurationRecord,
} from "@/app/actions/posTableConfiguration";
import {
  DEFAULT_TABLE_SHAPE,
  TABLE_SHAPE_SIZES,
  groupKeyForRecord,
  makeChairAngles,
  makeDefaultLayout,
  makeFloorOptions,
  makeTablePlacement,
  tableRecordKey,
  type DesignerElement,
  type DesignerTool,
  type DrawRequest,
  type DrawingKind,
  type FloorGroupOption,
  type FloorPlanLayout,
  type FloorPlanPayload,
  type PlacedTable,
  type Point,
  type Selection,
  type TableCanvasItem,
  type TableVisualShape,
  type Viewport,
} from "./floor-plan-designer/types";

const FloorPlanKonvaCanvas = dynamic(() => import("./floor-plan-designer/FloorPlanKonvaCanvas"), {
  ssr: false,
  loading: () => <div className="fpd-canvas-loading" role="status">Preparing touch canvas…</div>,
});

const STORAGE_KEY = "restaurant-floor-plan-designer-v1";
const LEGACY_STORAGE_KEY = "mila-table-layout-designer-v1";
const WORLD_WIDTH = 1000;
const WORLD_HEIGHT = 650;
const NUDGE_ANGLES = 15;
const FLOOR_PRESETS = [
  { value: "rectangle", label: "Rectangle", icon: "▭" },
  { value: "l-shape", label: "L-Shape", icon: "⌞" },
  { value: "u-shape", label: "U-Shape", icon: "∪" },
] as const;
const BOUNDARY_PRESETS: Record<(typeof FLOOR_PRESETS)[number]["value"], Point[]> = {
  rectangle: [{ x: 120, y: 86 }, { x: 880, y: 86 }, { x: 880, y: 564 }, { x: 120, y: 564 }],
  "l-shape": [{ x: 112, y: 78 }, { x: 888, y: 78 }, { x: 888, y: 270 }, { x: 645, y: 270 }, { x: 645, y: 568 }, { x: 112, y: 568 }],
  "u-shape": [{ x: 112, y: 78 }, { x: 888, y: 78 }, { x: 888, y: 568 }, { x: 692, y: 568 }, { x: 692, y: 296 }, { x: 308, y: 296 }, { x: 308, y: 568 }, { x: 112, y: 568 }],
};
const SHAPES: Array<{ value: TableVisualShape; label: string }> = [
  { value: "rectangle", label: "Rectangle" },
  { value: "rounded-square", label: "Rounded square" },
  { value: "circle", label: "Circle" },
  { value: "oval", label: "Oval" },
  { value: "capsule", label: "Capsule" },
];
const TOOLS: Array<{ value: DesignerTool; label: string; icon: string; help: string }> = [
  { value: "select", label: "Select / Pan", icon: "↖", help: "Select objects or drag empty canvas to pan" },
  { value: "boundary-edit", label: "Edit boundary", icon: "⌖", help: "Drag floor vertices or edges" },
  { value: "boundary-add", label: "Add point", icon: "＋", help: "Tap close to an edge to add a polygon point" },
  { value: "boundary-draw", label: "Custom polygon", icon: "⌁", help: "Tap polygon points, then finish the outline" },
  { value: "pen", label: "Freehand pen", icon: "✎", help: "Draw a freehand path" },
  { value: "zone", label: "Zone / area", icon: "▧", help: "Drag to draw a tagged area" },
  { value: "rectangle", label: "Rectangle", icon: "▭", help: "Drag to draw a rectangle" },
  { value: "circle", label: "Circle / oval", icon: "◯", help: "Drag to draw an ellipse" },
  { value: "line", label: "Line", icon: "／", help: "Drag to draw a line" },
  { value: "wall", label: "Wall", icon: "━", help: "Drag to draw a wall" },
  { value: "partition", label: "Partition", icon: "┄", help: "Drag to draw a partition" },
  { value: "door", label: "Door", icon: "◴", help: "Drag to place a door opening" },
  { value: "window", label: "Window", icon: "▤", help: "Drag to place a window" },
];

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const safeId = () => `fpd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const finite = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const validColor = (value: unknown, fallback: string) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

function polygonContains(point: Point, polygon: Point[]) {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current, current += 1) {
    const a = polygon[current];
    const b = polygon[previous];
    const cross = (a.y > point.y) !== (b.y > point.y)
      && point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || Number.EPSILON) + a.x;
    if (cross) inside = !inside;
  }
  return inside;
}

function tableFootprintInside(point: Point, width: number, height: number, boundary: Point[]) {
  // Include the chair ring and a small buffer so auto-arranged seats stay inside the floor.
  const halfX = width / 2 + 36;
  const halfY = height / 2 + 36;
  return [
    { x: point.x - halfX, y: point.y - halfY }, { x: point.x, y: point.y - halfY }, { x: point.x + halfX, y: point.y - halfY },
    { x: point.x - halfX, y: point.y }, { x: point.x, y: point.y }, { x: point.x + halfX, y: point.y },
    { x: point.x - halfX, y: point.y + halfY }, { x: point.x, y: point.y + halfY }, { x: point.x + halfX, y: point.y + halfY },
  ].every((sample) => polygonContains(sample, boundary));
}

function boundsOf(points: Point[]) {
  if (!points.length) return { left: 0, top: 0, right: WORLD_WIDTH, bottom: WORLD_HEIGHT };
  return {
    left: Math.min(...points.map((point) => point.x)),
    top: Math.min(...points.map((point) => point.y)),
    right: Math.max(...points.map((point) => point.x)),
    bottom: Math.max(...points.map((point) => point.y)),
  };
}

function fittedViewport(points: Point[], width: number, height: number): Viewport {
  const bounds = boundsOf(points);
  const spanX = Math.max(240, bounds.right - bounds.left);
  const spanY = Math.max(200, bounds.bottom - bounds.top);
  const scale = clamp(Math.min((width - 72) / spanX, (height - 72) / spanY), .16, 2.5);
  return {
    x: (width - spanX * scale) / 2 - bounds.left * scale,
    y: (height - spanY * scale) / 2 - bounds.top * scale,
    scale,
  };
}

function defaultFitViewport(width: number, height: number): Viewport {
  return fittedViewport([{ x: 80, y: 50 }, { x: 920, y: 600 }], width, height);
}

function normalizeDrawingKind(value: unknown): DrawingKind | null {
  const kinds: DrawingKind[] = ["zone", "rectangle", "circle", "line", "wall", "partition", "door", "window", "freehand"];
  return typeof value === "string" && kinds.includes(value as DrawingKind) ? value as DrawingKind : null;
}

function normalizeElement(raw: unknown): DesignerElement | null {
  if (!isRecord(raw)) return null;
  const kind = normalizeDrawingKind(raw.kind);
  if (!kind) return null;
  const points = Array.isArray(raw.points) ? raw.points.filter((value): value is number => typeof value === "number" && Number.isFinite(value)).slice(0, 24000) : undefined;
  const width = finite(raw.width, 100);
  const height = finite(raw.height, 80);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 100) : safeId(),
    kind,
    x: finite(raw.x, 200),
    y: finite(raw.y, 160),
    width: clamp(width, 4, 3000),
    height: clamp(height, 4, 3000),
    rotation: finite(raw.rotation, 0),
    points,
    label: typeof raw.label === "string" ? raw.label.slice(0, 80) : "",
    fill: validColor(raw.fill, "#EAD9C2"),
    stroke: validColor(raw.stroke, "#8B5E3C"),
    opacity: clamp(finite(raw.opacity, 1), .05, 1),
    locked: Boolean(raw.locked),
    strokeWidth: clamp(finite(raw.strokeWidth, 3), 1, 48),
  };
}

function legacyLayout(raw: unknown, group: FloorGroupOption, records: PosTableConfigurationRecord[]): unknown {
  if (!isRecord(raw)) return null;
  const legacyWalls = Array.isArray(raw.walls) ? raw.walls : [];
  const legacyZones = Array.isArray(raw.zones) ? raw.zones : [];
  const elements: DesignerElement[] = [];
  for (const [index, entry] of legacyWalls.entries()) {
    if (!isRecord(entry)) continue;
    const start = isRecord(entry.start) ? entry.start : null;
    const end = isRecord(entry.end) ? entry.end : null;
    const kind = entry.kind === "wall" || entry.kind === "partition" || entry.kind === "door" || entry.kind === "window" ? entry.kind : "wall";
    if (!start || !end) continue;
    const sx = finite(start.x, 0) * 10;
    const sy = finite(start.y, 0) * 6.5;
    const ex = finite(end.x, 0) * 10;
    const ey = finite(end.y, 0) * 6.5;
    elements.push({ id: typeof entry.id === "string" ? entry.id : `legacy-wall-${index}`, kind, x: Math.min(sx, ex), y: Math.min(sy, ey), width: Math.max(8, Math.abs(ex - sx)), height: Math.max(8, Math.abs(ey - sy)), rotation: 0, points: [sx - Math.min(sx, ex), sy - Math.min(sy, ey), ex - Math.min(sx, ex), ey - Math.min(sy, ey)], label: "", fill: "#EAD9C2", stroke: "#5C4033", opacity: 1, locked: false, strokeWidth: kind === "wall" ? 10 : 5 });
  }
  for (const [index, entry] of legacyZones.entries()) {
    if (!isRecord(entry)) continue;
    elements.push({ id: typeof entry.id === "string" ? entry.id : `legacy-zone-${index}`, kind: "zone", x: finite(entry.x, 10) * 10, y: finite(entry.y, 10) * 6.5, width: finite(entry.w, 20) * 10, height: finite(entry.h, 20) * 6.5, rotation: 0, label: typeof entry.name === "string" ? entry.name : "Zone", fill: validColor(entry.color, "#C68C53"), stroke: validColor(entry.color, "#8B5E3C"), opacity: .25, locked: false, strokeWidth: 2 });
  }
  const rawTables = Array.isArray(raw.tables) ? raw.tables : [];
  const tables: PlacedTable[] = [];
  for (const entry of rawTables) {
    if (!isRecord(entry)) continue;
    const tableNo = typeof entry.tableNo === "string" ? entry.tableNo : "";
    const tableGroup = typeof entry.tableGroup === "string" ? entry.tableGroup : "";
    const record = records.find((row) => row.tableNo.trim().toLocaleUpperCase() === tableNo.trim().toLocaleUpperCase()
      && row.tableGroup.trim().toLocaleUpperCase() === tableGroup.trim().toLocaleUpperCase());
    if (!record) continue;
    const shapeMap: Record<string, TableVisualShape> = { round: "circle", square: "rounded-square", rect: "rectangle", long: "capsule" };
    const shape = shapeMap[String(entry.shape)] ?? DEFAULT_TABLE_SHAPE;
    const size = TABLE_SHAPE_SIZES[shape];
    const angles = makeChairAngles(record.seatingCapacity ?? 0);
    tables.push({ id: `table:${tableRecordKey(record)}`, recordKey: tableRecordKey(record), tableNo: record.tableNo, tableGroup: record.tableGroup, groupId: record.groupId, x: finite(entry.x, 50) * 10, y: finite(entry.y, 50) * 6.5, width: finite(entry.width, size.width), height: finite(entry.height, size.height), shape, rotation: finite(entry.rotation, 0), chairAngles: angles, label: "", fill: "#EFE2D3", stroke: "#8B5E3C", opacity: 1, locked: false });
  }
  const oldBoundary = Array.isArray(raw.boundary) ? raw.boundary.flatMap((point) => isRecord(point) ? [{ x: finite(point.x, 0) * 10, y: finite(point.y, 0) * 6.5 }] : []) : [];
  const boundary = oldBoundary.length >= 3 ? oldBoundary : [];
  const oldViewport = isRecord(raw.viewport) ? raw.viewport : null;
  return {
    groupKey: group.key,
    groupId: group.groupId,
    groupName: group.name,
    floorName: typeof raw.floorName === "string" && raw.floorName ? raw.floorName : group.name,
    viewport: oldViewport ? { x: finite(oldViewport.x, 0), y: finite(oldViewport.y, 0), scale: clamp(finite(oldViewport.scale, .8), .12, 4.5) } : { x: 0, y: 0, scale: .8 },
    boundary,
    boundaryStyle: isRecord(raw.boundaryStyle) ? raw.boundaryStyle : { label: "", fill: "#E8DDCF", stroke: "#8B5E3C", opacity: .56, locked: false, strokeWidth: 3 },
    elements: [...elements, ...(Array.isArray(raw.elements) ? raw.elements.map(normalizeElement).filter((item): item is DesignerElement => Boolean(item)) : [])],
    tables,
  };
}

function normalizeLayout(raw: unknown, group: FloorGroupOption, records: PosTableConfigurationRecord[]): FloorPlanLayout {
  const base = makeDefaultLayout(group);
  const source = isRecord(raw) ? raw : null;
  if (!source) return base;
  if (!source._normalized && !Array.isArray(source.elements) && (Array.isArray(source.walls) || Array.isArray(source.zones) || Array.isArray(source.boundary) && Array.isArray(source.tables))) {
    const migrated = legacyLayout(source, group, records);
    if (isRecord(migrated)) return normalizeLayout({ ...migrated, _normalized: true }, group, records);
  }
  const boundaryRaw = Array.isArray(source.boundary) ? source.boundary : [];
  const boundary = boundaryRaw.flatMap((point) => {
    if (!isRecord(point)) return [];
    const x = finite(point.x, Number.NaN);
    const y = finite(point.y, Number.NaN);
    return Number.isFinite(x) && Number.isFinite(y) ? [{ x, y }] : [];
  }).slice(0, 2000);
  const viewportRaw = isRecord(source.viewport) ? source.viewport : null;
  const boundaryStyle = isRecord(source.boundaryStyle) ? source.boundaryStyle : {};
  const floorSizeRaw = isRecord(source.floorSizeMeters) ? source.floorSizeMeters : {};
  const recordsByKey = new Map(records.map((record) => [tableRecordKey(record), record]));
  const tables = (Array.isArray(source.tables) ? source.tables : []).flatMap((rawTable) => {
    if (!isRecord(rawTable)) return [];
    const recordKey = typeof rawTable.recordKey === "string" ? rawTable.recordKey : "";
    const record = recordsByKey.get(recordKey) ?? records.find((item) => item.tableNo.trim().toLocaleUpperCase() === String(rawTable.tableNo ?? "").trim().toLocaleUpperCase()
      && item.tableGroup.trim().toLocaleUpperCase() === String(rawTable.tableGroup ?? "").trim().toLocaleUpperCase());
    if (!record) return [];
    const shape: TableVisualShape = SHAPES.some((item) => item.value === rawTable.shape) ? rawTable.shape as TableVisualShape : DEFAULT_TABLE_SHAPE;
    const size = TABLE_SHAPE_SIZES[shape];
    const placement: PlacedTable = {
      id: `table:${tableRecordKey(record)}`,
      recordKey: tableRecordKey(record),
      tableNo: record.tableNo,
      tableGroup: record.tableGroup,
      groupId: record.groupId,
      x: finite(rawTable.x, 500),
      y: finite(rawTable.y, 325),
      width: clamp(finite(rawTable.width, size.width), 48, 1000),
      height: clamp(finite(rawTable.height, size.height), 48, 1000),
      shape,
      rotation: finite(rawTable.rotation, 0),
      chairAngles: makeChairAngles(record.seatingCapacity ?? 0),
      label: typeof rawTable.label === "string" ? rawTable.label.slice(0, 80) : "",
      fill: validColor(rawTable.fill, "#EFE2D3"),
      stroke: validColor(rawTable.stroke, "#8B5E3C"),
      opacity: clamp(finite(rawTable.opacity, 1), .05, 1),
      locked: Boolean(rawTable.locked),
    };
    const angles = Array.isArray(rawTable.chairAngles) ? rawTable.chairAngles.filter((value): value is number => typeof value === "number" && Number.isFinite(value)) : [];
    placement.chairAngles = placement.chairAngles.map((defaultAngle, index) => angles[index] ?? defaultAngle);
    return [placement];
  });
  return {
    groupKey: group.key,
    groupId: group.groupId,
    groupName: group.name,
    floorName: typeof source.floorName === "string" && source.floorName.trim() ? source.floorName.slice(0, 80) : group.name,
    floorSizeMeters: {
      width: clamp(finite(floorSizeRaw.width, base.floorSizeMeters.width), 1, 100),
      depth: clamp(finite(floorSizeRaw.depth, base.floorSizeMeters.depth), 1, 100),
    },
    viewport: viewportRaw ? { x: finite(viewportRaw.x, 0), y: finite(viewportRaw.y, 0), scale: clamp(finite(viewportRaw.scale, 1), .12, 4.5) } : { ...base.viewport },
    boundary,
    boundaryStyle: {
      label: typeof boundaryStyle.label === "string" ? boundaryStyle.label.slice(0, 80) : "",
      fill: validColor(boundaryStyle.fill, base.boundaryStyle.fill),
      stroke: validColor(boundaryStyle.stroke, base.boundaryStyle.stroke),
      opacity: clamp(finite(boundaryStyle.opacity, base.boundaryStyle.opacity), .05, 1),
      locked: Boolean(boundaryStyle.locked),
      strokeWidth: clamp(finite(boundaryStyle.strokeWidth, base.boundaryStyle.strokeWidth), 1, 40),
    },
    elements: (Array.isArray(source.elements) ? source.elements : []).map(normalizeElement).filter((item): item is DesignerElement => Boolean(item)).slice(0, 4000),
    tables,
  };
}

function safeReadStoredLayouts(records: PosTableConfigurationRecord[]) {
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current) {
      const parsed: unknown = JSON.parse(current);
      if (isRecord(parsed) && isRecord(parsed.layouts)) return parsed.layouts;
    }
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy);
      if (isRecord(parsed) && isRecord(parsed.layouts)) return parsed.layouts;
    }
    const older = window.localStorage.getItem("table-configuration-layout");
    if (older) {
      const parsed: unknown = JSON.parse(older);
      if (Array.isArray(parsed)) {
        const mapped: Record<string, unknown> = {};
        const options = makeFloorOptions([], records);
        parsed.forEach((area, index) => {
          if (!isRecord(area)) return;
          const name = typeof area.name === "string" ? area.name : "";
          const matchingGroup = options[index] ?? options.find((group) => group.name.toLocaleUpperCase() === name.toLocaleUpperCase()) ?? options[0];
          if (matchingGroup) mapped[matchingGroup.key] = { ...area, floorName: name || matchingGroup.name };
        });
        return mapped;
      }
    }
  } catch {
    return {};
  }
  return {};
}

function defaultCanvasStageName(tool: DesignerTool) {
  if (tool === "select") return "Select or pan";
  if (tool === "boundary-draw") return "Draw floor boundary";
  if (tool === "boundary-edit") return "Edit floor boundary";
  if (tool === "boundary-add") return "Add boundary point";
  if (tool === "pen") return "Freehand pen";
  const name = TOOLS.find((item) => item.value === tool)?.label;
  return name ?? "Draw element";
}

export default function RestaurantFloorPlanDesigner() {
  const router = useRouter();
  const canvasFrameRef = useRef<HTMLDivElement | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);
  const fitInitializedRef = useRef<Set<string>>(new Set());
  const [tableData, setTableData] = useState<{ groups: Array<{ groupId: string; groupName: string; tableCount: number }>; tables: PosTableConfigurationRecord[] } | null>(null);
  const [floorOptions, setFloorOptions] = useState<FloorGroupOption[]>([]);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [layouts, setLayouts] = useState<Record<string, FloorPlanLayout>>({});
  const [savedGroupKeys, setSavedGroupKeys] = useState<string[]>([]);
  const [selectedGroupKey, setSelectedGroupKey] = useState("");
  const [loadedGroupKey, setLoadedGroupKey] = useState("");
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<DesignerTool>("select");
  const [gridEnabled, setGridEnabled] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [boundaryDraft, setBoundaryDraft] = useState<Point[]>([]);
  const [pendingTableKey, setPendingTableKey] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [showTools, setShowTools] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveMessage, setSaveMessage] = useState("Not saved");
  const [floorSizeDraft, setFloorSizeDraft] = useState({ width: "28", depth: "20" });
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef<number | null>(null);

  const selectedGroup = floorOptions.find((group) => group.key === selectedGroupKey) ?? null;
  const activeLayout = selectedGroup ? layouts[selectedGroup.key] ?? makeDefaultLayout(selectedGroup) : null;
  useEffect(() => {
    if (!activeLayout) return;
    setFloorSizeDraft({ width: String(activeLayout.floorSizeMeters.width), depth: String(activeLayout.floorSizeMeters.depth) });
  }, [selectedGroupKey, activeLayout?.floorSizeMeters.width, activeLayout?.floorSizeMeters.depth]);
  const floorRecords = useMemo(() => tableData && selectedGroup
    ? tableData.tables.filter((record) => groupKeyForRecord(record) === selectedGroup.key)
    : [], [selectedGroup, tableData]);
  const recordByKey = useMemo(() => new Map(floorRecords.map((record) => [tableRecordKey(record), record])), [floorRecords]);
  const tablesLoaded = Boolean(selectedGroup && loadedGroupKey === selectedGroup.key);
  const visibleTables = useMemo<TableCanvasItem[]>(() => {
    if (!tablesLoaded || !activeLayout) return [];
    return activeLayout.tables.flatMap((table) => {
      const record = recordByKey.get(table.recordKey);
      return record ? [{ ...table, seatingCapacity: record.seatingCapacity, chairAngles: makeChairAngles(record.seatingCapacity ?? 0).map((angle, index) => table.chairAngles[index] ?? angle) }] : [];
    });
  }, [activeLayout, recordByKey, tablesLoaded]);
  const placedKeys = useMemo(() => new Set(visibleTables.map((table) => table.recordKey)), [visibleTables]);
  const unassignedRecords = tablesLoaded ? floorRecords.filter((record) => !placedKeys.has(tableRecordKey(record))) : [];
  const selectedTable = selection?.kind === "table" ? visibleTables.find((table) => table.recordKey === selection.id) ?? null : null;
  const selectedElement = selection?.kind === "element" && activeLayout ? activeLayout.elements.find((element) => element.id === selection.id) ?? null : null;
  const selectedBoundaryIndex = selection?.kind === "boundary" && selection.id.startsWith("point:") ? Number(selection.id.slice(6)) : null;
  const boundarySelected = selection?.kind === "boundary";
  const selectedPosition = useMemo<Point | null>(() => {
    if (!activeLayout || !selection) return null;
    if (selectedTable) return { x: selectedTable.x, y: selectedTable.y };
    if (selectedElement) return { x: selectedElement.x + selectedElement.width / 2, y: selectedElement.y + selectedElement.height / 2 };
    if (selectedBoundaryIndex !== null && activeLayout.boundary[selectedBoundaryIndex]) return activeLayout.boundary[selectedBoundaryIndex];
    if (activeLayout.boundary.length) return activeLayout.boundary.reduce((sum, point) => ({ x: sum.x + point.x / activeLayout.boundary.length, y: sum.y + point.y / activeLayout.boundary.length }), { x: 0, y: 0 });
    return null;
  }, [activeLayout, selectedBoundaryIndex, selectedElement, selectedTable, selection]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 2600);
  }, []);

  const updateLayout = (updater: (layout: FloorPlanLayout) => FloorPlanLayout, shouldMarkDirty = true) => {
    if (!selectedGroup) return;
    setLayouts((current) => ({ ...current, [selectedGroup.key]: updater(current[selectedGroup.key] ?? makeDefaultLayout(selectedGroup)) }));
    if (shouldMarkDirty) {
      setDirty(true);
      setSaveMessage("Unsaved changes");
    }
  };

  const loadInventory = useCallback(async () => {
    setInventoryLoading(true);
    setInventoryError("");
    try {
      const result = await getPosTableConfigurationDataAction();
      if (!result.success || !result.data) {
        setTableData(null);
        setFloorOptions([]);
        setLayouts({});
        setSelectedGroupKey("");
        setInventoryError(result.error || "Unable to load existing database floors.");
        return;
      }
      const options = makeFloorOptions(result.data.groups, result.data.tables);
      const saved = safeReadStoredLayouts(result.data.tables);
      const nextLayouts: Record<string, FloorPlanLayout> = {};
      for (const group of options) nextLayouts[group.key] = normalizeLayout(saved[group.key], group, result.data.tables.filter((record) => groupKeyForRecord(record) === group.key));
      setTableData(result.data);
      setFloorOptions(options);
      setLayouts(nextLayouts);
      setSavedGroupKeys(Object.keys(saved));
      setSelectedGroupKey(options[0]?.key ?? "");
      setLoadedGroupKey("");
      setInventoryError(options.length ? "" : "No existing enabled Floor / TableGroup records were returned from the database.");
      setDirty(false);
      setSaveMessage(Object.keys(saved).length ? "Saved layout loaded" : "New layout");
    } catch {
      setTableData(null);
      setFloorOptions([]);
      setLayouts({});
      setSelectedGroupKey("");
      setInventoryError("Could not connect to the POS table database.");
    } finally {
      setInventoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return loadInventory(); });
    return () => {
      cancelled = true;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [loadInventory]);

  useEffect(() => {
    const frame = canvasFrameRef.current;
    if (!frame || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rect = frame.getBoundingClientRect();
      setCanvasSize({ width: Math.max(1, rect.width), height: Math.max(1, rect.height) });
    });
    observer.observe(frame);
    const rect = frame.getBoundingClientRect();
    setCanvasSize({ width: Math.max(1, rect.width), height: Math.max(1, rect.height) });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      setSpaceHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => { if (event.code === "Space") setSpaceHeld(false); };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    const fitInitialized = fitInitializedRef.current;
    if (!selectedGroup || !activeLayout || !canvasSize.width || !canvasSize.height || fitInitialized.has(selectedGroup.key)) return;
    const key = selectedGroup.key;
    if (savedGroupKeys.includes(key)) {
      fitInitialized.add(key);
      return;
    }
    fitInitialized.add(key);
    let applied = false;
    const frame = window.requestAnimationFrame(() => {
      applied = true;
      setLayouts((current) => {
        const layout = current[key] ?? makeDefaultLayout(selectedGroup);
        const alreadyEdited = layout.boundary.length > 0 || layout.elements.length > 0 || layout.tables.length > 0
          || layout.viewport.x !== 0 || layout.viewport.y !== 0 || layout.viewport.scale !== 1;
        if (alreadyEdited) return current;
        return { ...current, [key]: { ...layout, viewport: defaultFitViewport(canvasSize.width, canvasSize.height) } };
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (!applied) fitInitialized.delete(key);
    };
  }, [selectedGroup, activeLayout, canvasSize.width, canvasSize.height, savedGroupKeys]);

  const updateViewport = (viewport: Viewport) => updateLayout((layout) => ({ ...layout, viewport }), true);

  const fitToScreen = (points = activeLayout?.boundary ?? []) => {
    if (!activeLayout) return;
    const extentPoints = points.length >= 3
      ? points
      : [...(activeLayout.elements.flatMap((element) => [{ x: element.x, y: element.y }, { x: element.x + element.width, y: element.y + element.height }])), ...activeLayout.tables.map((table) => ({ x: table.x, y: table.y }))];
    updateViewport(fittedViewport(extentPoints, canvasSize.width, canvasSize.height));
  };

  const applyFloorSize = () => {
    if (!activeLayout || !selectedGroup) return;
    const width = Number(floorSizeDraft.width);
    const depth = Number(floorSizeDraft.depth);
    if (!Number.isFinite(width) || !Number.isFinite(depth) || width < 1 || depth < 1 || width > 100 || depth > 100) {
      notify("Enter floor dimensions from 1 to 100 metres.");
      return;
    }
    const oldSize = activeLayout.floorSizeMeters;
    const scaleX = width / oldSize.width;
    const scaleY = depth / oldSize.depth;
    if (activeLayout.boundary.length < 3) {
      updateLayout((layout) => ({ ...layout, floorSizeMeters: { width, depth } }));
      notify(`Floor dimensions set to ${width} × ${depth} m. Draw the boundary to continue.`);
      return;
    }
    if (activeLayout.boundaryStyle.locked) {
      notify("Unlock the floor boundary before resizing it.");
      return;
    }
    const bounds = boundsOf(activeLayout.boundary);
    const scalePoint = (point: Point): Point => ({
      x: bounds.left + (point.x - bounds.left) * scaleX,
      y: bounds.top + (point.y - bounds.top) * scaleY,
    });
    const boundary = activeLayout.boundary.map(scalePoint);
    const viewport = canvasSize.width > 0 && canvasSize.height > 0
      ? fittedViewport(boundary, canvasSize.width, canvasSize.height)
      : activeLayout.viewport;
    updateLayout((layout) => ({
      ...layout,
      floorSizeMeters: { width, depth },
      boundary,
      elements: layout.elements.map((element) => ({
        ...element,
        ...scalePoint({ x: element.x, y: element.y }),
        width: element.width * scaleX,
        height: element.height * scaleY,
        points: element.points?.map((value, index) => value * (index % 2 === 0 ? scaleX : scaleY)),
      })),
      tables: layout.tables.map((table) => ({
        ...table,
        ...scalePoint({ x: table.x, y: table.y }),
        width: table.width * scaleX,
        height: table.height * scaleY,
      })),
      viewport,
    }));
    setFloorSizeDraft({ width: String(width), depth: String(depth) });
    notify(`Floor and placed objects resized proportionally to ${width} × ${depth} m.`);
  };

  const selectGroup = (groupKey: string) => {
    setSelectedGroupKey(groupKey);
    setLoadedGroupKey("");
    setSelection(null);
    setPendingTableKey(null);
    setBoundaryDraft([]);
    setTool("select");
  };

  const choosePreset = (preset: (typeof FLOOR_PRESETS)[number]["value"]) => {
    if (!activeLayout || activeLayout.boundaryStyle.locked) { notify("Unlock the floor boundary before replacing it."); return; }
    const boundary = BOUNDARY_PRESETS[preset].map((point) => ({ ...point }));
    updateLayout((layout) => ({ ...layout, boundary, boundaryStyle: { ...layout.boundaryStyle, label: layout.floorName } }));
    setTool("boundary-edit");
    setSelection({ kind: "boundary", id: "floor" });
    setBoundaryDraft([]);
    fitToScreen(boundary);
    notify(`${preset === "l-shape" ? "L-shaped" : preset === "u-shape" ? "U-shaped" : "Rectangular"} floor boundary ready to edit.`);
  };

  const updateBoundaryPoint = (index: number, point: Point) => {
    if (activeLayout?.boundaryStyle.locked) return;
    updateLayout((layout) => ({ ...layout, boundary: layout.boundary.map((item, itemIndex) => itemIndex === index ? { ...item, ...point } : item) }));
  };
  const addBoundaryPoint = (point: Point) => {
    if (!activeLayout || activeLayout.boundaryStyle.locked || activeLayout.boundary.length < 3) return;
    let nearest = { index: 0, x: point.x, y: point.y, distance: Number.POSITIVE_INFINITY };
    for (let index = 0; index < activeLayout.boundary.length; index += 1) {
      const start = activeLayout.boundary[index];
      const end = activeLayout.boundary[(index + 1) % activeLayout.boundary.length];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length2 = dx * dx + dy * dy || 1;
      const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / length2, 0, 1);
      const x = start.x + dx * t;
      const y = start.y + dy * t;
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < nearest.distance) nearest = { index, x, y, distance };
    }
    if (nearest.distance > 55) { notify("Tap close to a floor edge to insert a point."); return; }
    const boundary = [...activeLayout.boundary];
    boundary.splice(nearest.index + 1, 0, { x: nearest.x, y: nearest.y });
    updateLayout((layout) => ({ ...layout, boundary }));
    setSelection({ kind: "boundary", id: `point:${nearest.index + 1}` });
    setTool("boundary-edit");
  };

  const removeBoundaryPoint = () => {
    if (!activeLayout || activeLayout.boundaryStyle.locked || selectedBoundaryIndex === null || activeLayout.boundary.length <= 3) return;
    const boundary = activeLayout.boundary.filter((_, index) => index !== selectedBoundaryIndex);
    updateLayout((layout) => ({ ...layout, boundary }));
    setSelection(null);
  };

  const addBoundaryDraftPoint = (point: Point) => setBoundaryDraft((current) => [...current, point]);
  const finishBoundary = () => {
    if (activeLayout?.boundaryStyle.locked) { notify("Unlock the floor boundary before replacing it."); return; }
    if (boundaryDraft.length < 3) { notify("Add at least three points to finish the floor polygon."); return; }
    updateLayout((layout) => ({ ...layout, boundary: boundaryDraft.map((point) => ({ ...point })), boundaryStyle: { ...layout.boundaryStyle, label: layout.floorName } }));
    setSelection({ kind: "boundary", id: "floor" });
    setBoundaryDraft([]);
    setTool("boundary-edit");
    fitToScreen(boundaryDraft);
  };

  const createDrawing = (drawing: DrawRequest) => {
    const isZone = drawing.kind === "zone";
    const item: DesignerElement = {
      id: safeId(),
      kind: drawing.kind,
      x: drawing.x,
      y: drawing.y,
      width: drawing.width,
      height: drawing.height,
      points: drawing.points,
      rotation: 0,
      label: isZone ? "New zone" : "",
      fill: isZone ? "#D7B78D" : "#EAD9C2",
      stroke: isZone ? "#8B5E3C" : "#5C4033",
      opacity: isZone ? .34 : 1,
      locked: false,
      strokeWidth: drawing.kind === "wall" ? 12 : drawing.kind === "partition" ? 5 : 3,
    };
    updateLayout((layout) => ({ ...layout, elements: [...layout.elements, item] }));
    setSelection({ kind: "element", id: item.id });
    setTool("select");
    if (isZone) notify("Zone placed. Add a label and style in the Inspector.");
  };

  const updateElement = (id: string, patch: Partial<DesignerElement>) => updateLayout((layout) => ({ ...layout, elements: layout.elements.map((item) => item.id === id ? { ...item, ...patch } : item) }));
  const updateTable = (id: string, patch: Partial<PlacedTable>) => updateLayout((layout) => ({ ...layout, tables: layout.tables.map((table) => table.id === id ? { ...table, ...patch, chairAngles: patch.chairAngles ?? table.chairAngles } : table) }));
  const selectedDrawing = selectedElement;

  const setObjectStyle = (property: "label" | "fill" | "stroke" | "opacity" | "locked", value: string | number | boolean) => {
    if (!activeLayout || !selection) return;
    if (selection.kind === "table" && selectedTable) updateTable(selectedTable.id, { [property]: value } as Partial<PlacedTable>);
    else if (selection.kind === "element" && selectedDrawing) updateElement(selectedDrawing.id, { [property]: value } as Partial<DesignerElement>);
    else if (selection.kind === "boundary") updateLayout((layout) => ({ ...layout, boundaryStyle: { ...layout.boundaryStyle, [property]: value } }));
  };

  const changeTableShape = (shape: TableVisualShape) => {
    if (!selectedTable) return;
    const size = TABLE_SHAPE_SIZES[shape];
    const uniform = Math.max(48, Math.min(600, Math.min(selectedTable.width, selectedTable.height)));
    updateTable(selectedTable.id, { shape, width: shape === "circle" || shape === "rounded-square" ? uniform : size.width, height: shape === "circle" || shape === "rounded-square" ? uniform : size.height });
  };

  const changeSelectedNumber = (property: "width" | "height" | "rotation", value: number) => {
    if (selectedTable) {
      if (property === "rotation") updateTable(selectedTable.id, { rotation: ((value % 360) + 360) % 360 });
      else {
        const dimension = clamp(value, 48, 600);
        if (selectedTable.shape === "circle" || selectedTable.shape === "rounded-square") updateTable(selectedTable.id, { width: dimension, height: dimension });
        else updateTable(selectedTable.id, { [property]: dimension } as Partial<PlacedTable>);
      }
    } else if (selectedDrawing) updateElement(selectedDrawing.id, { [property]: value } as Partial<DesignerElement>);
  };

  const unassignTable = () => {
    if (!selectedTable) return;
    const tableNo = selectedTable.tableNo;
    updateLayout((layout) => ({ ...layout, tables: layout.tables.filter((table) => table.id !== selectedTable.id) }));
    setSelection(null);
    notify(`${tableNo} returned to the unassigned table tray. The database table was not changed.`);
  };

  const deleteSelectedElement = () => {
    if (selectedTable) { unassignTable(); return; }
    if (selectedDrawing) {
      updateLayout((layout) => ({ ...layout, elements: layout.elements.filter((item) => item.id !== selectedDrawing.id) }));
      setSelection(null);
      return;
    }
    if (boundarySelected && selection?.id === "floor") {
      if (!window.confirm("Clear this floor outline? Existing floor and table records will not be deleted.")) return;
      updateLayout((layout) => ({ ...layout, boundary: [] }));
      setSelection(null);
      setLoadedGroupKey("");
    }
  };

  const createTableAt = (record: PosTableConfigurationRecord, point: Point) => {
    if (!activeLayout || !tablesLoaded) return;
    const key = tableRecordKey(record);
    if (activeLayout.tables.some((table) => table.recordKey === key)) { notify(`${record.tableNo} is already placed on this floor.`); setPendingTableKey(null); return; }
    const table = makeTablePlacement(record, point);
    if (snapEnabled) { table.x = Math.round(point.x / 32) * 32; table.y = Math.round(point.y / 32) * 32; }
    updateLayout((layout) => ({ ...layout, tables: [...layout.tables, table] }));
    setSelection({ kind: "table", id: table.recordKey });
    setPendingTableKey(null);
    setTool("select");
    notify(`${record.tableNo} placed. Chair count is locked to the database seating capacity.`);
  };

  const placePendingTable = (point: Point) => {
    if (!pendingTableKey) return;
    const record = floorRecords.find((row) => tableRecordKey(row) === pendingTableKey);
    if (!record) { setPendingTableKey(null); notify("That table is no longer in the selected database group."); return; }
    createTableAt(record, point);
  };

  const loadFloorTables = () => {
    if (!selectedGroup || !activeLayout || activeLayout.boundary.length < 3) {
      notify("Draw or choose a floor boundary before loading tables.");
      return;
    }
    setLoadedGroupKey(selectedGroup.key);
    setPendingTableKey(null);
    setSelection(null);
    setTool("select");
    notify(`${floorRecords.length} existing tables loaded for ${selectedGroup.name}.`);
  };

  const autoArrangeTables = () => {
    if (!activeLayout || !tablesLoaded || !floorRecords.length) { notify("There are no unassigned tables in this database group."); return; }
    const unassigned = floorRecords.filter((record) => !activeLayout.tables.some((table) => table.recordKey === tableRecordKey(record)));
    if (!unassigned.length) { notify("All tables in this group are already placed."); return; }
    const boundary = activeLayout.boundary;
    const bounds = boundsOf(boundary);
    const existing = [...activeLayout.tables];
    const placements: PlacedTable[] = [];
    let crowded = 0;
    let cannotFit = 0;
    const candidates: Point[] = [];
    for (let y = bounds.top + 16; y <= bounds.bottom - 16; y += 64) {
      for (let x = bounds.left + 16; x <= bounds.right - 16; x += 64) {
        const point = { x, y };
        if (polygonContains(point, boundary)) candidates.push(point);
      }
    }
    const occupied = () => existing.concat(placements);
    for (const record of unassigned) {
      const prototype = makeTablePlacement(record, { x: 0, y: 0 });
      const viable = candidates.filter((point) => tableFootprintInside(point, prototype.width, prototype.height, boundary));
      if (!viable.length) { cannotFit += 1; continue; }
      const score = (point: Point) => occupied().reduce((total, other) => {
        const overlapX = (prototype.width + other.width) / 2 + 70 - Math.abs(point.x - other.x);
        const overlapY = (prototype.height + other.height) / 2 + 70 - Math.abs(point.y - other.y);
        return total + (overlapX > 0 && overlapY > 0 ? overlapX * overlapY : 0);
      }, 0);
      const fitting = viable.find((point) => score(point) === 0);
      const point = fitting ?? viable.reduce((best, candidate) => score(candidate) < score(best) ? candidate : best, viable[0]);
      if (!fitting) crowded += 1;
      prototype.x = point.x;
      prototype.y = point.y;
      placements.push(prototype);
    }
    if (!placements.length) {
      notify("No table and chair footprint fits inside this floor boundary. Enlarge the floor before auto-arranging.");
      return;
    }
    updateLayout((layout) => ({ ...layout, tables: [...layout.tables, ...placements] }));
    setSelection(null);
    setPendingTableKey(null);
    const summary = [`Arranged ${placements.length} tables inside the floor boundary.`];
    if (crowded) summary.push(`${crowded} may need manual spacing.`);
    if (cannotFit) summary.push(`${cannotFit} remain in the tray because the floor is too small.`);
    notify(summary.join(" "));
  };

  const handleTrayDragStart = (event: React.DragEvent<HTMLButtonElement>, record: PosTableConfigurationRecord) => {
    const key = tableRecordKey(record);
    event.dataTransfer.setData("application/x-floor-table", key);
    event.dataTransfer.setData("text/plain", key);
    event.dataTransfer.effectAllowed = "copy";
    setPendingTableKey(key);
  };

  const handleCanvasDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const key = event.dataTransfer.getData("application/x-floor-table") || event.dataTransfer.getData("text/plain");
    const record = floorRecords.find((item) => tableRecordKey(item) === key);
    const frame = canvasFrameRef.current;
    if (!record || !frame || !activeLayout) return;
    const rect = frame.getBoundingClientRect();
    const point = { x: (event.clientX - rect.left - activeLayout.viewport.x) / activeLayout.viewport.scale, y: (event.clientY - rect.top - activeLayout.viewport.y) / activeLayout.viewport.scale };
    createTableAt(record, point);
  };

  const saveLayout = () => {
    if (!selectedGroup || !activeLayout) return;
    try {
      const payload = { schemaVersion: 1, layouts: { ...layouts, [selectedGroup.key]: activeLayout } };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      setSavedGroupKeys((current) => current.includes(selectedGroup.key) ? current : [...current, selectedGroup.key]);
      setDirty(false);
      setSaveMessage(`Saved · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      notify("Floor plan saved in this browser.");
    } catch {
      setSaveMessage("Save failed");
      notify("Could not save the floor plan in browser storage.");
    }
  };

  const buildPayload = (): FloorPlanPayload => {
    const allLayouts = { ...layouts, ...(selectedGroup && activeLayout ? { [selectedGroup.key]: activeLayout } : {}) };
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      coordinateSystem: { unit: "world-pixel", origin: "top-left", infiniteCanvas: true },
      layouts: Object.values(allLayouts).map((layout) => ({
        tableGroup: layout.groupId || layout.groupName,
        tableGroupName: layout.groupName,
        floorName: layout.floorName,
        floorSizeMeters: layout.floorSizeMeters,
        viewport: layout.viewport,
        boundary: layout.boundary,
        boundaryStyle: layout.boundaryStyle,
        elements: layout.elements,
        tables: layout.tables.map((table) => ({ ...table, seatingCapacity: tableData?.tables.find((record) => tableRecordKey(record) === table.recordKey)?.seatingCapacity ?? null })),
      })),
    };
  };

  const exportJson = () => {
    const payload = buildPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `restaurant-floor-plan-${(selectedGroup?.name ?? "layout").toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    notify("Single JSON payload exported with floors, viewport, drawings and table chair angles.");
  };

  const updateFloorName = (floorName: string) => updateLayout((layout) => ({ ...layout, floorName: floorName.slice(0, 80) }));

  const backToPos = () => {
    if (dirty && !window.confirm("You have unsaved floor plan changes. Leave without saving?")) return;
    router.push("/pos");
  };

  const focusLabel = () => {
    setShowInspector(true);
    window.setTimeout(() => labelInputRef.current?.focus({ preventScroll: true }), 0);
  };
  const selectedFill = selectedTable?.fill ?? selectedElement?.fill ?? (boundarySelected && activeLayout ? activeLayout.boundaryStyle.fill : "#EAD9C2");
  const selectedLocked = Boolean(selectedTable?.locked || selectedElement?.locked || (boundarySelected && activeLayout?.boundaryStyle.locked));
  const barPosition = selectedPosition ? {
    left: clamp((activeLayout?.viewport.x ?? 0) + selectedPosition.x * (activeLayout?.viewport.scale ?? 1) - 146, 6, Math.max(6, canvasSize.width - 300)),
    top: clamp((activeLayout?.viewport.y ?? 0) + selectedPosition.y * (activeLayout?.viewport.scale ?? 1) - 60, 6, Math.max(6, canvasSize.height - 60)),
  } : null;

  return (
    <div className="fpd-screen">
      <header className="fpd-header">
        <button className="fpd-back" type="button" onClick={backToPos} aria-label="Back to Point of Sale"><span aria-hidden="true">←</span><span>Back to POS</span></button>
        <span className="fpd-brand-mark" aria-hidden="true">⌂</span>
        <div className="fpd-header-title"><span className="fpd-eyebrow">MILA MIRISSA · POS</span><h1>Floor Plan Designer</h1></div>
        <div className="fpd-header-spacer" />
        <span className={`fpd-connection ${tableData ? "is-live" : inventoryLoading ? "is-loading" : "is-offline"}`}><i aria-hidden="true" />{tableData ? `${tableData.tables.length} existing tables` : inventoryLoading ? "Loading floors" : "Database unavailable"}</span>
        <span className={`fpd-save-state ${dirty ? "is-dirty" : ""}`} role="status">{saveMessage}</span>
        <button className="fpd-button" type="button" onClick={saveLayout} disabled={!selectedGroup || !dirty}>Save</button>
        <button className="fpd-button fpd-button-primary" type="button" onClick={exportJson}>Export JSON</button>
      </header>

      <div className="fpd-toolbar">
        <label className="fpd-floor-select"><span>Floor / TableGroup</span>
          <select value={selectedGroupKey} onChange={(event) => selectGroup(event.target.value)} disabled={inventoryLoading || floorOptions.length === 0}>
            {!floorOptions.length && <option value="">No existing floors</option>}
            {floorOptions.map((group) => <option key={group.key} value={group.key}>{group.name}{group.tableCount ? ` · ${group.tableCount} tables` : ""}</option>)}
          </select>
        </label>
        <span className="fpd-separator" />
        <div className="fpd-phase-indicator" aria-label="Floor plan workflow">
          <span className={tablesLoaded ? "is-done" : "is-current"}><b>1</b> Draw floor</span><i aria-hidden="true">›</i><span className={tablesLoaded ? "is-current" : ""}><b>2</b> Place tables</span>
        </div>
        <div className="fpd-toolbar-spacer" />
        <button className="fpd-button" type="button" onClick={() => updateViewport({ ...activeLayout!.viewport, scale: Math.min(4.5, activeLayout!.viewport.scale * 1.2), x: canvasSize.width / 2 - (canvasSize.width / 2 - activeLayout!.viewport.x) * 1.2, y: canvasSize.height / 2 - (canvasSize.height / 2 - activeLayout!.viewport.y) * 1.2 })} disabled={!activeLayout} aria-label="Zoom in">＋</button>
        <span className="fpd-zoom-label">{Math.round((activeLayout?.viewport.scale ?? 1) * 100)}%</span>
        <button className="fpd-button" type="button" onClick={() => updateViewport({ ...activeLayout!.viewport, scale: Math.max(.12, activeLayout!.viewport.scale / 1.2), x: canvasSize.width / 2 - (canvasSize.width / 2 - activeLayout!.viewport.x) / 1.2, y: canvasSize.height / 2 - (canvasSize.height / 2 - activeLayout!.viewport.y) / 1.2 })} disabled={!activeLayout} aria-label="Zoom out">−</button>
        <button className="fpd-button" type="button" onClick={() => fitToScreen()} disabled={!activeLayout}>Fit</button>
        <button className={`fpd-button ${gridEnabled ? "is-pressed" : ""}`} type="button" aria-pressed={gridEnabled} onClick={() => setGridEnabled((value) => !value)}>▦ Grid</button>
        <button className={`fpd-button ${snapEnabled ? "is-pressed" : ""}`} type="button" aria-pressed={snapEnabled} onClick={() => setSnapEnabled((value) => !value)}>⌗ Snap</button>
        {tablesLoaded ? <button className="fpd-button fpd-button-primary" type="button" onClick={autoArrangeTables} disabled={!unassignedRecords.length}>Auto-Arrange Tables <span className="fpd-count-badge">{unassignedRecords.length}</span></button> : <button className="fpd-button fpd-button-primary" type="button" onClick={loadFloorTables} disabled={!selectedGroup || !activeLayout || activeLayout.boundary.length < 3}>Load Floor Tables</button>}
        <button className="fpd-icon-button" type="button" onClick={() => setShowTools((value) => !value)} aria-expanded={showTools} aria-label={showTools ? "Collapse drawing tools" : "Expand drawing tools"}>☰</button>
        <button className="fpd-icon-button" type="button" onClick={() => setShowInspector((value) => !value)} aria-expanded={showInspector} aria-label={showInspector ? "Collapse inspector" : "Expand inspector"}>⚙</button>
      </div>

      {inventoryError && <div className="fpd-alert" role="status"><span>{inventoryError}</span><button type="button" onClick={() => void loadInventory()} disabled={inventoryLoading}>{inventoryLoading ? "Retrying…" : "Retry"}</button></div>}

      <main className={`fpd-workspace ${showTools ? "has-tools" : "tools-collapsed"} ${showInspector ? "has-inspector" : "inspector-collapsed"}`}>
        <aside className={`fpd-tools-panel ${showTools ? "is-open" : "is-collapsed"}`} aria-label="Floor drawing tools" aria-hidden={!showTools}>
          <div className="fpd-panel-heading"><div><span className="fpd-eyebrow">PHASE 1 · DESIGN</span><h2>Draw the floor</h2></div><button type="button" className="fpd-mobile-close" onClick={() => setShowTools(false)} aria-label="Close tools">×</button></div>
          <label className="fpd-field"><span>Floor label</span><input value={activeLayout?.floorName ?? ""} maxLength={80} disabled={!selectedGroup} onChange={(event) => updateFloorName(event.target.value)} placeholder="Choose a database floor" /></label>
          <section className="fpd-tool-section"><div className="fpd-section-title"><strong>Quick floor boundary</strong><small>{activeLayout?.boundary.length ?? 0} points</small></div>
            <div className="fpd-preset-grid">{FLOOR_PRESETS.map((preset) => <button key={preset.value} type="button" onClick={() => choosePreset(preset.value)} disabled={!selectedGroup || Boolean(activeLayout?.boundaryStyle.locked)}><span>{preset.icon}</span>{preset.label}</button>)}</div>
            <div className="fpd-size-pair fpd-floor-size-fields">
              <label className="fpd-field"><span>Floor length · m</span><input type="number" min={1} max={100} step={0.5} value={floorSizeDraft.width} onChange={(event) => setFloorSizeDraft((current) => ({ ...current, width: event.target.value }))} disabled={!selectedGroup} /></label>
              <label className="fpd-field"><span>Floor width · m</span><input type="number" min={1} max={100} step={0.5} value={floorSizeDraft.depth} onChange={(event) => setFloorSizeDraft((current) => ({ ...current, depth: event.target.value }))} disabled={!selectedGroup} /></label>
            </div>
            <button className="fpd-button fpd-button-primary fpd-wide fpd-floor-size-apply" type="button" onClick={applyFloorSize} disabled={!selectedGroup || Boolean(activeLayout?.boundaryStyle.locked && activeLayout.boundary.length >= 3)}>Apply floor size</button>
            <div className="fpd-note fpd-floor-size-note">Applies to the floor boundary; placed tables and drawn objects scale proportionally. Current size: {activeLayout?.floorSizeMeters.width ?? 28} × {activeLayout?.floorSizeMeters.depth ?? 20} m.</div>
            <div className="fpd-tool-grid fpd-boundary-tools">
              <button type="button" className={tool === "boundary-edit" ? "is-active" : ""} aria-pressed={tool === "boundary-edit"} onClick={() => setTool(tool === "boundary-edit" ? "select" : "boundary-edit")} disabled={!activeLayout?.boundary.length || Boolean(activeLayout?.boundaryStyle.locked)}>Edit points</button>
              <button type="button" className={tool === "boundary-add" ? "is-active" : ""} aria-pressed={tool === "boundary-add"} onClick={() => setTool(tool === "boundary-add" ? "select" : "boundary-add")} disabled={!activeLayout?.boundary.length || Boolean(activeLayout?.boundaryStyle.locked)}>＋ Add point</button>
              <button type="button" className={tool === "boundary-draw" ? "is-active" : ""} aria-pressed={tool === "boundary-draw"} onClick={() => { setTool(tool === "boundary-draw" ? "select" : "boundary-draw"); setBoundaryDraft([]); setSelection(null); }} disabled={!selectedGroup || Boolean(activeLayout?.boundaryStyle.locked)}>Draw custom</button>
              <button type="button" onClick={() => { setBoundaryDraft([]); updateLayout((layout) => ({ ...layout, boundary: [] })); setSelection(null); setLoadedGroupKey(""); }} disabled={Boolean(activeLayout?.boundaryStyle.locked)}>Clear boundary</button>
            </div>
            {tool === "boundary-draw" && <div className="fpd-inline-actions"><button className="fpd-button fpd-button-primary" type="button" onClick={finishBoundary} disabled={boundaryDraft.length < 3}>Finish polygon · {boundaryDraft.length}</button><button className="fpd-button" type="button" onClick={() => { setBoundaryDraft([]); setTool("select"); }}>Cancel</button></div>}
            {selectedBoundaryIndex !== null && <div className="fpd-inline-actions"><button className="fpd-button fpd-button-danger" type="button" onClick={removeBoundaryPoint} disabled={Boolean(activeLayout?.boundaryStyle.locked) || (activeLayout?.boundary.length ?? 0) <= 3}>Remove selected point</button></div>}
          </section>
          <section className="fpd-tool-section"><div className="fpd-section-title"><strong>Draw elements</strong><small>Drag on canvas</small></div>
            <div className="fpd-tool-grid fpd-drawing-tools">{TOOLS.filter((item) => !["boundary-edit", "boundary-add", "boundary-draw"].includes(item.value)).map((item) => <button key={item.value} type="button" title={item.help} className={tool === item.value ? "is-active" : ""} aria-pressed={tool === item.value} onClick={() => { setTool(item.value); setSelection(null); }} disabled={!selectedGroup}>{item.icon}<span>{item.label}</span></button>)}</div>
          </section>
          <div className="fpd-phase-note"><strong>Tables stay hidden for now.</strong><span>Design the top-view floor first. Database tables appear only after you choose “Load Floor Tables”.</span></div>
        </aside>

        <section className="fpd-canvas-panel" aria-label="Infinite floor plan canvas">
          <div className="fpd-canvas-toolbar">
            <div className="fpd-canvas-title"><span className="fpd-live-dot" /><strong>{activeLayout?.floorName || selectedGroup?.name || "Choose a database floor"}</strong><small>{activeLayout ? `${activeLayout.floorSizeMeters.width} × ${activeLayout.floorSizeMeters.depth} m · ` : ""}{tablesLoaded ? `${visibleTables.length} placed · ${unassignedRecords.length} unassigned` : "Tables hidden · draw layout first"}</small></div>
            <span className="fpd-mode-pill">{defaultCanvasStageName(pendingTableKey ? "select" : tool)}{pendingTableKey ? " · Tap to place table" : ""}</span>
          </div>
          <div className="fpd-canvas-frame" ref={canvasFrameRef} onDragOver={(event) => { if (tablesLoaded) event.preventDefault(); }} onDrop={handleCanvasDrop}>
            {selectedGroup && activeLayout ? <FloorPlanKonvaCanvas
              width={canvasSize.width}
              height={canvasSize.height}
              layout={activeLayout}
              visibleTables={visibleTables}
              selected={selection}
              tool={pendingTableKey ? "select" : tool}
              gridEnabled={gridEnabled}
              spaceHeld={spaceHeld}
              viewport={activeLayout.viewport}
              pendingTableKey={pendingTableKey}
              boundaryDraft={boundaryDraft}
              onViewportChange={updateViewport}
              onSelect={(value) => setSelection(value)}
              onUpdateBoundaryPoint={updateBoundaryPoint}
              onAddBoundaryPoint={addBoundaryPoint}
              onDrawBoundaryPoint={addBoundaryDraftPoint}
              onCreateDrawing={createDrawing}
              onUpdateElement={updateElement}
              onUpdateTable={updateTable}
              onPlacePendingTable={placePendingTable}
            /> : <div className="fpd-canvas-empty"><span className="fpd-empty-icon">⌂</span><strong>{inventoryLoading ? "Loading existing database floors…" : "Select an existing Floor / TableGroup"}</strong><span>Floors and tables are managed in the database; this screen only designs the layout.</span></div>}
            {selectedPosition && activeLayout && selectedGroup && selection && <div className="fpd-context-bar" style={{ left: barPosition?.left, top: barPosition?.top } as CSSProperties} onMouseDown={(event) => event.stopPropagation()} onTouchStart={(event) => event.stopPropagation()}>
              {selectedTable && <select aria-label="Change table shape" value={selectedTable.shape} onChange={(event) => changeTableShape(event.target.value as TableVisualShape)}>{SHAPES.map((shape) => <option key={shape.value} value={shape.value}>{shape.label}</option>)}</select>}
              <button type="button" onClick={focusLabel} title="Edit the selected label">Tag</button>
              <label className="fpd-context-color" title="Change fill color"><input type="color" value={selectedFill} aria-label="Fill color" onChange={(event) => setObjectStyle("fill", event.target.value)} /><span aria-hidden="true">◧</span></label>
              <button type="button" onClick={() => {
                if (selectedTable) changeSelectedNumber("rotation", selectedTable.rotation + NUDGE_ANGLES);
                else if (selectedDrawing) changeSelectedNumber("rotation", selectedDrawing.rotation + NUDGE_ANGLES);
              }} disabled={!selectedTable && !selectedDrawing} title="Rotate selected object 15 degrees">↻ 15°</button>
              <button type="button" className={selectedLocked ? "is-locked" : ""} onClick={() => setObjectStyle("locked", !selectedLocked)} title={selectedLocked ? "Unlock object" : "Lock object"}>{selectedLocked ? "🔒" : "🔓"}</button>
              <button type="button" className="fpd-context-danger" onClick={() => selectedTable ? unassignTable() : boundarySelected && selectedBoundaryIndex !== null ? removeBoundaryPoint() : deleteSelectedElement()} disabled={boundarySelected && Boolean(activeLayout?.boundaryStyle.locked)} title={selectedTable ? "Unassign this existing database table" : boundarySelected ? selectedBoundaryIndex === null ? "Clear floor boundary" : "Remove boundary point" : "Delete selected drawing element"}>{selectedTable ? "Unassign" : boundarySelected ? selectedBoundaryIndex === null ? "Clear floor" : "Remove point" : "Delete"}</button>
            </div>}
            {selectedGroup && activeLayout?.boundary.length === 0 && tool !== "boundary-draw" && <div className="fpd-empty-canvas-hint"><strong>Start with a floor shape</strong><span>Choose Rectangle, L-Shape, U-Shape or Draw custom. Then pan and zoom freely across the canvas.</span></div>}
          </div>
          <div className="fpd-canvas-foot"><span>{tool === "select" ? "Mouse: drag blank canvas · Space / middle-click: pan · Wheel: zoom · Touch: two-finger pan and pinch" : TOOLS.find((item) => item.value === tool)?.help ?? "Edit the selected floor element"}</span><span>{activeLayout?.boundary.length ?? 0} boundary points · {activeLayout?.elements.length ?? 0} drawn elements</span></div>
        </section>

        <aside className={`fpd-inspector-panel ${showInspector ? "is-open" : "is-collapsed"}`} aria-label="Selected object inspector" aria-hidden={!showInspector}>
          <div className="fpd-panel-heading"><div><span className="fpd-eyebrow">DETAILS</span><h2>{selectedTable ? `Table ${selectedTable.tableNo}` : selectedElement?.label || (selectedElement ? "Drawing element" : boundarySelected ? "Floor boundary" : "Inspector")}</h2></div><button type="button" className="fpd-mobile-close" onClick={() => setShowInspector(false)} aria-label="Close inspector">×</button></div>
          <div className="fpd-inspector-scroll">
            {selectedTable ? <>
              <div className="fpd-info-card"><strong>{selectedTable.tableNo}</strong><span>{selectedGroup?.name}</span><small>{selectedTable.tableGroup || selectedGroup?.groupId}</small></div>
              <label className="fpd-field"><span>Database table number · read-only</span><input readOnly value={selectedTable.tableNo} /></label>
              <label className="fpd-field"><span>Seating capacity · locked to database</span><input readOnly value={selectedTable.seatingCapacity === null ? "Not recorded" : `${selectedTable.seatingCapacity} seats`} /><small>No chair count control is available here.</small></label>
              <label className="fpd-field"><span>Custom tag / label</span><input ref={labelInputRef} maxLength={80} value={selectedTable.label} onChange={(event) => setObjectStyle("label", event.target.value)} placeholder={`Default: ${selectedTable.tableNo}`} /></label>
              <div className="fpd-control-card"><div className="fpd-section-title"><strong>Table shape</strong><small>Visual only</small></div><div className="fpd-shape-picker">{SHAPES.map((shape) => <button key={shape.value} className={selectedTable.shape === shape.value ? "is-active" : ""} type="button" aria-pressed={selectedTable.shape === shape.value} onClick={() => changeTableShape(shape.value)}>{shape.label}</button>)}</div></div>
              <label className="fpd-range"><span>Width <b>{Math.round(selectedTable.width)} px</b></span><input type="range" min={56} max={1000} step={2} value={selectedTable.width} onChange={(event) => changeSelectedNumber("width", Number(event.target.value))} /></label>
              <label className="fpd-range"><span>Height <b>{Math.round(selectedTable.height)} px</b></span><input type="range" min={56} max={1000} step={2} value={selectedTable.height} onChange={(event) => changeSelectedNumber("height", Number(event.target.value))} /></label>
              <label className="fpd-range"><span>Rotation <b>{Math.round(selectedTable.rotation)}°</b></span><input type="range" min={0} max={359} step={1} value={Math.round(selectedTable.rotation)} onChange={(event) => changeSelectedNumber("rotation", Number(event.target.value))} /></label>
              <div className="fpd-color-row"><label><span>Fill</span><input type="color" value={selectedTable.fill} onChange={(event) => setObjectStyle("fill", event.target.value)} /></label><label><span>Outline</span><input type="color" value={selectedTable.stroke} onChange={(event) => setObjectStyle("stroke", event.target.value)} /></label></div>
              <label className="fpd-range"><span>Opacity <b>{Math.round(selectedTable.opacity * 100)}%</b></span><input type="range" min={5} max={100} value={Math.round(selectedTable.opacity * 100)} onChange={(event) => setObjectStyle("opacity", Number(event.target.value) / 100)} /></label>
              <button className="fpd-button fpd-button-danger fpd-wide" type="button" onClick={unassignTable}>Unassign table to tray</button>
              <div className="fpd-note">Chairs are generated from database seating_capacity. Drag an individual chair to position it around the table; the number of chairs cannot be changed here.</div>
            </> : selectedElement ? <>
              <div className="fpd-info-card"><strong>{TOOLS.find((item) => item.value === selectedElement.kind)?.label ?? selectedElement.kind}</strong><span>Custom floor element</span></div>
              <label className="fpd-field"><span>Tag / label</span><input ref={labelInputRef} maxLength={80} value={selectedElement.label} onChange={(event) => setObjectStyle("label", event.target.value)} placeholder="Add a custom label" /></label>
              <div className="fpd-color-row"><label><span>Fill</span><input type="color" value={selectedElement.fill} onChange={(event) => setObjectStyle("fill", event.target.value)} /></label><label><span>Stroke</span><input type="color" value={selectedElement.stroke} onChange={(event) => setObjectStyle("stroke", event.target.value)} /></label></div>
              <label className="fpd-range"><span>Opacity <b>{Math.round(selectedElement.opacity * 100)}%</b></span><input type="range" min={5} max={100} value={Math.round(selectedElement.opacity * 100)} onChange={(event) => setObjectStyle("opacity", Number(event.target.value) / 100)} /></label>
              <label className="fpd-range"><span>Stroke width <b>{Math.round(selectedElement.strokeWidth)} px</b></span><input type="range" min={1} max={48} value={selectedElement.strokeWidth} onChange={(event) => updateElement(selectedElement.id, { strokeWidth: Number(event.target.value) })} /></label>
              <label className="fpd-range"><span>Rotation <b>{Math.round(selectedElement.rotation)}°</b></span><input type="range" min={0} max={359} value={Math.round(selectedElement.rotation)} onChange={(event) => changeSelectedNumber("rotation", Number(event.target.value))} /></label>
              <div className="fpd-size-pair"><label className="fpd-field"><span>Width</span><input type="number" min={4} max={3000} value={Math.round(selectedElement.width)} onChange={(event) => changeSelectedNumber("width", Number(event.target.value))} /></label><label className="fpd-field"><span>Height</span><input type="number" min={4} max={3000} value={Math.round(selectedElement.height)} onChange={(event) => changeSelectedNumber("height", Number(event.target.value))} /></label></div>
              <button className="fpd-button fpd-wide" type="button" onClick={() => setObjectStyle("locked", !selectedElement.locked)}>{selectedElement.locked ? "Unlock element" : "Lock element"}</button>
              <button className="fpd-button fpd-button-danger fpd-wide" type="button" onClick={deleteSelectedElement}>Delete drawing element</button>
            </> : boundarySelected && activeLayout ? <>
              <div className="fpd-info-card"><strong>{selectedBoundaryIndex === null ? "Floor outline" : `Vertex ${selectedBoundaryIndex + 1}`}</strong><span>{activeLayout.boundary.length} polygon points · {activeLayout.floorName}</span></div>
              <label className="fpd-field"><span>Boundary tag</span><input ref={labelInputRef} maxLength={80} value={activeLayout.boundaryStyle.label} onChange={(event) => setObjectStyle("label", event.target.value)} placeholder="Dining area / main floor" /></label>
              <div className="fpd-color-row"><label><span>Floor fill</span><input type="color" value={activeLayout.boundaryStyle.fill} onChange={(event) => setObjectStyle("fill", event.target.value)} /></label><label><span>Boundary line</span><input type="color" value={activeLayout.boundaryStyle.stroke} onChange={(event) => setObjectStyle("stroke", event.target.value)} /></label></div>
              <label className="fpd-range"><span>Fill opacity <b>{Math.round(activeLayout.boundaryStyle.opacity * 100)}%</b></span><input type="range" min={5} max={100} value={Math.round(activeLayout.boundaryStyle.opacity * 100)} onChange={(event) => setObjectStyle("opacity", Number(event.target.value) / 100)} /></label>
              <button className="fpd-button fpd-wide" type="button" onClick={() => setObjectStyle("locked", !activeLayout.boundaryStyle.locked)}>{activeLayout.boundaryStyle.locked ? "Unlock boundary" : "Lock boundary"}</button>
              {selectedBoundaryIndex !== null && <button className="fpd-button fpd-button-danger fpd-wide" type="button" onClick={removeBoundaryPoint} disabled={activeLayout.boundaryStyle.locked || activeLayout.boundary.length <= 3}>Remove vertex</button>}
            </> : <>
              <div className="fpd-info-card"><strong>{selectedGroup?.name ?? "No database floor selected"}</strong><span>{selectedGroup ? `${floorRecords.length} existing tables` : "Choose a floor to start"}</span><small>{tablesLoaded ? `${visibleTables.length} placed · ${unassignedRecords.length} unassigned` : "Tables are hidden until you load them"}</small></div>
              {activeLayout && <>
                <label className="fpd-field"><span>Floor display label</span><input value={activeLayout.floorName} maxLength={80} onChange={(event) => updateFloorName(event.target.value)} /></label>
                <div className="fpd-stat-grid"><div><strong>{activeLayout.boundary.length}</strong><span>boundary points</span></div><div><strong>{activeLayout.elements.length}</strong><span>drawn elements</span></div><div><strong>{visibleTables.length}</strong><span>placed tables</span></div><div><strong>{unassignedRecords.length}</strong><span>unassigned</span></div></div>
              </>}
              {inventoryError && <div className="fpd-alert fpd-alert-compact">{inventoryError}</div>}
            </>}
          </div>
        </aside>
      </main>

      <section className={`fpd-table-dock ${tablesLoaded ? "is-loaded" : "is-unloaded"}`} aria-label="Existing database tables for selected floor">
        <header className="fpd-dock-head"><div><span className="fpd-eyebrow">PHASE 2 · PLACE TABLES</span><strong>{tablesLoaded ? `Unassigned tables · ${selectedGroup?.name ?? ""}` : "Database tables are hidden"}</strong><small>{tablesLoaded ? "Drag a table onto the floor, or tap it then tap a canvas position." : "Finish the floor boundary, then load the selected TableGroup."}</small></div>
          <div className="fpd-dock-actions"><span className="fpd-dock-count">{tablesLoaded ? `${unassignedRecords.length} unassigned` : `${floorRecords.length} in selected group`}</span>{!tablesLoaded && <button className="fpd-button fpd-button-primary" type="button" onClick={loadFloorTables} disabled={!selectedGroup || !activeLayout || activeLayout.boundary.length < 3}>Load Floor Tables</button>}{tablesLoaded && <button className="fpd-button" type="button" onClick={() => { setLoadedGroupKey(""); setPendingTableKey(null); setSelection(null); }}>Hide tables</button>}</div>
        </header>
        <div className="fpd-dock-scroll">
          {!tablesLoaded ? <div className="fpd-dock-placeholder"><span aria-hidden="true">▦</span><span>Tables are intentionally not shown during floor drawing.</span></div>
            : inventoryLoading ? <div className="fpd-dock-placeholder">Loading selected database TableGroup…</div>
              : !floorRecords.length ? <div className="fpd-dock-placeholder">No existing tables belong to this TableGroup.</div>
                : !unassignedRecords.length ? <div className="fpd-dock-placeholder">All {floorRecords.length} database tables are placed. Use the inspector to unassign a table.</div>
                  : unassignedRecords.map((record) => {
                    const key = tableRecordKey(record);
                    const selectedCard = pendingTableKey === key;
                    return <button key={key} className={`fpd-table-card ${selectedCard ? "is-selected" : ""}`} type="button" draggable onClick={() => { setPendingTableKey(selectedCard ? null : key); setSelection(null); setTool("select"); }} onDragStart={(event) => handleTrayDragStart(event, record)} title={`${record.tableNo} · ${record.seatingCapacity ?? "Capacity not recorded"} seats · ${record.groupName || record.tableGroup}`}>
                      <span className="fpd-table-card-icon" aria-hidden="true">◉</span><span className="fpd-table-card-copy"><strong>{record.tableNo}</strong><small>{record.seatingCapacity === null ? "Capacity not recorded" : `${record.seatingCapacity} seats`}</small></span><span className="fpd-place-label">{selectedCard ? "Tap floor" : "Place"}</span>
                    </button>;
                  })}
        </div>
      </section>

      <footer className="fpd-footer"><span><strong>{activeLayout?.floorName ?? "No floor selected"}</strong> · {activeLayout?.boundary.length ?? 0} boundary points · {activeLayout?.elements.length ?? 0} elements</span><span>{tablesLoaded ? `${visibleTables.length}/${floorRecords.length} tables placed` : "Phase 1: floor layout before tables"}</span></footer>
      {toast && <div className="fpd-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}
