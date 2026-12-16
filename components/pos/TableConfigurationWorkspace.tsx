"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  getPosTableConfigurationDataAction,
  type PosTableConfigurationData,
  type PosTableConfigurationRecord,
} from "@/app/actions/posTableConfiguration";

type TableShape = "round" | "square" | "rect" | "long";
type OutlineShape = "rectangle" | "square" | "l" | "u" | "wide" | "custom";
type PresetOutline = Exclude<OutlineShape, "custom">;
type BoundaryMode = "idle" | "edit" | "add" | "draw";
type Point = { x: number; y: number };
type TablePlacement = {
  tableNo: string;
  tableGroup: string;
  x: number;
  y: number;
  shape: TableShape;
};
type FloorArea = {
  id: string;
  name: string;
  outline: OutlineShape;
  boundary: Point[];
  tables: TablePlacement[];
};
type InventoryGroupView = { key: string; name: string; records: PosTableConfigurationRecord[] };
type PointerOperation =
  | { kind: "table"; pointerId: number; areaId: string; key: string; offsetX: number; offsetY: number; start: Point; moved: boolean }
  | { kind: "boundary"; pointerId: number; areaId: string; index: number; start: Point; moved: boolean };

const STORAGE_KEY = "table-configuration-layout";
const TABLE_RECORD_TRANSFER_TYPE = "application/x-pos-table-record";
const STAGE_WIDTH = 960;
const STAGE_HEIGHT = 560;
const INITIAL_AREA_ID = "area-main-dining-room";
const INITIAL_AREA_NAME = "Main dining room";
const OUTLINE_PRESETS: Record<PresetOutline, Point[]> = {
  rectangle: [{ x: 8, y: 10 }, { x: 92, y: 10 }, { x: 92, y: 90 }, { x: 8, y: 90 }],
  square: [{ x: 25, y: 7 }, { x: 75, y: 7 }, { x: 75, y: 93 }, { x: 25, y: 93 }],
  l: [{ x: 8, y: 9 }, { x: 92, y: 9 }, { x: 92, y: 48 }, { x: 66, y: 48 }, { x: 66, y: 91 }, { x: 8, y: 91 }],
  u: [{ x: 8, y: 9 }, { x: 92, y: 9 }, { x: 92, y: 91 }, { x: 70, y: 91 }, { x: 70, y: 39 }, { x: 30, y: 39 }, { x: 30, y: 91 }, { x: 8, y: 91 }],
  wide: [{ x: 5, y: 18 }, { x: 95, y: 18 }, { x: 95, y: 82 }, { x: 5, y: 82 }],
};
const OUTLINE_LABELS: Record<OutlineShape, string> = {
  rectangle: "Rectangle",
  square: "Square",
  l: "L-shaped",
  u: "U-shaped",
  wide: "Wide room",
  custom: "Custom floor",
};
const TABLE_SHAPES: { value: TableShape; label: string }[] = [
  { value: "round", label: "Round" },
  { value: "square", label: "Square" },
  { value: "rect", label: "Rectangle" },
  { value: "long", label: "Long table" },
];
const TABLE_GEOMETRY: Record<TableShape, { width: number; height: number }> = {
  round: { width: 82, height: 82 },
  square: { width: 82, height: 82 },
  rect: { width: 112, height: 74 },
  long: { width: 142, height: 68 },
};

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const copyPoints = (points: Point[]) => points.map((point) => ({ x: point.x, y: point.y }));
const createInitialArea = (): FloorArea => ({
  id: INITIAL_AREA_ID,
  name: INITIAL_AREA_NAME,
  outline: "rectangle",
  boundary: copyPoints(OUTLINE_PRESETS.rectangle),
  tables: [],
});

function tableRecordKey(record: Pick<PosTableConfigurationRecord, "tableNo" | "tableGroup"> | Pick<TablePlacement, "tableNo" | "tableGroup">) {
  return JSON.stringify([record.tableGroup.trim().toUpperCase(), record.tableNo.trim().toUpperCase()]);
}

function inventoryGroupKey(record: Pick<PosTableConfigurationRecord, "groupId" | "tableGroup">) {
  return record.groupId.trim()
    ? `id:${record.groupId.trim().toUpperCase()}`
    : record.tableGroup.trim()
      ? `raw:${record.tableGroup.trim().toUpperCase()}`
      : "ungrouped";
}

function tableShapeForCapacity(capacity: number | null): TableShape {
  if (capacity !== null && capacity >= 8) return "long";
  if (capacity !== null && capacity >= 5) return "rect";
  if (capacity === 4) return "square";
  return "round";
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

function tableFootprintInside(point: Point, shape: TableShape, boundary: Point[]) {
  const size = TABLE_GEOMETRY[shape];
  const halfX = (size.width / 2 + 8) / STAGE_WIDTH * 100;
  const halfY = (size.height / 2 + 8) / STAGE_HEIGHT * 100;
  return [
    { x: point.x - halfX, y: point.y - halfY }, { x: point.x, y: point.y - halfY }, { x: point.x + halfX, y: point.y - halfY },
    { x: point.x - halfX, y: point.y }, { x: point.x, y: point.y }, { x: point.x + halfX, y: point.y },
    { x: point.x - halfX, y: point.y + halfY }, { x: point.x, y: point.y + halfY }, { x: point.x + halfX, y: point.y + halfY },
  ].every((sample) => pointInPolygon(sample, boundary));
}

function tableOverlapScore(point: Point, shape: TableShape, occupied: TablePlacement[]) {
  const size = TABLE_GEOMETRY[shape];
  return occupied.reduce((score, other) => {
    const otherSize = TABLE_GEOMETRY[other.shape];
    const overlapX = (size.width + otherSize.width) / 2 + 18 - Math.abs(point.x - other.x) * STAGE_WIDTH / 100;
    const overlapY = (size.height + otherSize.height) / 2 + 18 - Math.abs(point.y - other.y) * STAGE_HEIGHT / 100;
    return score + (overlapX > 0 && overlapY > 0 ? overlapX * overlapY : 0);
  }, 0);
}

function createBulkPlacements(records: PosTableConfigurationRecord[], boundary: Point[], existing: TablePlacement[]) {
  if (!records.length) return { placements: [] as TablePlacement[], crowdedCount: 0 };
  const maxWidth = Math.max(...records.map((record) => TABLE_GEOMETRY[tableShapeForCapacity(record.seatingCapacity)].width));
  const maxHeight = Math.max(...records.map((record) => TABLE_GEOMETRY[tableShapeForCapacity(record.seatingCapacity)].height));
  const minX = Math.min(...boundary.map((point) => point.x));
  const maxX = Math.max(...boundary.map((point) => point.x));
  const minY = Math.min(...boundary.map((point) => point.y));
  const maxY = Math.max(...boundary.map((point) => point.y));
  const padX = (maxWidth / 2 + 18) / STAGE_WIDTH * 100;
  const padY = (maxHeight / 2 + 18) / STAGE_HEIGHT * 100;
  const stepX = (maxWidth + 34) / STAGE_WIDTH * 100;
  const stepY = (maxHeight + 34) / STAGE_HEIGHT * 100;
  const grid = (xStart: number, xEnd: number, yStart: number, yEnd: number, xStep: number, yStep: number) => {
    const points: Point[] = [];
    for (let y = yStart; y <= yEnd + 0.01; y += yStep) {
      for (let x = xStart; x <= xEnd + 0.01; x += xStep) {
        const point = { x, y };
        if (pointInPolygon(point, boundary)) points.push(point);
      }
    }
    return points;
  };
  const primary = grid(minX + padX, maxX - padX, minY + padY, maxY - padY, stepX, stepY);
  const dense = grid(Math.max(2, minX + 2), Math.min(98, maxX - 2), Math.max(2, minY + 2), Math.min(98, maxY - 2), Math.max(5.5, stepX * 0.55), Math.max(7, stepY * 0.55));
  const fallback = dense.length ? dense : [{ x: 50, y: 50 }];
  const occupied = [...existing];
  const placements: TablePlacement[] = [];
  let crowdedCount = 0;

  for (const record of records) {
    const shape = tableShapeForCapacity(record.seatingCapacity);
    const available = primary.find((point) => tableFootprintInside(point, shape, boundary) && tableOverlapScore(point, shape, occupied) === 0);
    let point = available;
    if (!point) {
      point = fallback.reduce((best, candidate) => tableOverlapScore(candidate, shape, occupied) < tableOverlapScore(best, shape, occupied) ? candidate : best, fallback[0]);
      crowdedCount += 1;
    }
    const placement: TablePlacement = {
      tableNo: record.tableNo,
      tableGroup: record.tableGroup,
      x: clamp(point.x),
      y: clamp(point.y),
      shape,
    };
    placements.push(placement);
    occupied.push(placement);
  }
  return { placements, crowdedCount };
}

function normalizeOutline(value: unknown): OutlineShape {
  if (value === "rectangle" || value === "room") return "rectangle";
  if (value === "square" || value === "l" || value === "u" || value === "wide" || value === "custom") return value;
  return "rectangle";
}

function normalizeBoundary(value: unknown, outline: OutlineShape): Point[] {
  const points = Array.isArray(value)
    ? value.flatMap((rawPoint) => {
        if (!rawPoint || typeof rawPoint !== "object") return [];
        const point = rawPoint as Record<string, unknown>;
        if (typeof point.x !== "number" || !Number.isFinite(point.x) || typeof point.y !== "number" || !Number.isFinite(point.y)) return [];
        return [{ x: clamp(point.x), y: clamp(point.y) }];
      })
    : [];
  if (points.length >= 3) return points;
  return copyPoints(OUTLINE_PRESETS[outline === "custom" ? "rectangle" : outline]);
}

/** Reads both the current layout format and the earlier editor's area/items format. */
function normalizeSavedAreas(value: unknown): FloorArea[] | null {
  if (!Array.isArray(value)) return null;
  const seenTables = new Set<string>();
  const areas = value.flatMap((rawArea, areaIndex) => {
    if (!rawArea || typeof rawArea !== "object") return [];
    const source = rawArea as Record<string, unknown>;
    const outline = normalizeOutline(source.outline);
    const rawTables = Array.isArray(source.tables)
      ? source.tables
      : Array.isArray(source.items)
        ? source.items
        : [];
    const tables = rawTables.flatMap((rawTable) => {
      if (!rawTable || typeof rawTable !== "object") return [];
      const table = rawTable as Record<string, unknown>;
      if (typeof table.kind === "string" && table.kind !== "table") return [];
      const tableNo = String(table.tableNo ?? table.name ?? "").trim().slice(0, 60);
      if (!tableNo) return [];
      const tableGroup = String(table.tableGroup ?? "").trim().slice(0, 80);
      const key = tableRecordKey({ tableNo, tableGroup });
      if (seenTables.has(key)) return [];
      seenTables.add(key);
      const x = typeof table.x === "number" && Number.isFinite(table.x) ? clamp(table.x) : 50;
      const y = typeof table.y === "number" && Number.isFinite(table.y) ? clamp(table.y) : 50;
      const shape: TableShape = table.shape === "square" || table.shape === "rect" || table.shape === "long" ? table.shape : "round";
      return [{ tableNo, tableGroup, x, y, shape } satisfies TablePlacement];
    });
    const name = typeof source.name === "string" && source.name.trim()
      ? source.name.trim().slice(0, 60)
      : `Floor ${areaIndex + 1}`;
    const id = typeof source.id === "string" && source.id ? source.id : `loaded-area-${areaIndex}`;
    return [{ id, name, outline, boundary: normalizeBoundary(source.boundary, outline), tables } satisfies FloorArea];
  });
  return areas.length ? areas : null;
}

function boundaryPointText(points: Point[]) {
  return points.map((point) => `${point.x},${point.y}`).join(" ");
}

export default function TableConfigurationWorkspace() {
  const router = useRouter();
  const [areas, setAreas] = useState<FloorArea[]>([createInitialArea()]);
  const [activeAreaId, setActiveAreaId] = useState(INITIAL_AREA_ID);
  const [tableData, setTableData] = useState<PosTableConfigurationData | null>(null);
  const [tableInventoryLoading, setTableInventoryLoading] = useState(true);
  const [tableInventoryError, setTableInventoryError] = useState("");
  const [activeRecordKey, setActiveRecordKey] = useState<string | null>(null);
  const [selectedTableKey, setSelectedTableKey] = useState<string | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = useState("");
  const [search, setSearch] = useState("");
  const [gridEnabled, setGridEnabled] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [boundaryMode, setBoundaryMode] = useState<BoundaryMode>("edit");
  const [boundaryDraft, setBoundaryDraft] = useState<Point[]>([]);
  const [selectedBoundaryPoint, setSelectedBoundaryPoint] = useState<number | null>(0);
  const [dirty, setDirty] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [saveMessage, setSaveMessage] = useState("No layout saved on this device yet");
  const [toast, setToast] = useState("");
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointerOperationRef = useRef<PointerOperation | null>(null);
  const ignoreNextClickRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const activeArea = areas.find((area) => area.id === activeAreaId) ?? areas[0] ?? createInitialArea();
  const liveRecords = useMemo(() => tableData?.tables ?? [], [tableData]);
  const recordByKey = useMemo(() => new Map(liveRecords.map((record) => [tableRecordKey(record), record])), [liveRecords]);
  const selectedPlacement = selectedTableKey
    ? activeArea.tables.find((placement) => tableRecordKey(placement) === selectedTableKey) ?? null
    : null;
  const selectedRecord = selectedPlacement ? recordByKey.get(tableRecordKey(selectedPlacement)) ?? null : null;

  const inventoryGroups = useMemo<InventoryGroupView[]>(() => {
    const groups = new Map<string, InventoryGroupView>();
    for (const record of liveRecords) {
      const key = inventoryGroupKey(record);
      const name = record.groupName || record.tableGroup || "Ungrouped";
      const group = groups.get(key) ?? { key, name, records: [] };
      group.records.push(record);
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => {
      if (a.key === "ungrouped") return 1;
      if (b.key === "ungrouped") return -1;
      return a.name.localeCompare(b.name);
    });
  }, [liveRecords]);

  const placedRecords = useMemo(() => {
    const placed = new Map<string, string>();
    for (const area of areas) {
      for (const table of area.tables) {
        const key = tableRecordKey(table);
        if (recordByKey.has(key) && !placed.has(key)) placed.set(key, area.name || "Untitled floor");
      }
    }
    return placed;
  }, [areas, recordByKey]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inventoryGroups.filter((group) => !selectedGroupKey || group.key === selectedGroupKey).map((group) => ({
      ...group,
      records: group.records.filter((record) => !query || [
        record.tableNo,
        record.tableGroup,
        record.groupName,
        record.seatingCapacity == null ? "" : String(record.seatingCapacity),
      ].join(" ").toLowerCase().includes(query)),
    })).filter((group) => group.records.length > 0);
  }, [inventoryGroups, search, selectedGroupKey]);
  const visibleRecordCount = filteredGroups.reduce((count, group) => count + group.records.length, 0);
  const selectedGroup = inventoryGroups.find((group) => group.key === selectedGroupKey) ?? null;
  const selectedGroupUnplaced = selectedGroup?.records.filter((record) => !placedRecords.has(tableRecordKey(record))) ?? [];
  const stalePlacementCount = tableData
    ? areas.reduce((count, area) => count + area.tables.filter((table) => !recordByKey.has(tableRecordKey(table))).length, 0)
    : 0;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = normalizeSavedAreas(JSON.parse(saved));
          if (parsed) {
            setAreas(parsed);
            setActiveAreaId(parsed[0].id);
            setSaveMessage("Saved on this device");
          }
        }
      } catch {
        setSaveMessage("Browser storage is unavailable");
      } finally {
        setStorageReady(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const applyInventoryResult = useCallback((result: Awaited<ReturnType<typeof getPosTableConfigurationDataAction>>) => {
    if (!result.success || !result.data) {
      setTableInventoryError(result.error || "Unable to load live POS table records.");
      return;
    }
    const availableKeys = new Set(result.data.tables.map(tableRecordKey));
    const availableGroupKeys = new Set(result.data.tables.map(inventoryGroupKey));
    setActiveRecordKey((current) => current && !availableKeys.has(current) ? null : current);
    setSelectedGroupKey((current) => current && !availableGroupKeys.has(current) ? "" : current);
    setTableData(result.data);
    setTableInventoryError("");
  }, []);

  const fetchTableInventory = useCallback(() => getPosTableConfigurationDataAction(), []);

  useEffect(() => {
    let cancelled = false;
    fetchTableInventory()
      .then((result) => { if (!cancelled) applyInventoryResult(result); })
      .catch(() => { if (!cancelled) setTableInventoryError("Unable to load live POS table records. Please try again."); })
      .finally(() => { if (!cancelled) setTableInventoryLoading(false); });
    return () => { cancelled = true; };
  }, [applyInventoryResult, fetchTableInventory]);

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 2300);
  }, []);

  const markDirty = useCallback(() => {
    setDirty(true);
    setSaveMessage("Unsaved changes");
  }, []);

  const updateArea = useCallback((areaId: string, updater: (area: FloorArea) => FloorArea) => {
    setAreas((current) => current.map((area) => area.id === areaId ? updater(area) : area));
    markDirty();
  }, [markDirty]);

  const getStagePoint = (clientX: number, clientY: number): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 50, y: 50 };
    return {
      x: clamp(((clientX - rect.left) / rect.width) * 100),
      y: clamp(((clientY - rect.top) / rect.height) * 100),
    };
  };

  const snapPoint = (point: Point): Point => snapEnabled
    ? { x: clamp(Math.round(point.x / 2) * 2), y: clamp(Math.round(point.y / 2) * 2) }
    : point;

  const refreshTableInventory = async () => {
    setTableInventoryLoading(true);
    setTableInventoryError("");
    try {
      applyInventoryResult(await fetchTableInventory());
    } catch {
      setTableInventoryError("Unable to load live POS table records. Please try again.");
    } finally {
      setTableInventoryLoading(false);
    }
  };

  const selectArea = (event: ChangeEvent<HTMLSelectElement>) => {
    const areaId = event.target.value;
    setActiveAreaId(areaId);
    setActiveRecordKey(null);
    setSelectedTableKey(null);
    setBoundaryMode("edit");
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(0);
  };

  const handleAreaName = (event: ChangeEvent<HTMLInputElement>) => {
    const name = event.target.value.slice(0, 60);
    updateArea(activeArea.id, (area) => ({ ...area, name }));
  };

  const chooseOutline = (outline: PresetOutline) => {
    updateArea(activeArea.id, (area) => ({
      ...area,
      outline,
      boundary: copyPoints(OUTLINE_PRESETS[outline]),
    }));
    setBoundaryMode("edit");
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(0);
    setSelectedTableKey(null);
    setActiveRecordKey(null);
  };

  const toggleBoundaryEditing = () => {
    setSelectedTableKey(null);
    setActiveRecordKey(null);
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(null);
    setBoundaryMode((current) => current === "edit" ? "idle" : "edit");
  };

  const startAddingBoundaryPoint = () => {
    setSelectedTableKey(null);
    setActiveRecordKey(null);
    setSelectedBoundaryPoint(null);
    setBoundaryMode("add");
    notify("Click close to the room outline to add a point.");
  };

  const beginCustomOutline = () => {
    setSelectedTableKey(null);
    setActiveRecordKey(null);
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(null);
    setBoundaryMode("draw");
    notify("Click three or more connected points around the room, then finish the outline.");
  };

  const finishCustomOutline = () => {
    if (boundaryDraft.length < 3) {
      notify("Add at least three points before finishing the outline.");
      return;
    }
    const boundary = copyPoints(boundaryDraft);
    updateArea(activeArea.id, (area) => ({ ...area, outline: "custom", boundary }));
    setBoundaryMode("edit");
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(0);
    notify("Custom room outline created. Drag its points to refine it.");
  };

  const cancelCustomOutline = () => {
    setBoundaryMode("edit");
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(null);
  };

  const nearestBoundaryEdge = (point: Point) => {
    let best = { distance: Number.POSITIVE_INFINITY, index: 0, x: point.x, y: point.y };
    for (let index = 0; index < activeArea.boundary.length; index += 1) {
      const start = activeArea.boundary[index];
      const end = activeArea.boundary[(index + 1) % activeArea.boundary.length];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const lengthSquared = dx * dx + dy * dy || 1;
      const ratio = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1);
      const x = start.x + ratio * dx;
      const y = start.y + ratio * dy;
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < best.distance) best = { distance, index, x, y };
    }
    return best;
  };

  const insertBoundaryPoint = (point: Point) => {
    const nearest = nearestBoundaryEdge(point);
    if (nearest.distance > 8) {
      notify("Click closer to a room edge to add a boundary point.");
      return;
    }
    const boundary = copyPoints(activeArea.boundary);
    boundary.splice(nearest.index + 1, 0, { x: nearest.x, y: nearest.y });
    updateArea(activeArea.id, (area) => ({ ...area, outline: "custom", boundary }));
    setBoundaryMode("edit");
    setSelectedBoundaryPoint(nearest.index + 1);
    notify("Boundary point added. Drag it to adjust the floor.");
  };

  const removeBoundaryPoint = () => {
    if (selectedBoundaryPoint === null || activeArea.boundary.length <= 3) return;
    const boundary = activeArea.boundary.filter((_, index) => index !== selectedBoundaryPoint);
    updateArea(activeArea.id, (area) => ({ ...area, outline: "custom", boundary }));
    setSelectedBoundaryPoint(Math.min(selectedBoundaryPoint, boundary.length - 1));
  };

  const addSelectedGroupToFloor = () => {
    if (!selectedGroup) {
      notify("Choose a POS table group first.");
      return;
    }
    if (!selectedGroupUnplaced.length) {
      notify("All tables from this group are already placed on a floor.");
      return;
    }
    const { placements, crowdedCount } = createBulkPlacements(selectedGroupUnplaced, activeArea.boundary, activeArea.tables);
    updateArea(activeArea.id, (area) => ({ ...area, tables: [...area.tables, ...placements] }));
    setActiveRecordKey(null);
    setSelectedTableKey(null);
    setBoundaryMode("idle");
    setSelectedBoundaryPoint(null);
    const summary = `Added ${placements.length} existing table${placements.length === 1 ? "" : "s"} from ${selectedGroup.name} to ${activeArea.name || "this floor"}.`;
    notify(crowdedCount ? `${summary} ${crowdedCount} may need manual spacing.` : summary);
  };

  const addTableToFloor = (record: PosTableConfigurationRecord, point: Point) => {
    const key = tableRecordKey(record);
    const alreadyPlaced = placedRecords.get(key);
    if (alreadyPlaced) {
      notify(`${record.tableNo} is already placed in ${alreadyPlaced}.`);
      setActiveRecordKey(null);
      return;
    }
    const position = snapPoint(point);
    const shape = tableShapeForCapacity(record.seatingCapacity);
    const placement: TablePlacement = {
      tableNo: record.tableNo,
      tableGroup: record.tableGroup,
      x: position.x,
      y: position.y,
      shape,
    };
    updateArea(activeArea.id, (area) => ({ ...area, tables: [...area.tables, placement] }));
    setSelectedTableKey(key);
    setActiveRecordKey(null);
    setBoundaryMode("idle");
    setSelectedBoundaryPoint(null);
    notify(`${record.tableNo} placed. The POS table record was not changed.`);
  };

  const selectTableRecord = (record: PosTableConfigurationRecord) => {
    const key = tableRecordKey(record);
    const placedArea = placedRecords.get(key);
    if (placedArea) {
      notify(`${record.tableNo} is already placed in ${placedArea}.`);
      return;
    }
    setSelectedTableKey(null);
    setBoundaryMode("idle");
    setBoundaryDraft([]);
    setSelectedBoundaryPoint(null);
    if (activeRecordKey === key) {
      setActiveRecordKey(null);
      return;
    }
    setActiveRecordKey(key);
    notify(`Selected ${record.tableNo}. Click the floor or drag the table onto it.`);
  };

  const handleStageClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    const target = event.target as Element;
    if (target.closest(".tc-table-item, .tc-boundary-vertex, .tc-outline-button, .tc-control-button")) return;
    const point = snapPoint(getStagePoint(event.clientX, event.clientY));
    if (boundaryMode === "draw") {
      setBoundaryDraft((current) => [...current, point]);
      return;
    }
    if (boundaryMode === "add") {
      insertBoundaryPoint(point);
      return;
    }
    if (activeRecordKey) {
      const record = recordByKey.get(activeRecordKey);
      if (record) addTableToFloor(record, point);
      else notify("That POS table is no longer in the live inventory. Refresh the table list.");
      return;
    }
    setSelectedTableKey(null);
  };

  const handleStageDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (Array.from(event.dataTransfer.types).includes(TABLE_RECORD_TRANSFER_TYPE)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  };

  const handleStageDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    const key = event.dataTransfer.getData(TABLE_RECORD_TRANSFER_TYPE) || event.dataTransfer.getData("text/plain");
    const record = recordByKey.get(key);
    if (!record) return;
    event.preventDefault();
    addTableToFloor(record, snapPoint(getStagePoint(event.clientX, event.clientY)));
  };

  const beginTablePointer = (event: ReactPointerEvent<HTMLDivElement>, placement: TablePlacement) => {
    if (boundaryMode === "draw" || boundaryMode === "add") return;
    event.preventDefault();
    event.stopPropagation();
    const key = tableRecordKey(placement);
    const point = getStagePoint(event.clientX, event.clientY);
    pointerOperationRef.current = {
      kind: "table",
      pointerId: event.pointerId,
      areaId: activeArea.id,
      key,
      offsetX: point.x - placement.x,
      offsetY: point.y - placement.y,
      start: point,
      moved: false,
    };
    setSelectedTableKey(key);
    setActiveRecordKey(null);
    setBoundaryMode("idle");
    setSelectedBoundaryPoint(null);
    stageRef.current?.setPointerCapture(event.pointerId);
  };

  const beginBoundaryPointer = (event: ReactPointerEvent<SVGCircleElement>, index: number) => {
    if (boundaryMode !== "edit") return;
    event.preventDefault();
    event.stopPropagation();
    const point = getStagePoint(event.clientX, event.clientY);
    pointerOperationRef.current = {
      kind: "boundary",
      pointerId: event.pointerId,
      areaId: activeArea.id,
      index,
      start: point,
      moved: false,
    };
    setSelectedBoundaryPoint(index);
    stageRef.current?.setPointerCapture(event.pointerId);
  };

  const handleStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const operation = pointerOperationRef.current;
    if (!operation || operation.pointerId !== event.pointerId) return;
    const point = snapPoint(getStagePoint(event.clientX, event.clientY));
    if (operation.kind === "table") {
      const nextX = clamp(point.x - operation.offsetX);
      const nextY = clamp(point.y - operation.offsetY);
      if (Math.abs(point.x - operation.start.x) + Math.abs(point.y - operation.start.y) > 0.25) operation.moved = true;
      ignoreNextClickRef.current = operation.moved;
      updateArea(operation.areaId, (area) => ({
        ...area,
        tables: area.tables.map((table) => tableRecordKey(table) === operation.key ? { ...table, x: nextX, y: nextY } : table),
      }));
      return;
    }
    if (Math.abs(point.x - operation.start.x) + Math.abs(point.y - operation.start.y) > 0.25) operation.moved = true;
    ignoreNextClickRef.current = operation.moved;
    updateArea(operation.areaId, (area) => ({
      ...area,
      outline: "custom",
      boundary: area.boundary.map((boundaryPoint, index) => index === operation.index ? point : boundaryPoint),
    }));
  };

  const handleStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerOperationRef.current?.pointerId === event.pointerId) pointerOperationRef.current = null;
  };

  const updateTableShape = (shape: TableShape) => {
    if (!selectedPlacement || !selectedTableKey) return;
    updateArea(activeArea.id, (area) => ({
      ...area,
      tables: area.tables.map((table) => tableRecordKey(table) === selectedTableKey ? { ...table, shape } : table),
    }));
  };

  const returnTableToInventory = () => {
    if (!selectedPlacement) return;
    const tableNo = selectedPlacement.tableNo;
    const key = tableRecordKey(selectedPlacement);
    updateArea(activeArea.id, (area) => ({ ...area, tables: area.tables.filter((table) => tableRecordKey(table) !== key) }));
    setSelectedTableKey(null);
    notify(`${tableNo} returned to inventory. POS data is untouched.`);
  };

  const saveLayout = () => {
    if (!storageReady) return;
    try {
      const savedAreas = areas.map((area) => ({
        id: area.id,
        name: area.name,
        outline: area.outline === "rectangle" ? "room" : area.outline,
        boundary: area.boundary,
        items: area.tables.map((table) => ({
          id: tableRecordKey(table),
          kind: "table",
          name: table.tableNo,
          tableNo: table.tableNo,
          tableGroup: table.tableGroup,
          x: table.x,
          y: table.y,
          shape: table.shape,
          w: TABLE_GEOMETRY[table.shape].width,
          h: TABLE_GEOMETRY[table.shape].height,
        })),
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(savedAreas));
      setDirty(false);
      setSaveMessage(`Saved on this device · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      notify("Layout saved in this browser only. POS table data was not changed.");
    } catch {
      setSaveMessage("Unable to save in this browser");
      notify("Browser storage is unavailable. The layout was not saved.");
    }
  };

  const goBack = () => {
    if (dirty && !window.confirm("You have unsaved layout changes. Leave without saving?")) return;
    router.push("/pos");
  };

  const stageScale = zoom / 100;
  const currentPlacementCount = activeArea.tables.filter((table) => recordByKey.has(tableRecordKey(table))).length;
  const outlineHelp = boundaryMode === "draw"
    ? "Click three or more points around the room, then finish the outline."
    : boundaryMode === "add"
      ? "Click close to a room edge to insert a point."
      : boundaryMode === "edit"
        ? "Drag the dots to reshape the floor. Select a dot to remove it."
        : "Choose a preset or turn on point editing to adjust the outline.";

  return (
    <div className="tc-screen">
      <header className="tc-topbar">
        <button className="tc-back-button" type="button" onClick={goBack} aria-label="Back to Point of Sale">
          <span aria-hidden="true">←</span><span>Back to POS</span>
        </button>
        <span className="tc-brand-icon" aria-hidden="true">⌂</span>
        <div className="tc-page-title">
          <h1>Table layout</h1>
          <p>Arrange existing POS tables on the floor</p>
        </div>
        <div className="tc-top-spacer" />
        <span className={`tc-live-pill ${tableData ? "is-live" : tableInventoryLoading ? "is-loading" : "is-offline"}`}>
          <i aria-hidden="true" />{tableData ? "Live POS records" : tableInventoryLoading ? "Connecting to POS" : "POS unavailable"}
        </span>
        <span className={`tc-save-state ${dirty ? "is-dirty" : ""}`} role="status">{saveMessage}</span>
        <button className="tc-action-button" type="button" onClick={goBack}>Cancel</button>
        <button className="tc-action-button tc-primary-button" type="button" onClick={saveLayout} disabled={!storageReady || !dirty}>
          <span aria-hidden="true">✓</span> Save layout
        </button>
      </header>

      <div className="tc-data-note">
        <span className="tc-note-icon" aria-hidden="true">i</span>
        <span><strong>Existing tables only.</strong> Choose a group to add its POS tables to this floor in one step. No table records are created; seat capacity is fixed from POS. Table records come from <b>MMRESTAURANTNEW.dbo.Tbl_Tables</b> and group names from <b>MMRESTAURANT.dbo.Tbl_TableGroup</b>. Saving stores floor positions and shapes in this browser only—not in POS.</span>
      </div>

      <main className="tc-layout">
        <aside className="tc-panel tc-inventory-panel" aria-label="Existing POS table inventory">
          <div className="tc-inventory-head">
            <p className="tc-eyebrow">Live POS table master</p>
            <div className="tc-heading-row"><h2>Existing tables</h2><span className="tc-inventory-actions"><span className="tc-count-pill">{tableData ? visibleRecordCount : "—"}</span><button className="tc-refresh-button" type="button" onClick={() => void refreshTableInventory()} disabled={tableInventoryLoading} aria-label="Refresh live POS table records" title="Refresh live POS table records">↻</button></span></div>
            <p className="tc-inventory-hint">Select a record, then click the floor, or drag it onto the floor. Each POS table can be placed once.</p>
            <label className="tc-search-wrap">
              <span aria-hidden="true">⌕</span>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a table or group…" autoComplete="off" aria-label="Find a table or group" />
            </label>
            <label className="tc-group-select-wrap">
              <span>Table group for this floor</span>
              <select value={selectedGroupKey} onChange={(event) => setSelectedGroupKey(event.target.value)} aria-label="Choose table group for this floor" disabled={!tableData || inventoryGroups.length === 0}>
                <option value="">All groups — choose to bulk add</option>
                {inventoryGroups.map((group) => <option key={group.key} value={group.key}>{group.name} · {group.records.length} tables</option>)}
              </select>
            </label>
            <button className="tc-bulk-add-button" type="button" onClick={addSelectedGroupToFloor} disabled={!selectedGroup || selectedGroupUnplaced.length === 0}>
              Add {selectedGroupUnplaced.length} table{selectedGroupUnplaced.length === 1 ? "" : "s"} from group to floor
            </button>
            {selectedGroup && <p className="tc-bulk-hint">{selectedGroup.records.length - selectedGroupUnplaced.length} already placed · existing POS records only</p>}
          </div>
          {tableData && tableInventoryError && <p className="tc-inventory-warning" role="status">Refresh failed; showing the last loaded POS records.</p>}
          {stalePlacementCount > 0 && <p className="tc-inventory-warning" role="status">{stalePlacementCount} saved placement{stalePlacementCount === 1 ? " no longer matches" : "s no longer match"} an enabled live POS table. Select it on the floor to remove the saved placement.</p>}
          <div className="tc-inventory-scroll">
            {tableInventoryLoading && !tableData ? (
              <p className="tc-empty-message">Loading live POS table records…</p>
            ) : tableData ? (
              tableData.tables.length === 0 ? <p className="tc-empty-message">No enabled POS table records were returned.</p>
                : visibleRecordCount === 0 ? <p className="tc-empty-message">No tables match this search.</p>
                  : filteredGroups.map((group) => (
                    <section className="tc-group" key={group.key}>
                      <div className="tc-group-head"><span>{group.name} <small>{group.key === "ungrouped" ? "" : `· ${group.records[0]?.tableGroup || ""}`}</small></span><small>{group.records.length} {group.records.length === 1 ? "table" : "tables"}</small></div>
                      <div className="tc-record-list">
                        {group.records.map((record) => {
                          const key = tableRecordKey(record);
                          const placedArea = placedRecords.get(key);
                          const active = activeRecordKey === key;
                          const capacity = record.seatingCapacity === null ? "Capacity not recorded" : `${record.seatingCapacity} seats`;
                          return (
                            <button
                              key={key}
                              className={`tc-record-card ${active ? "is-selected" : ""} ${placedArea ? "is-placed" : ""}`}
                              type="button"
                              disabled={Boolean(placedArea)}
                              draggable={!placedArea}
                              aria-pressed={active}
                              aria-label={`${record.tableNo}, TableGroup ${record.tableGroup || "unassigned"}, ${capacity}${placedArea ? `, placed in ${placedArea}` : ", ready to place"}`}
                              title={`TableNo ${record.tableNo} · TableGroup ${record.tableGroup || "—"} · SeatingCapacity ${record.seatingCapacity ?? "not recorded"}${placedArea ? ` · On ${placedArea}` : " · Select or drag to place"}`}
                              onClick={() => selectTableRecord(record)}
                              onDragStart={(event) => {
                                if (placedArea) { event.preventDefault(); return; }
                                event.dataTransfer.setData(TABLE_RECORD_TRANSFER_TYPE, key);
                                event.dataTransfer.setData("text/plain", key);
                                event.dataTransfer.effectAllowed = "copy";
                                setSelectedTableKey(null);
                                setActiveRecordKey(key);
                                setBoundaryMode("idle");
                              }}
                            >
                              <span className="tc-record-mark" aria-hidden="true">◉</span>
                              <span className="tc-record-main">
                                <span className="tc-record-title"><strong>{record.tableNo}</strong><small>{capacity}</small></span>
                                <small className="tc-record-group">{record.tableGroup || "Unassigned group"}</small>
                              </span>
                              <span className={`tc-record-placement ${placedArea ? "is-placed" : active ? "is-active" : ""}`}>{placedArea ? `On ${placedArea}` : active ? "Selected" : "Place"}</span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))
            ) : (
              <p className="tc-empty-message">{tableInventoryError || "Live POS table records are unavailable. No sample tables are shown."}</p>
            )}
          </div>
          <div className="tc-inventory-foot">Read-only POS fields: TableNo · TableGroup · SeatingCapacity<br />Already placed tables are skipped during group loading.</div>
        </aside>

        <section className="tc-center" aria-label="Floor layout canvas">
          <div className="tc-canvas-head">
            {areas.length > 1 ? (
              <select className="tc-floor-select" value={activeArea.id} onChange={selectArea} aria-label="Choose floor area">
                {areas.map((area) => <option key={area.id} value={area.id}>{area.name || "Untitled floor"}</option>)}
              </select>
            ) : <span className="tc-floor-name">{activeArea.name || "Untitled floor"}</span>}
            <span className="tc-floor-dot" aria-hidden="true" />
            <span className="tc-head-spacer" />
            <button className="tc-control-button" type="button" aria-pressed={gridEnabled} onClick={() => setGridEnabled((current) => !current)}>▦ Grid</button>
            <button className="tc-control-button" type="button" aria-pressed={snapEnabled} onClick={() => setSnapEnabled((current) => !current)}>⌗ Snap</button>
            <button className="tc-control-button tc-zoom-control" type="button" aria-label="Zoom out" onClick={() => setZoom((current) => Math.max(80, current - 10))}>−</button>
            <span className="tc-zoom-label">{zoom}%</span>
            <button className="tc-control-button tc-zoom-control" type="button" aria-label="Zoom in" onClick={() => setZoom((current) => Math.min(120, current + 10))}>＋</button>
          </div>
          <div className="tc-canvas-viewport">
            <div className="tc-stage-frame" style={{ width: Math.round(STAGE_WIDTH * stageScale), height: Math.round(STAGE_HEIGHT * stageScale) }}>
              <div
                ref={stageRef}
                className={`tc-stage ${gridEnabled ? "" : "tc-grid-off"}`}
                style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${stageScale})` }}
                onClick={handleStageClick}
                onDragOver={handleStageDragOver}
                onDrop={handleStageDrop}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                aria-label={`${activeArea.name} floor plan`}
              >
                <svg className="tc-boundary-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Room outline">
                  <polygon className="tc-floor-shape" points={boundaryPointText(activeArea.boundary)} />
                  {boundaryMode === "draw" && boundaryDraft.length > 0 && (
                    <>
                      <polyline className="tc-draft-poly" points={boundaryPointText(boundaryDraft)} />
                      {boundaryDraft.map((point, index) => <circle key={index} className="tc-draft-dot" cx={point.x} cy={point.y} r=".85" aria-hidden="true" />)}
                    </>
                  )}
                </svg>
                {boundaryMode === "edit" && (
                  <svg className="tc-boundary-controls" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Editable room boundary points">
                    {activeArea.boundary.map((point, index) => (
                      <circle
                        key={index}
                        className={`tc-boundary-vertex ${index === selectedBoundaryPoint ? "is-selected" : ""}`}
                        cx={point.x}
                        cy={point.y}
                        r="1.3"
                        role="button"
                        tabIndex={0}
                        aria-label={`Boundary point ${index + 1}`}
                        onPointerDown={(event) => beginBoundaryPointer(event, index)}
                      />
                    ))}
                  </svg>
                )}
                <span className="tc-stage-label"><i aria-hidden="true" />{(activeArea.name || "Untitled floor").toUpperCase()}</span>
                <span className="tc-entry-label" aria-hidden="true">Entry</span>
                <div className="tc-table-layer">
                  {activeArea.tables.map((placement) => {
                    const record = recordByKey.get(tableRecordKey(placement));
                    if (!record) return null;
                    const size = TABLE_GEOMETRY[placement.shape];
                    const capacity = record.seatingCapacity === null ? null : Math.max(0, Math.round(record.seatingCapacity));
                    const markerCount = Math.min(12, capacity ?? 0);
                    const seats = Array.from({ length: markerCount }, (_, index) => {
                      const angle = (-90 + (360 * index) / Math.max(markerCount, 1)) * Math.PI / 180;
                      const dx = Math.cos(angle) * (size.width / 2 + 10);
                      const dy = Math.sin(angle) * (size.height / 2 + 10);
                      return <span key={index} className="tc-seat-marker" aria-hidden="true" style={{ left: `calc(50% + ${dx.toFixed(1)}px)`, top: `calc(50% + ${dy.toFixed(1)}px)`, transform: `translate(-50%, -50%) rotate(${angle * 180 / Math.PI + 90}deg)` }} />;
                    });
                    const selected = selectedTableKey === tableRecordKey(placement);
                    return (
                      <div
                        key={tableRecordKey(placement)}
                        className={`tc-table-item ${selected ? "is-selected" : ""}`}
                        data-table-key={tableRecordKey(placement)}
                        style={{ left: `${placement.x}%`, top: `${placement.y}%`, width: size.width, height: size.height }}
                        title={`${record.tableNo} · ${capacity === null ? "capacity not recorded" : `${capacity} seats`}`}
                        onPointerDown={(event) => beginTablePointer(event, placement)}
                      >
                        {seats}
                        <div className={`tc-table-surface tc-shape-${placement.shape}`}>
                          <strong>{record.tableNo}</strong>
                          <small>{capacity === null ? "Capacity not recorded" : `${capacity} seats`}</small>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {currentPlacementCount === 0 && (
                  <div className="tc-canvas-empty">
                    {tableData && tableData.tables.length > 0
                      ? <><strong>Place an existing table</strong><span>Select a POS record on the left, then click anywhere on the floor—or drag the record here.</span></>
                      : tableInventoryLoading
                        ? <><strong>Loading POS tables</strong><span>Existing table records will appear in the inventory.</span></>
                        : <><strong>No live table records</strong><span>When enabled POS table records are available, place them here. No sample records are used.</span></>}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="tc-canvas-foot">
            <span>{boundaryMode === "draw"
              ? `${boundaryDraft.length} point${boundaryDraft.length === 1 ? "" : "s"} connected · finish the outline from the right panel`
              : boundaryMode === "add"
                ? "Click close to a room edge to add a boundary point."
                : boundaryMode === "edit"
                  ? "Drag the green dots to adjust the room outline."
                  : activeRecordKey
                    ? "Click a spot on the floor to place the selected existing POS table."
                    : "Drag placed tables to arrange them. Select a table to change its visual shape."}</span>
            <span>{OUTLINE_LABELS[activeArea.outline]} · {activeArea.boundary.length} points · {activeArea.tables.filter((table) => recordByKey.has(tableRecordKey(table))).length} placed · {gridEnabled ? "Grid on" : "Grid off"}</span>
          </div>
        </section>

        <aside className="tc-panel tc-inspector" aria-label="Floor and table properties">
          <div className="tc-inspector-head">
            <p className="tc-eyebrow">{selectedPlacement ? "Selected POS table" : "Floor settings"}</p>
            <h2>{selectedPlacement ? selectedPlacement.tableNo : "Room outline"}</h2>
          </div>
          <div className="tc-inspector-body">
            {!selectedPlacement ? (
              <section>
                <label className="tc-field"><span>Area name</span><input type="text" maxLength={60} value={activeArea.name} onChange={handleAreaName} placeholder="Main dining room" /></label>
                <div className="tc-outline-block">
                  <div className="tc-outline-head"><strong>Pick a starting shape</strong><small>{activeArea.boundary.length} points</small></div>
                  <div className="tc-outline-options" role="group" aria-label="Room outline presets">
                    {([
                      ["rectangle", "▭", "Rectangle"],
                      ["square", "□", "Square"],
                      ["l", "⌞", "L-shaped"],
                      ["u", "∪", "U-shaped"],
                      ["wide", "▱", "Wide room"],
                    ] as const).map(([value, icon, label]) => (
                      <button key={value} className={`tc-outline-button ${activeArea.outline === value ? "is-active" : ""}`} type="button" onClick={() => chooseOutline(value)}>{icon} {label}</button>
                    ))}
                  </div>
                  <div className="tc-outline-actions">
                    <button className={boundaryMode === "edit" ? "is-active" : ""} type="button" aria-pressed={boundaryMode === "edit"} onClick={toggleBoundaryEditing}>{boundaryMode === "edit" ? "Done editing dots" : "Edit boundary dots"}</button>
                    <button className={boundaryMode === "add" ? "is-active" : ""} type="button" onClick={startAddingBoundaryPoint}>＋ Add dot</button>
                    <button type="button" onClick={beginCustomOutline}>✳ Draw custom</button>
                    <button type="button" onClick={() => chooseOutline("rectangle")}>Reset to rectangle</button>
                  </div>
                  <p className="tc-outline-tip">{outlineHelp}</p>
                  {boundaryMode === "draw" ? (
                    <div className="tc-outline-finish">
                      <button type="button" disabled={boundaryDraft.length < 3} onClick={finishCustomOutline}>Finish outline</button>
                      <button type="button" onClick={cancelCustomOutline}>Cancel</button>
                    </div>
                  ) : (
                    <div className="tc-point-footer">
                      <span>{boundaryMode === "add" ? "Click near an edge" : boundaryMode === "edit" ? "Boundary is editable" : "Point editing is off"}</span>
                      <button type="button" disabled={boundaryMode !== "edit" || selectedBoundaryPoint === null || activeArea.boundary.length <= 3} onClick={removeBoundaryPoint}>Remove selected dot</button>
                    </div>
                  )}
                </div>
                <p className="tc-inspector-note"><strong>Floor outline only.</strong> Tables come from the existing POS inventory; this screen does not create table records.</p>
              </section>
            ) : selectedRecord ? (
              <section>
                <div className="tc-selected-summary"><span className="tc-selected-icon" aria-hidden="true">◉</span><span><strong>{selectedRecord.tableNo}</strong><small>Existing table · {selectedRecord.groupName || selectedRecord.tableGroup || "Unassigned"}</small></span></div>
                <label className="tc-field"><span>TableNo</span><input readOnly value={selectedRecord.tableNo} /></label>
                <label className="tc-field"><span>TableGroup</span><input readOnly value={selectedRecord.tableGroup || "—"} /><small className="tc-readonly-note">Group name: {selectedRecord.groupName || "Unassigned"}</small></label>
                <label className="tc-field"><span>SeatingCapacity · read only</span><input readOnly value={selectedRecord.seatingCapacity === null ? "Not recorded" : selectedRecord.seatingCapacity} /></label>
                <div className="tc-field"><span>Visual table shape · floor only</span><div className="tc-table-shape-options" role="group" aria-label="Visual table shape">
                  {TABLE_SHAPES.map((shape) => <button key={shape.value} className={selectedPlacement.shape === shape.value ? "is-active" : ""} type="button" aria-pressed={selectedPlacement.shape === shape.value} onClick={() => updateTableShape(shape.value)}><i className={`tc-shape-icon tc-shape-icon-${shape.value}`} aria-hidden="true" />{shape.label}</button>)}
                </div></div>
                <p className="tc-inspector-note">SeatingCapacity is fixed and read-only from POS. Shape and position affect only the floor layout saved in this browser.</p>
                <button className="tc-remove-button" type="button" onClick={returnTableToInventory}>Return table to inventory</button>
              </section>
            ) : (
              <section>
                <div className="tc-selected-summary"><span className="tc-selected-icon" aria-hidden="true">!</span><span><strong>{selectedPlacement.tableNo}</strong><small>Saved placement · no live POS match</small></span></div>
                <p className="tc-inspector-warning">This saved placement no longer matches an enabled POS table record. Removing it changes only the floor layout stored in this browser.</p>
                <button className="tc-remove-button" type="button" onClick={returnTableToInventory}>Remove saved placement</button>
              </section>
            )}
          </div>
        </aside>
      </main>

      <footer className="tc-footer"><span><strong>Live table data</strong> · read-only from POS</span><span>Floor layout saves on this device only · no database write</span></footer>
      {toast && <div className="tc-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}
