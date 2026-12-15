"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";

type Tool = "select" | "zone" | "wall" | "flow" | "table" | "chair" | "counter" | "label";
type ItemKind = Exclude<Tool, "select">;
type TableShape = "round" | "square" | "rect" | "long";
type AreaOutline = "room" | "l" | "wide";
type Point = { x: number; y: number };

type FloorItem = {
  id: string;
  kind: ItemKind;
  name: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  shape?: TableShape;
  chairs?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
};

type FloorArea = {
  id: string;
  name: string;
  outline: AreaOutline;
  items: FloorItem[];
};

type PointerOperation = {
  kind: "move" | "resize" | "zone" | "vector";
  pointerId: number;
  id?: string;
  areaId: string;
  startClientX: number;
  startClientY: number;
  stageWidth: number;
  stageHeight: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  startW?: number;
  startH?: number;
  origin?: { x1: number; y1: number; x2: number; y2: number };
};

const STORAGE_KEY = "table-configuration-layout";
const INITIAL_AREA: FloorArea = { id: "area-dining-room", name: "Dining room", outline: "room", items: [] };
const SHAPES: { value: TableShape; label: string }[] = [
  { value: "round", label: "Round" },
  { value: "square", label: "Square" },
  { value: "rect", label: "Rectangle" },
  { value: "long", label: "Long rectangle" },
];
const TOOLS: { value: Tool; label: string; icon: string; hint: string }[] = [
  { value: "select", label: "Select", icon: "↖", hint: "Move and resize objects" },
  { value: "zone", label: "Area block", icon: "▱", hint: "Drag to draw a block" },
  { value: "wall", label: "Wall / line", icon: "╱", hint: "Click two points" },
  { value: "flow", label: "Flow route", icon: "➜", hint: "Click two points" },
  { value: "table", label: "Table", icon: "◉", hint: "Click to place" },
  { value: "chair", label: "Chair", icon: "♧", hint: "Click a table to add one" },
  { value: "counter", label: "Counter", icon: "▰", hint: "Place a named fixture" },
  { value: "label", label: "Text label", icon: "T", hint: "Add a floor note" },
];
const ITEM_LABELS: Record<ItemKind, string> = {
  table: "Table",
  chair: "Chair",
  counter: "Counter",
  zone: "Area block",
  label: "Text label",
  wall: "Wall / line",
  flow: "Flow route",
};
const ITEM_ICONS: Record<ItemKind, string> = {
  table: "◉",
  chair: "♧",
  counter: "▰",
  zone: "▱",
  label: "T",
  wall: "╱",
  flow: "➜",
};
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const createId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const safeNumber = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) ? value : fallback;

function normalizeAreas(value: unknown): FloorArea[] | null {
  if (!Array.isArray(value)) return null;
  const areas = value.flatMap((rawArea, areaIndex) => {
    if (!rawArea || typeof rawArea !== "object") return [];
    const source = rawArea as Record<string, unknown>;
    const name = typeof source.name === "string" && source.name.trim() ? source.name.trim().slice(0, 60) : `Area ${areaIndex + 1}`;
    const outline: AreaOutline = source.outline === "l" || source.outline === "wide" ? source.outline : "room";
    const rawItems = Array.isArray(source.items) ? source.items : [];
    const items = rawItems.flatMap((rawItem, itemIndex) => {
      if (!rawItem || typeof rawItem !== "object") return [];
      const item = rawItem as Record<string, unknown>;
      const kind = item.kind;
      if (!["table", "chair", "counter", "zone", "label", "wall", "flow"].includes(String(kind))) return [];
      const itemKind = kind as ItemKind;
      const shape: TableShape = item.shape === "square" || item.shape === "rect" || item.shape === "long" ? item.shape : "round";
      const base: FloorItem = {
        id: typeof item.id === "string" && item.id ? item.id : `loaded-${areaIndex}-${itemIndex}`,
        kind: itemKind,
        name: typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 60) : ITEM_LABELS[itemKind],
        x: clamp(safeNumber(item.x, 50), 0, 100),
        y: clamp(safeNumber(item.y, 50), 0, 100),
      };
      if (itemKind === "table") {
        base.shape = shape;
        base.chairs = Math.round(clamp(safeNumber(item.chairs, 4), 0, 12));
        base.w = clamp(safeNumber(item.w, 84), 56, 190);
        base.h = clamp(safeNumber(item.h, 72), 48, 170);
      } else if (itemKind === "counter") {
        base.w = clamp(safeNumber(item.w, 154), 60, 500);
        base.h = clamp(safeNumber(item.h, 54), 30, 220);
      } else if (itemKind === "zone") {
        base.w = clamp(safeNumber(item.w, 18), 5, 85);
        base.h = clamp(safeNumber(item.h, 12), 4, 75);
      } else if (itemKind === "wall" || itemKind === "flow") {
        base.x1 = clamp(safeNumber(item.x1, 20), 0, 100);
        base.y1 = clamp(safeNumber(item.y1, 20), 0, 100);
        base.x2 = clamp(safeNumber(item.x2, 80), 0, 100);
        base.y2 = clamp(safeNumber(item.y2, 80), 0, 100);
      }
      return [base];
    });
    return [{
      id: typeof source.id === "string" && source.id ? source.id : `loaded-area-${areaIndex}`,
      name,
      outline,
      items,
    } satisfies FloorArea];
  });
  return areas.length ? areas : null;
}

function makeExampleItems(): FloorItem[] {
  return [
    { id: createId("table"), kind: "table", name: "T-01", x: 27, y: 34, w: 84, h: 72, shape: "round", chairs: 4 },
    { id: createId("table"), kind: "table", name: "T-02", x: 50, y: 34, w: 112, h: 68, shape: "rect", chairs: 6 },
    { id: createId("table"), kind: "table", name: "T-03", x: 73, y: 34, w: 78, h: 78, shape: "square", chairs: 2 },
    { id: createId("table"), kind: "table", name: "T-04", x: 37, y: 72, w: 125, h: 64, shape: "long", chairs: 8 },
    { id: createId("counter"), kind: "counter", name: "Service counter", x: 78, y: 78, w: 174, h: 54 },
    { id: createId("zone"), kind: "zone", name: "Waiting area", x: 19, y: 72, w: 21, h: 18 },
    { id: createId("wall"), kind: "wall", name: "Partition", x: 50, y: 50, x1: 13, y1: 52, x2: 87, y2: 52 },
    { id: createId("flow"), kind: "flow", name: "Service route", x: 50, y: 50, x1: 18, y1: 88, x2: 82, y2: 16 },
  ];
}

function tableDefaultName(items: FloorItem[]) {
  const names = new Set(items.filter((item) => item.kind === "table").map((item) => item.name));
  let index = 1;
  while (names.has(`T-${String(index).padStart(2, "0")}`)) index += 1;
  return `T-${String(index).padStart(2, "0")}`;
}

function counterDefaultName(items: FloorItem[]) {
  const names = new Set(items.filter((item) => item.kind === "counter").map((item) => item.name));
  let index = 1;
  while (names.has(`Counter ${index}`)) index += 1;
  return `Counter ${index}`;
}

export default function TableConfigurationWorkspace() {
  const router = useRouter();
  const [areas, setAreas] = useState<FloorArea[]>([INITIAL_AREA]);
  const [activeAreaId, setActiveAreaId] = useState(INITIAL_AREA.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<Tool>("select");
  const [gridEnabled, setGridEnabled] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [lineStart, setLineStart] = useState<Point | null>(null);
  const [drawPreview, setDrawPreview] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [hasSavedLayout, setHasSavedLayout] = useState(false);
  const [saveMessage, setSaveMessage] = useState("No layout saved on this device yet");
  const [toast, setToast] = useState("");
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointerOperationRef = useRef<PointerOperation | null>(null);
  const ignoreNextClickRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const activeArea = areas.find((area) => area.id === activeAreaId) ?? areas[0] ?? INITIAL_AREA;
  const selectedItem = activeArea.items.find((item) => item.id === selectedId) ?? null;
  const tableCount = activeArea.items.filter((item) => item.kind === "table").length;
  const chairCount = activeArea.items.filter((item) => item.kind === "table").reduce((sum, item) => sum + (item.chairs ?? 0), 0)
    + activeArea.items.filter((item) => item.kind === "chair").length;
  const layerItems = useMemo(() => [...activeArea.items].reverse(), [activeArea.items]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = normalizeAreas(JSON.parse(saved));
          if (parsed) {
            setAreas(parsed);
            setActiveAreaId(parsed[0].id);
            setHasSavedLayout(true);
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

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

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

  const updateItem = useCallback((areaId: string, itemId: string, updater: (item: FloorItem) => FloorItem) => {
    updateArea(areaId, (area) => ({
      ...area,
      items: area.items.map((item) => item.id === itemId ? updater(item) : item),
    }));
  }, [updateArea]);

  const updateSelectedItem = (patch: Partial<FloorItem>) => {
    if (!selectedItem) return;
    updateItem(activeArea.id, selectedItem.id, (item) => ({ ...item, ...patch }));
  };

  const getPoint = (clientX: number, clientY: number): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 50, y: 50 };
    return {
      x: clamp(((clientX - rect.left) / rect.width) * 100, 0, 100),
      y: clamp(((clientY - rect.top) / rect.height) * 100, 0, 100),
    };
  };

  const snapPoint = (point: Point): Point => snapEnabled
    ? { x: clamp(Math.round(point.x / 2) * 2, 0, 100), y: clamp(Math.round(point.y / 2) * 2, 0, 100) }
    : point;

  const setTool = (tool: Tool) => {
    setActiveTool(tool);
    setLineStart(null);
    setDrawPreview(null);
  };

  const addItemAt = (kind: "table" | "counter" | "label" | "chair", point: Point) => {
    const position = snapPoint(point);
    const items = activeArea.items;
    let item: FloorItem;
    if (kind === "table") {
      item = { id: createId("table"), kind, name: tableDefaultName(items), x: position.x, y: position.y, w: 84, h: 72, shape: "round", chairs: 4 };
    } else if (kind === "counter") {
      item = { id: createId("counter"), kind, name: counterDefaultName(items), x: position.x, y: position.y, w: 154, h: 54 };
    } else if (kind === "label") {
      item = { id: createId("label"), kind, name: "New label", x: position.x, y: position.y };
    } else {
      item = { id: createId("chair"), kind, name: "Chair", x: position.x, y: position.y };
    }
    updateArea(activeArea.id, (area) => ({ ...area, items: [...area.items, item] }));
    setSelectedId(item.id);
    setTool("select");
  };

  const addArea = () => {
    const number = areas.length + 1;
    const area: FloorArea = { id: createId("area"), name: `Area ${number}`, outline: "room", items: [] };
    setAreas((current) => [...current, area]);
    setActiveAreaId(area.id);
    setSelectedId(null);
    setTool("select");
    markDirty();
  };

  const loadExampleLayout = () => {
    updateArea(activeArea.id, (area) => ({ ...area, name: area.name || "Sample dining room", items: makeExampleItems() }));
    setSelectedId(null);
    setTool("select");
    notify("Illustrative sample added. Replace it with your actual floor plan.");
  };

  const deleteSelected = () => {
    if (!selectedItem) return;
    updateArea(activeArea.id, (area) => ({ ...area, items: area.items.filter((item) => item.id !== selectedItem.id) }));
    setSelectedId(null);
  };

  const duplicateSelected = () => {
    if (!selectedItem) return;
    const copy = { ...selectedItem, id: createId(selectedItem.kind), x: clamp(selectedItem.x + 5, 2, 98), y: clamp(selectedItem.y + 5, 2, 98), name: `${selectedItem.name} copy` };
    updateArea(activeArea.id, (area) => ({ ...area, items: [...area.items, copy] }));
    setSelectedId(copy.id);
  };

  const saveLayout = () => {
    if (!storageReady) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(areas));
      setDirty(false);
      setHasSavedLayout(true);
      setSaveMessage(`Saved on this device · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      notify("Table layout saved in this browser.");
    } catch {
      setSaveMessage("Unable to save in this browser");
      notify("Browser storage is unavailable. Your layout was not saved.");
    }
  };

  const goBack = () => {
    if (dirty && !window.confirm("You have unsaved layout changes. Leave without saving?")) return;
    router.push("/pos");
  };

  const handleStageClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest(".tc-floor-object, .tc-vector-hit, .tc-empty-state-button")) return;
    const point = getPoint(event.clientX, event.clientY);
    if (activeTool === "select") {
      setSelectedId(null);
      return;
    }
    if (activeTool === "wall" || activeTool === "flow") {
      if (!lineStart) {
        setLineStart(snapPoint(point));
        return;
      }
      const end = snapPoint(point);
      const kind = activeTool;
      const item: FloorItem = {
        id: createId(kind), kind,
        name: kind === "wall" ? "Wall" : "Flow route",
        x: (lineStart.x + end.x) / 2,
        y: (lineStart.y + end.y) / 2,
        x1: lineStart.x, y1: lineStart.y, x2: end.x, y2: end.y,
      };
      updateArea(activeArea.id, (area) => ({ ...area, items: [...area.items, item] }));
      setSelectedId(item.id);
      setLineStart(null);
      setTool("select");
      return;
    }
    if (activeTool === "table" || activeTool === "counter" || activeTool === "label" || activeTool === "chair") {
      addItemAt(activeTool, point);
    }
  };

  const handleStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeTool !== "zone" || (event.target as HTMLElement).closest(".tc-floor-object, .tc-vector-hit")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = snapPoint({
      x: clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100),
      y: clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100),
    });
    pointerOperationRef.current = {
      kind: "zone", pointerId: event.pointerId, areaId: activeArea.id,
      startClientX: event.clientX, startClientY: event.clientY,
      stageWidth: rect.width, stageHeight: rect.height,
      startX: point.x, startY: point.y, currentX: point.x, currentY: point.y,
    };
    setDrawPreview({ x: point.x, y: point.y, w: 0, h: 0 });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const beginObjectPointer = (event: ReactPointerEvent<HTMLElement>, item: FloorItem) => {
    if (activeTool !== "select" || item.kind === "wall" || item.kind === "flow") return;
    event.preventDefault();
    event.stopPropagation();
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();
    if (!stage || !rect) return;
    setSelectedId(item.id);
    const resizing = (event.target as HTMLElement).closest("[data-resize]") !== null;
    pointerOperationRef.current = {
      kind: resizing ? "resize" : "move",
      pointerId: event.pointerId,
      id: item.id,
      areaId: activeArea.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      stageWidth: rect.width,
      stageHeight: rect.height,
      startX: item.x,
      startY: item.y,
      currentX: item.x,
      currentY: item.y,
      startW: item.w,
      startH: item.h,
    };
    stage.setPointerCapture(event.pointerId);
  };

  const beginVectorPointer = (event: ReactPointerEvent<SVGLineElement>, item: FloorItem) => {
    event.preventDefault();
    event.stopPropagation();
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();
    if (!stage || !rect) return;
    const x1 = item.x1 ?? 20;
    const y1 = item.y1 ?? 20;
    const x2 = item.x2 ?? 80;
    const y2 = item.y2 ?? 80;
    setSelectedId(item.id);
    setActiveTool("select");
    pointerOperationRef.current = {
      kind: "vector", pointerId: event.pointerId, id: item.id, areaId: activeArea.id,
      startClientX: event.clientX, startClientY: event.clientY,
      stageWidth: rect.width, stageHeight: rect.height,
      startX: (x1 + x2) / 2, startY: (y1 + y2) / 2,
      currentX: (x1 + x2) / 2, currentY: (y1 + y2) / 2,
      origin: { x1, y1, x2, y2 },
    };
    stage.setPointerCapture(event.pointerId);
  };

  const handleStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const operation = pointerOperationRef.current;
    if (!operation || operation.pointerId !== event.pointerId) return;
    const dx = event.clientX - operation.startClientX;
    const dy = event.clientY - operation.startClientY;
    if (Math.abs(dx) + Math.abs(dy) > 3) ignoreNextClickRef.current = true;
    if (operation.kind === "zone") {
      const current = getPoint(event.clientX, event.clientY);
      operation.currentX = current.x;
      operation.currentY = current.y;
      const x = Math.min(operation.startX, current.x);
      const y = Math.min(operation.startY, current.y);
      setDrawPreview({ x, y, w: Math.abs(current.x - operation.startX), h: Math.abs(current.y - operation.startY) });
      return;
    }
    if (!operation.id) return;
    if (operation.kind === "vector" && operation.origin) {
      const offsetX = (dx / operation.stageWidth) * 100;
      const offsetY = (dy / operation.stageHeight) * 100;
      const origin = operation.origin;
      updateItem(operation.areaId, operation.id, (item) => ({
        ...item,
        x1: clamp(origin.x1 + offsetX, 0, 100), y1: clamp(origin.y1 + offsetY, 0, 100),
        x2: clamp(origin.x2 + offsetX, 0, 100), y2: clamp(origin.y2 + offsetY, 0, 100),
      }));
      return;
    }
    if (operation.kind === "resize") {
      updateItem(operation.areaId, operation.id, (item) => {
        if (item.kind === "zone") {
          const width = clamp((operation.startW ?? item.w ?? 18) + (dx / operation.stageWidth) * 100, 5, 85);
          const height = clamp((operation.startH ?? item.h ?? 12) + (dy / operation.stageHeight) * 100, 4, 75);
          return { ...item, w: width, h: height };
        }
        const minimumWidth = item.kind === "table" ? 56 : 60;
        const minimumHeight = item.kind === "table" ? 48 : 30;
        return {
          ...item,
          w: clamp((operation.startW ?? item.w ?? 120) + dx, minimumWidth, 500),
          h: clamp((operation.startH ?? item.h ?? 60) + dy, minimumHeight, 220),
        };
      });
      return;
    }
    let x = clamp(operation.startX + (dx / operation.stageWidth) * 100, 1, 99);
    let y = clamp(operation.startY + (dy / operation.stageHeight) * 100, 1, 99);
    if (snapEnabled) {
      x = clamp(Math.round(x / 2) * 2, 0, 100);
      y = clamp(Math.round(y / 2) * 2, 0, 100);
    }
    operation.currentX = x;
    operation.currentY = y;
    updateItem(operation.areaId, operation.id, (item) => ({ ...item, x, y }));
  };

  const handleStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const operation = pointerOperationRef.current;
    if (!operation || operation.pointerId !== event.pointerId) return;
    if (operation.kind === "zone") {
      const width = Math.abs(operation.currentX - operation.startX);
      const height = Math.abs(operation.currentY - operation.startY);
      if (width > 2 && height > 2) {
        const index = activeArea.items.filter((item) => item.kind === "zone").length + 1;
        const item: FloorItem = {
          id: createId("zone"), kind: "zone", name: `Area block ${index}`,
          x: (operation.startX + operation.currentX) / 2,
          y: (operation.startY + operation.currentY) / 2,
          w: width, h: height,
        };
        updateArea(operation.areaId, (area) => ({ ...area, items: [...area.items, item] }));
        setSelectedId(item.id);
        setTool("select");
      }
      setDrawPreview(null);
    }
    pointerOperationRef.current = null;
  };

  const handleObjectClick = (event: ReactMouseEvent<HTMLDivElement>, item: FloorItem) => {
    event.stopPropagation();
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    if (activeTool === "chair") {
      if (item.kind === "table") {
        updateItem(activeArea.id, item.id, (current) => ({ ...current, chairs: Math.min(12, (current.chairs ?? 0) + 1) }));
        setSelectedId(item.id);
        notify("Chair added around the table.");
      } else {
        notify("Choose a table to add a chair around it.");
      }
      return;
    }
    if (activeTool === "select") setSelectedId(item.id);
  };

  const handleAreaName = (event: ChangeEvent<HTMLInputElement>) => {
    const name = event.target.value.slice(0, 60);
    updateArea(activeArea.id, (area) => ({ ...area, name }));
  };

  const handleAreaOutline = (event: ChangeEvent<HTMLSelectElement>) => {
    const outline = event.target.value as AreaOutline;
    updateArea(activeArea.id, (area) => ({ ...area, outline }));
  };

  const goToArea = (area: FloorArea) => {
    setActiveAreaId(area.id);
    setSelectedId(null);
    setTool("select");
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const isEditing = target.matches("input, select, textarea, [contenteditable='true']");
    if (event.key === "Escape" && lineStart) {
      setLineStart(null);
      setTool("select");
      return;
    }
    if (!isEditing && (event.key === "Delete" || event.key === "Backspace") && selectedItem) {
      event.preventDefault();
      deleteSelected();
    }
  };

  const objectName = (item: FloorItem) => item.name.trim() || ITEM_LABELS[item.kind];

  return (
    <div className="tc-screen" onKeyDown={onKeyDown}>
      <header className="tc-topbar">
        <button className="tc-back-button" type="button" onClick={goBack} aria-label="Back to Point of Sale">
          <span aria-hidden="true">←</span><span>Back to POS</span>
        </button>
        <span className="tc-brand-icon" aria-hidden="true">▦</span>
        <div className="tc-page-title">
          <h1>Table Configuration</h1>
          <p>Arrange your floor plan from a top-down view</p>
        </div>
        <div className="tc-top-spacer" />
        <span className={`tc-save-state ${dirty ? "is-dirty" : ""}`} role="status">{saveMessage}</span>
        <button className="tc-action-button" type="button" onClick={goBack}>Cancel</button>
        <button className="tc-action-button tc-primary-button" type="button" onClick={saveLayout} disabled={!storageReady || !dirty}>
          <span aria-hidden="true">✓</span> Save layout
        </button>
      </header>

      <div className="tc-local-note">
        <span aria-hidden="true">ⓘ</span>
        <span>Example items are illustrative only. Layouts save in this browser; they are not shared across devices or connected to live POS table records.</span>
      </div>

      <nav className="tc-area-bar" aria-label="Dining areas">
        <div className="tc-area-tabs" role="tablist" aria-label="Floor areas">
          {areas.map((area) => (
            <button key={area.id} className={`tc-area-tab ${area.id === activeArea.id ? "is-active" : ""}`} type="button" role="tab" aria-selected={area.id === activeArea.id} onClick={() => goToArea(area)}>
              <span>{area.name || "Untitled area"}</span><small>{area.items.filter((item) => item.kind === "table").length}</small>
            </button>
          ))}
        </div>
        <button className="tc-add-area" type="button" onClick={addArea}><span aria-hidden="true">＋</span> Add area</button>
        <div className="tc-area-meta"><strong>{activeArea.items.length}</strong> objects <span>·</span> <strong>{tableCount}</strong> tables <span>·</span> <strong>{chairCount}</strong> chairs</div>
      </nav>

      <main className="tc-workspace">
        <aside className="tc-left-panel" aria-label="Layout tools and layers">
          <section className="tc-panel-section">
            <h2 className="tc-section-heading">Build your floor <small>TOOLS</small></h2>
            <div className="tc-tool-grid">
              {TOOLS.map((tool) => (
                <button key={tool.value} className={`tc-tool ${activeTool === tool.value ? "is-active" : ""}`} type="button" aria-pressed={activeTool === tool.value} onClick={() => setTool(tool.value)} title={`${tool.label}: ${tool.hint}`}>
                  <span className="tc-tool-top"><span className="tc-tool-icon" aria-hidden="true">{tool.icon}</span><span className="tc-tool-name">{tool.label}</span></span>
                  <span className="tc-tool-hint">{tool.hint}</span>
                </button>
              ))}
            </div>
            <p className="tc-tool-guide"><strong>{TOOLS.find((tool) => tool.value === activeTool)?.label}</strong> · {TOOLS.find((tool) => tool.value === activeTool)?.hint}. Select an object to edit its name and details.</p>
          </section>
          <section className="tc-panel-section tc-layer-section">
            <h2 className="tc-section-heading">Layers <small>{activeArea.items.length}</small></h2>
            {layerItems.length ? (
              <div className="tc-layer-list">
                {layerItems.map((item) => (
                  <button key={item.id} className={`tc-layer-row ${item.id === selectedId ? "is-selected" : ""}`} type="button" onClick={() => { setSelectedId(item.id); setTool("select"); }}>
                    <span className="tc-layer-symbol" aria-hidden="true">{ITEM_ICONS[item.kind]}</span>
                    <span className="tc-layer-name">{objectName(item)}</span>
                    <span className="tc-layer-kind">{ITEM_LABELS[item.kind]}</span>
                  </button>
                ))}
              </div>
            ) : <p className="tc-empty-layers">No objects yet. Choose a tool to start.</p>}
          </section>
        </aside>

        <section className="tc-canvas-shell" aria-label="Top-down floor plan editor">
          <div className="tc-canvas-toolbar">
            <span className="tc-canvas-title">{activeArea.name || "Untitled area"}</span>
            <button className="tc-canvas-toggle" type="button" aria-pressed={gridEnabled} onClick={() => setGridEnabled((current) => !current)}><span aria-hidden="true">▦</span> Grid</button>
            <button className="tc-canvas-toggle" type="button" aria-pressed={snapEnabled} onClick={() => setSnapEnabled((current) => !current)}><span aria-hidden="true">⌗</span> Snap</button>
            <span className="tc-toolbar-spacer" />
            <button className="tc-canvas-toggle tc-zoom-control" type="button" aria-label="Zoom out" onClick={() => setZoom((current) => clamp(current - 10, 70, 130))}>−</button>
            <span className="tc-zoom-label">{zoom}%</span>
            <button className="tc-canvas-toggle tc-zoom-control" type="button" aria-label="Zoom in" onClick={() => setZoom((current) => clamp(current + 10, 70, 130))}>＋</button>
            <button className="tc-canvas-toggle" type="button" onClick={() => setZoom(100)}>Reset</button>
            <button className="tc-canvas-toggle tc-delete-button" type="button" disabled={!selectedItem} onClick={deleteSelected} aria-label="Delete selected object">⌫</button>
          </div>

          <div className="tc-canvas-viewport">
            <div className="tc-stage-frame" style={{ width: Math.round(960 * zoom / 100), height: Math.round(600 * zoom / 100) }}>
              <div
                ref={stageRef}
                className={`tc-stage ${gridEnabled ? "" : "tc-grid-off"}`}
                data-outline={activeArea.outline}
                style={{ width: Math.round(960 * zoom / 100), height: Math.round(600 * zoom / 100) }}
                onClick={handleStageClick}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                aria-label={`${activeArea.name} top-down floor layout`}
              >
                <div className="tc-room-boundary" aria-hidden="true" />
                <span className="tc-room-name">{activeArea.name || "Untitled area"}</span>
                <span className="tc-room-entry" aria-hidden="true">Entry</span>

                <svg className="tc-vector-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Walls and flow routes">
                  <defs>
                    <marker id="tc-flow-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L6,3 L0,6 z" fill="#739277" /></marker>
                  </defs>
                  {activeArea.items.filter((item) => item.kind === "wall" || item.kind === "flow").map((item) => {
                    const selected = item.id === selectedId;
                    const isFlow = item.kind === "flow";
                    return (
                      <g key={item.id} className={`tc-vector-group ${selected ? "is-selected" : ""}`}>
                        <line className={`tc-vector-visible ${isFlow ? "is-flow" : "is-wall"}`} x1={item.x1 ?? 20} y1={item.y1 ?? 20} x2={item.x2 ?? 80} y2={item.y2 ?? 80} markerEnd={isFlow ? "url(#tc-flow-arrow)" : undefined} />
                        <line className="tc-vector-hit" x1={item.x1 ?? 20} y1={item.y1 ?? 20} x2={item.x2 ?? 80} y2={item.y2 ?? 80} onPointerDown={(event) => beginVectorPointer(event, item)} onClick={(event) => { event.stopPropagation(); if (ignoreNextClickRef.current) { ignoreNextClickRef.current = false; return; } setSelectedId(item.id); setTool("select"); }} aria-label={objectName(item)} />
                      </g>
                    );
                  })}
                </svg>

                {activeArea.items.filter((item) => item.kind !== "wall" && item.kind !== "flow").map((item) => {
                  const selected = item.id === selectedId;
                  if (item.kind === "table") {
                    const chairCountForTable = clamp(item.chairs ?? 4, 0, 12);
                    const width = item.w ?? 84;
                    const height = item.h ?? 72;
                    return (
                      <div key={item.id} className={`tc-floor-object tc-table-object ${selected ? "is-selected" : ""}`} style={{ left: `${item.x}%`, top: `${item.y}%`, width, height }} onPointerDown={(event) => beginObjectPointer(event, item)} onClick={(event) => handleObjectClick(event, item)}>
                        {Array.from({ length: chairCountForTable }, (_, index) => {
                          const angle = -90 + (360 / Math.max(chairCountForTable, 1)) * index;
                          const radians = angle * Math.PI / 180;
                          const dx = Math.cos(radians) * (width / 2 + 12);
                          const dy = Math.sin(radians) * (height / 2 + 12);
                          return <span key={index} className="tc-chair-mark" aria-hidden="true" style={{ left: `calc(50% + ${dx.toFixed(1)}px)`, top: `calc(50% + ${dy.toFixed(1)}px)`, transform: `translate(-50%, -50%) rotate(${angle + 90}deg)` }} />;
                        })}
                        <button className={`tc-table-surface tc-shape-${item.shape ?? "round"}`} type="button" tabIndex={-1} aria-label={`${objectName(item)}, ${chairCountForTable} chairs`}>
                          <strong>{objectName(item)}</strong><small>{chairCountForTable} chairs</small>
                        </button>
                        {selected && <span className="tc-resize-handle" data-resize aria-label="Resize table" />}
                      </div>
                    );
                  }
                  if (item.kind === "counter") {
                    return <div key={item.id} className={`tc-floor-object tc-counter-object ${selected ? "is-selected" : ""}`} style={{ left: `${item.x}%`, top: `${item.y}%`, width: item.w ?? 154, height: item.h ?? 54 }} onPointerDown={(event) => beginObjectPointer(event, item)} onClick={(event) => handleObjectClick(event, item)}><strong>{objectName(item)}</strong><small>Fixture</small>{selected && <span className="tc-resize-handle" data-resize aria-label="Resize counter" />}</div>;
                  }
                  if (item.kind === "zone") {
                    return <div key={item.id} className={`tc-floor-object tc-zone-object ${selected ? "is-selected" : ""}`} style={{ left: `${item.x}%`, top: `${item.y}%`, width: `${item.w ?? 18}%`, height: `${item.h ?? 12}%` }} onPointerDown={(event) => beginObjectPointer(event, item)} onClick={(event) => handleObjectClick(event, item)}>{objectName(item)}{selected && <span className="tc-resize-handle" data-resize aria-label="Resize area block" />}</div>;
                  }
                  if (item.kind === "label") {
                    return <div key={item.id} className={`tc-floor-object tc-label-object ${selected ? "is-selected" : ""}`} style={{ left: `${item.x}%`, top: `${item.y}%` }} onPointerDown={(event) => beginObjectPointer(event, item)} onClick={(event) => handleObjectClick(event, item)}>{objectName(item)}</div>;
                  }
                  return <div key={item.id} className={`tc-floor-object tc-loose-chair ${selected ? "is-selected" : ""}`} style={{ left: `${item.x}%`, top: `${item.y}%` }} onPointerDown={(event) => beginObjectPointer(event, item)} onClick={(event) => handleObjectClick(event, item)} aria-label="Chair">♧</div>;
                })}

                {drawPreview && <div className="tc-draw-preview" style={{ left: `${drawPreview.x}%`, top: `${drawPreview.y}%`, width: `${drawPreview.w}%`, height: `${drawPreview.h}%` }} aria-hidden="true" />}
                {lineStart && <span className="tc-line-start" style={{ left: `${lineStart.x}%`, top: `${lineStart.y}%` }} aria-hidden="true" />}
                {!activeArea.items.length && (
                  <div className="tc-empty-state">
                    <span className="tc-empty-icon" aria-hidden="true">⌂</span>
                    <strong>Start your floor plan</strong>
                    <span>Choose a tool to add tables, fixtures, walls and routes.</span>
                    <button className="tc-empty-state-button" type="button" onClick={loadExampleLayout}>Load illustrative sample</button>
                    <small>Sample objects are examples only—not saved restaurant data.</small>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="tc-canvas-footnote"><span>{activeTool === "wall" || activeTool === "flow" ? "Click two points on the canvas to finish the line." : activeTool === "zone" ? "Drag across the canvas to draw a resizable block." : "Drag objects to arrange them. Select an object to resize or edit it."}</span><span>{snapEnabled ? "Snap on" : "Snap off"} · {gridEnabled ? "Grid on" : "Grid off"}</span></div>
        </section>

        <aside className="tc-right-panel" aria-label="Properties and selected object">
          <section className="tc-panel-section tc-inspector-section" aria-live="polite">
            <h2 className="tc-section-heading">Properties <small>{selectedItem ? ITEM_LABELS[selectedItem.kind] : "AREA"}</small></h2>
            {!selectedItem ? (
              <>
                <label className="tc-field"><span>Area name</span><input type="text" maxLength={60} value={activeArea.name} onChange={handleAreaName} placeholder="Dining room" /></label>
                <label className="tc-field"><span>Room outline</span><select value={activeArea.outline} onChange={handleAreaOutline}><option value="room">Rectangle</option><option value="l">L-shaped</option><option value="wide">Wide room</option></select></label>
                <p className="tc-inspector-hint">This area contains {activeArea.items.length} objects. Use the tools to draw and arrange the floor.</p>
              </>
            ) : (
              <>
                <div className="tc-selected-summary"><span className="tc-selected-icon" aria-hidden="true">{ITEM_ICONS[selectedItem.kind]}</span><span><strong>{objectName(selectedItem)}</strong><small>{ITEM_LABELS[selectedItem.kind]}</small></span></div>
                <label className="tc-field"><span>{selectedItem.kind === "counter" ? "Fixture name" : selectedItem.kind === "zone" ? "Area block name" : selectedItem.kind === "table" ? "Table name" : "Name"}</span><input type="text" maxLength={60} value={selectedItem.name} onChange={(event) => updateSelectedItem({ name: event.target.value })} /></label>
                {selectedItem.kind === "table" && (
                  <>
                    <div className="tc-field"><span>Table shape</span><div className="tc-shape-options" role="group" aria-label="Table shape">{SHAPES.map((shape) => <button key={shape.value} className={selectedItem.shape === shape.value ? "is-active" : ""} type="button" aria-pressed={selectedItem.shape === shape.value} onClick={() => updateSelectedItem({ shape: shape.value })}>{shape.label}</button>)}</div></div>
                    <div className="tc-field"><span>Chairs around table</span><div className="tc-stepper"><button type="button" aria-label="Remove a chair" disabled={(selectedItem.chairs ?? 0) <= 0} onClick={() => updateSelectedItem({ chairs: Math.max(0, (selectedItem.chairs ?? 0) - 1) })}>−</button><strong>{selectedItem.chairs ?? 0}</strong><button type="button" aria-label="Add a chair" disabled={(selectedItem.chairs ?? 0) >= 12} onClick={() => updateSelectedItem({ chairs: Math.min(12, (selectedItem.chairs ?? 0) + 1) })}>＋</button></div></div>
                  </>
                )}
                {(selectedItem.kind === "zone" || selectedItem.kind === "counter" || selectedItem.kind === "table") && <p className="tc-inspector-hint">Drag the small corner handle on the selected object to stretch it.</p>}
                {selectedItem.kind === "chair" && <p className="tc-inspector-hint">This is a single chair. Drag it to position, or delete it.</p>}
                <div className="tc-object-actions"><button type="button" onClick={duplicateSelected}>Duplicate</button><button className="is-danger" type="button" onClick={deleteSelected}>Delete</button></div>
              </>
            )}
          </section>
          <section className="tc-panel-section tc-layer-section tc-save-info">
            <h2 className="tc-section-heading">Layout storage</h2>
            <p>{hasSavedLayout ? "A layout is saved in this browser." : "No layout has been saved in this browser yet."}</p>
            <small>Saving here does not update server data or other POS devices.</small>
          </section>
        </aside>
      </main>

      {toast && <div className="tc-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}
