import type { PosTableConfigurationRecord } from "@/app/actions/posTableConfiguration";

export type Point = { x: number; y: number };
export type Viewport = { x: number; y: number; scale: number };
export type FloorPreset = "rectangle" | "l-shape" | "u-shape" | "custom";
export type TableVisualShape = "rectangle" | "rounded-square" | "circle" | "oval" | "capsule";
export type DrawingKind = "zone" | "rectangle" | "circle" | "line" | "wall" | "partition" | "door" | "window" | "freehand";
export type DesignerTool = "select" | "pan" | "boundary-edit" | "boundary-add" | "boundary-draw" | "pen" | DrawingKind;
export type Selection = { kind: "table" | "element" | "boundary"; id: string } | null;

export type StyledObject = {
  label: string;
  fill: string;
  stroke: string;
  opacity: number;
  locked: boolean;
};

export type DesignerElement = StyledObject & {
  id: string;
  kind: DrawingKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  points?: number[];
  strokeWidth: number;
};

export type PlacedTable = StyledObject & {
  id: string;
  recordKey: string;
  tableNo: string;
  tableGroup: string;
  groupId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: TableVisualShape;
  rotation: number;
  /** Per-chair angle. Array length is reconciled to the database seating_capacity. */
  chairAngles: number[];
};

export type FloorSizeMeters = { width: number; depth: number };

export type FloorPlanLayout = {
  groupKey: string;
  groupId: string;
  groupName: string;
  floorName: string;
  /** Physical floor dimensions; geometry is proportionally scaled when these change. */
  floorSizeMeters: FloorSizeMeters;
  viewport: Viewport;
  boundary: Point[];
  boundaryStyle: StyledObject & { strokeWidth: number };
  elements: DesignerElement[];
  tables: PlacedTable[];
};

export type FloorGroupOption = {
  key: string;
  groupId: string;
  name: string;
  tableCount: number;
};

export type TableCanvasItem = PlacedTable & {
  seatingCapacity: number | null;
};

export type DrawRequest = {
  kind: DrawingKind;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: number[];
};

export type FloorPlanCanvasProps = {
  width: number;
  height: number;
  layout: FloorPlanLayout;
  visibleTables: TableCanvasItem[];
  selected: Selection;
  tool: DesignerTool;
  gridEnabled: boolean;
  spaceHeld: boolean;
  viewport: Viewport;
  pendingTableKey: string | null;
  boundaryDraft: Point[];
  onViewportChange: (viewport: Viewport) => void;
  onSelect: (selection: Selection, worldPoint?: Point) => void;
  onUpdateBoundaryPoint: (index: number, point: Point) => void;
  onAddBoundaryPoint: (point: Point) => void;
  onDrawBoundaryPoint: (point: Point) => void;
  onCreateDrawing: (drawing: DrawRequest) => void;
  onUpdateElement: (id: string, patch: Partial<DesignerElement>) => void;
  onUpdateTable: (id: string, patch: Partial<PlacedTable>) => void;
  onPlacePendingTable: (point: Point) => void;
};

export type FloorPlanPayload = {
  schemaVersion: 1;
  exportedAt: string;
  coordinateSystem: { unit: "world-pixel"; origin: "top-left"; infiniteCanvas: true };
  layouts: Array<{
    tableGroup: string;
    tableGroupName: string;
    floorName: string;
    floorSizeMeters: FloorSizeMeters;
    viewport: Viewport;
    boundary: FloorPlanLayout["boundary"];
    boundaryStyle: FloorPlanLayout["boundaryStyle"];
    elements: DesignerElement[];
    tables: Array<PlacedTable & { seatingCapacity: number | null }>;
  }>;
};

export function normalizedText(value: string) {
  return value.trim().toLocaleUpperCase();
}

export function groupKeyForRecord(record: Pick<PosTableConfigurationRecord, "groupId" | "tableGroup">) {
  if (record.groupId.trim()) return `group:${normalizedText(record.groupId)}`;
  if (record.tableGroup.trim()) return `raw:${normalizedText(record.tableGroup)}`;
  return "ungrouped";
}

export function groupKeyForGroup(group: { groupId: string; groupName: string }) {
  if (group.groupId.trim()) return `group:${normalizedText(group.groupId)}`;
  if (group.groupName.trim()) return `raw:${normalizedText(group.groupName)}`;
  return "ungrouped";
}

export function tableRecordKey(record: Pick<PosTableConfigurationRecord, "tableNo" | "tableGroup">) {
  return JSON.stringify([normalizedText(record.tableGroup), normalizedText(record.tableNo)]);
}

export function makeFloorOptions(groups: Array<{ groupId: string; groupName: string; tableCount: number }>, records: PosTableConfigurationRecord[]): FloorGroupOption[] {
  const options = new Map<string, FloorGroupOption>();
  for (const group of groups) {
    const key = groupKeyForGroup(group);
    options.set(key, { key, groupId: group.groupId, name: group.groupName || group.groupId || "Ungrouped", tableCount: group.tableCount });
  }
  for (const record of records) {
    const key = groupKeyForRecord(record);
    if (!options.has(key)) {
      options.set(key, {
        key,
        groupId: record.groupId,
        name: record.groupName || record.tableGroup || "Ungrouped",
        tableCount: records.filter((row) => groupKeyForRecord(row) === key).length,
      });
    }
  }
  return [...options.values()].sort((a, b) => {
    if (a.key === "ungrouped") return 1;
    if (b.key === "ungrouped") return -1;
    return a.name.localeCompare(b.name);
  });
}

export function makeDefaultLayout(group: FloorGroupOption): FloorPlanLayout {
  return {
    groupKey: group.key,
    groupId: group.groupId,
    groupName: group.name,
    floorName: group.name,
    floorSizeMeters: { width: 28, depth: 20 },
    viewport: { x: 0, y: 0, scale: 1 },
    boundary: [],
    boundaryStyle: { label: "", fill: "#E8DDCF", stroke: "#8B5E3C", opacity: 0.56, locked: false, strokeWidth: 3 },
    elements: [],
    tables: [],
  };
}

export const DEFAULT_TABLE_SHAPE: TableVisualShape = "rounded-square";
export const TABLE_SHAPE_SIZES: Record<TableVisualShape, { width: number; height: number }> = {
  rectangle: { width: 154, height: 94 },
  "rounded-square": { width: 112, height: 112 },
  circle: { width: 112, height: 112 },
  oval: { width: 156, height: 100 },
  capsule: { width: 170, height: 84 },
};

export function tableShapeForCapacity(capacity: number | null): TableVisualShape {
  if (capacity !== null && capacity >= 8) return "capsule";
  if (capacity !== null && capacity >= 5) return "rectangle";
  if (capacity === 4) return "rounded-square";
  return "circle";
}

export function makeChairAngles(capacity: number) {
  const count = Math.max(0, Math.round(capacity));
  return Array.from({ length: count }, (_, index) => -90 + 360 * index / Math.max(1, count));
}

export function makeTablePlacement(record: PosTableConfigurationRecord, point: Point): PlacedTable {
  const shape = tableShapeForCapacity(record.seatingCapacity);
  const size = TABLE_SHAPE_SIZES[shape];
  return {
    id: `table:${tableRecordKey(record)}`,
    recordKey: tableRecordKey(record),
    tableNo: record.tableNo,
    tableGroup: record.tableGroup,
    groupId: record.groupId,
    x: point.x,
    y: point.y,
    width: size.width,
    height: size.height,
    shape,
    rotation: 0,
    chairAngles: makeChairAngles(record.seatingCapacity ?? 0),
    label: "",
    fill: "#EFE2D3",
    stroke: "#8B5E3C",
    opacity: 1,
    locked: false,
  };
}
