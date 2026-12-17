"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type Konva from "konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { Arc, Circle, Ellipse, Group, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import type { DesignerElement, DesignerTool, DrawingKind, FloorPlanCanvasProps, Point, Selection, TableCanvasItem } from "./types";

const GRID_STEP = 64;
const MIN_SCALE = 0.12;
const MAX_SCALE = 4.5;
const clampScale = (value: number) => Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
const selectionNodeId = (selection: Selection) => selection ? `${selection.kind}:${selection.id}` : "";
const isDrawingTool = (tool: DesignerTool): tool is DesignerElement["kind"] => ["zone", "rectangle", "circle", "line", "wall", "partition", "door", "window"].includes(tool);

function pointerWorld(stage: Konva.Stage | null): Point | null {
  const pointer = stage?.getPointerPosition();
  if (!stage || !pointer) return null;
  const transform = stage.getAbsoluteTransform().copy().invert();
  return transform.point(pointer);
}

function visibleGrid(viewport: FloorPlanCanvasProps["viewport"], width: number, height: number) {
  const scale = Math.max(MIN_SCALE, viewport.scale);
  const left = (-viewport.x) / scale;
  const top = (-viewport.y) / scale;
  const right = (width - viewport.x) / scale;
  const bottom = (height - viewport.y) / scale;
  const startX = Math.floor(left / GRID_STEP) * GRID_STEP;
  const startY = Math.floor(top / GRID_STEP) * GRID_STEP;
  const lines: Array<{ key: string; points: number[]; strong: boolean }> = [];
  for (let x = startX; x <= right + GRID_STEP; x += GRID_STEP) {
    const strong = Math.round(x / GRID_STEP) % 4 === 0;
    lines.push({ key: `v-${x}`, points: [x, top - GRID_STEP, x, bottom + GRID_STEP], strong });
  }
  for (let y = startY; y <= bottom + GRID_STEP; y += GRID_STEP) {
    const strong = Math.round(y / GRID_STEP) % 4 === 0;
    lines.push({ key: `h-${y}`, points: [left - GRID_STEP, y, right + GRID_STEP, y], strong });
  }
  return lines;
}

function itemLabel(item: DesignerElement) {
  if (!item.label.trim()) return null;
  const textWidth = Math.max(65, Math.abs(item.width));
  return (
    <Text
      x={Math.min(0, item.width)}
      y={Math.min(0, item.height) + Math.max(5, Math.abs(item.height) / 2 - 8)}
      width={textWidth}
      height={20}
      text={item.label}
      align="center"
      verticalAlign="middle"
      fontFamily="Inter, Segoe UI, Arial, sans-serif"
      fontSize={13}
      fontStyle="bold"
      fill="#45301D"
      listening={false}
      ellipsis
    />
  );
}

function renderElementBody(item: DesignerElement, scale: number) {
  const width = Math.max(4, Math.abs(item.width));
  const height = Math.max(4, Math.abs(item.height));
  const common = { stroke: item.stroke, strokeWidth: Math.max(1, item.strokeWidth), lineCap: "round" as const, lineJoin: "round" as const };
  if (item.kind === "zone") {
    return <Rect x={0} y={0} width={width} height={height} cornerRadius={10} fill={item.fill} stroke={item.stroke} strokeWidth={item.strokeWidth} />;
  }
  if (item.kind === "rectangle") {
    return <Rect x={0} y={0} width={width} height={height} cornerRadius={7} fill={item.fill} {...common} />;
  }
  if (item.kind === "circle") {
    return <Ellipse x={width / 2} y={height / 2} radiusX={width / 2} radiusY={height / 2} fill={item.fill} {...common} />;
  }
  if (item.kind === "freehand") {
    return <Line points={item.points ?? []} tension={0.38} stroke={item.stroke} strokeWidth={Math.max(2, item.strokeWidth)} lineCap="round" lineJoin="round" hitStrokeWidth={Math.max(34 / scale, item.strokeWidth)} />;
  }
  if (item.kind === "line" || item.kind === "wall" || item.kind === "partition") {
    const strokeWidth = item.kind === "wall" ? Math.max(10, item.strokeWidth) : item.kind === "partition" ? Math.max(5, item.strokeWidth) : item.strokeWidth;
    return <Line points={item.points ?? [0, 0, item.width, item.height]} stroke={item.stroke} strokeWidth={strokeWidth} dash={item.kind === "partition" ? [14, 9] : undefined} lineCap="round" lineJoin="round" hitStrokeWidth={Math.max(38 / scale, strokeWidth)} />;
  }
  if (item.kind === "door") {
    const radius = Math.max(22, Math.min(width, height || width));
    const sign = item.height < 0 ? -1 : 1;
    return (
      <>
        <Line points={[0, 0, item.width, item.height]} stroke="#FAF7F2" strokeWidth={Math.max(18, item.strokeWidth + 9)} lineCap="butt" />
        <Line points={[0, 0, item.width, item.height]} stroke={item.stroke} strokeWidth={Math.max(2, item.strokeWidth)} lineCap="round" hitStrokeWidth={40 / scale} />
        <Arc x={0} y={0} innerRadius={radius - 1} outerRadius={radius} angle={90} rotation={sign < 0 ? 180 : 0} stroke={item.stroke} strokeWidth={2} listening={false} />
      </>
    );
  }
  return (
    <>
      <Line points={[0, 0, item.width, item.height]} stroke="#FAF7F2" strokeWidth={Math.max(18, item.strokeWidth + 10)} lineCap="butt" />
      <Line points={[0, -4 / scale, item.width, item.height - 4 / scale]} {...common} listening={false} />
      <Line points={[0, 4 / scale, item.width, item.height + 4 / scale]} stroke="#6F94A6" strokeWidth={Math.max(1.4, item.strokeWidth * .72)} lineCap="butt" hitStrokeWidth={38 / scale} />
    </>
  );
}

function itemBoundsCenter(item: DesignerElement) {
  return { x: item.x + item.width / 2, y: item.y + item.height / 2 };
}

function RenderDraft({ draft, scale }: { draft: { kind: DrawingKind | "freehand"; start: Point; end: Point; points: number[] }; scale: number }) {
  if (draft.kind === "freehand") return <Line x={draft.start.x} y={draft.start.y} points={draft.points} tension={.38} stroke="#8B5E3C" strokeWidth={4 / scale} lineCap="round" lineJoin="round" listening={false} />;
  const x = Math.min(draft.start.x, draft.end.x);
  const y = Math.min(draft.start.y, draft.end.y);
  const width = Math.max(8, Math.abs(draft.end.x - draft.start.x));
  const height = Math.max(8, Math.abs(draft.end.y - draft.start.y));
  const fill = draft.kind === "rectangle" || draft.kind === "circle" || draft.kind === "zone" ? "rgba(139,94,60,.16)" : undefined;
  if (draft.kind === "rectangle" || draft.kind === "zone") return <Rect x={x} y={y} width={width} height={height} fill={fill} stroke="#8B5E3C" strokeWidth={2.5 / scale} dash={draft.kind === "zone" ? [9 / scale, 6 / scale] : undefined} listening={false} />;
  if (draft.kind === "circle") return <Ellipse x={x + width / 2} y={y + height / 2} radiusX={width / 2} radiusY={height / 2} fill={fill} stroke="#8B5E3C" strokeWidth={2.5 / scale} listening={false} />;
  const points = [draft.start.x, draft.start.y, draft.end.x, draft.end.y];
  return <Line points={points} stroke="#8B5E3C" strokeWidth={(draft.kind === "wall" ? 10 : draft.kind === "partition" ? 5 : 2.5) / scale} dash={draft.kind === "partition" ? [12 / scale, 8 / scale] : undefined} lineCap="round" listening={false} />;
}

function TableShapeView({ table }: { table: TableCanvasItem }) {
  const radius = Math.min(table.width, table.height) / 2;
  if (table.shape === "circle") return <Ellipse x={0} y={0} radiusX={table.width / 2} radiusY={table.height / 2} fill={table.fill} stroke={table.stroke} strokeWidth={2.5} />;
  if (table.shape === "oval") return <Ellipse x={0} y={0} radiusX={table.width / 2} radiusY={table.height / 2} fill={table.fill} stroke={table.stroke} strokeWidth={2.5} />;
  if (table.shape === "capsule") return <Rect x={-table.width / 2} y={-table.height / 2} width={table.width} height={table.height} cornerRadius={Math.min(table.width, table.height) / 2} fill={table.fill} stroke={table.stroke} strokeWidth={2.5} />;
  if (table.shape === "rounded-square") return <Rect x={-table.width / 2} y={-table.height / 2} width={table.width} height={table.height} cornerRadius={Math.max(12, radius * .2)} fill={table.fill} stroke={table.stroke} strokeWidth={2.5} />;
  return <Rect x={-table.width / 2} y={-table.height / 2} width={table.width} height={table.height} cornerRadius={8} fill={table.fill} stroke={table.stroke} strokeWidth={2.5} />;
}

export default function FloorPlanKonvaCanvas(props: FloorPlanCanvasProps) {
  const {
    width,
    height,
    layout,
    visibleTables,
    selected,
    tool,
    gridEnabled,
    spaceHeld,
    viewport,
    pendingTableKey,
    boundaryDraft,
    onViewportChange,
    onSelect,
    onUpdateBoundaryPoint,
    onAddBoundaryPoint,
    onDrawBoundaryPoint,
    onCreateDrawing,
    onUpdateElement,
    onUpdateTable,
    onPlacePendingTable,
  } = props;
  const stageRef = useRef<Konva.Stage | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const nodeRefs = useRef<Map<string, Konva.Group>>(new Map());
  const panRef = useRef<{ screen: Point; view: { x: number; y: number } } | null>(null);
  const pinchRef = useRef<{ distance: number; scale: number; world: Point } | null>(null);
  const edgeDragRef = useRef<{ index: number; screenStart: Point; viewStart: { x: number; y: number }; worldStart: Point; first: Point; second: Point } | null>(null);
  const draftRef = useRef<{ kind: DrawingKind | "freehand"; start: Point; end: Point; points: number[] } | null>(null);
  const [drawingDraft, setDrawingDraft] = useState<{ kind: DrawingKind | "freehand"; start: Point; end: Point; points: number[] } | null>(null);

  const grid = gridEnabled ? visibleGrid(viewport, width, height) : [];
  const boundaryFlat = layout.boundary.flatMap((point) => [point.x, point.y]);
  const selectedNode = selectionNodeId(selected);
  const selectedTable = selected?.kind === "table" ? visibleTables.find((table) => table.recordKey === selected.id) : null;
  const selectedElement = selected?.kind === "element" ? layout.elements.find((element) => element.id === selected.id) : null;
  const selectedIsLocked = Boolean(selectedTable?.locked || selectedElement?.locked || (selected?.kind === "boundary" && layout.boundaryStyle.locked));

  useEffect(() => {
    const transformer = transformerRef.current;
    const node = selected && selected.kind !== "boundary" && !selectedIsLocked ? nodeRefs.current.get(selectedNode) : null;
    if (!transformer) return;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selected, selectedNode, selectedIsLocked, layout.elements, visibleTables]);

  const getWorld = useCallback(() => pointerWorld(stageRef.current), []);

  const applyZoom = useCallback((nextScaleValue: number, anchor?: Point) => {
    const nextScale = clampScale(nextScaleValue);
    const point = anchor ?? { x: width / 2, y: height / 2 };
    const world = { x: (point.x - viewport.x) / viewport.scale, y: (point.y - viewport.y) / viewport.scale };
    onViewportChange({ x: point.x - world.x * nextScale, y: point.y - world.y * nextScale, scale: nextScale });
  }, [height, onViewportChange, viewport, width]);

  const handleWheel = useCallback((event: KonvaEventObject<WheelEvent>) => {
    event.evt.preventDefault();
    const stage = stageRef.current;
    const pointer = stage?.getPointerPosition();
    if (!pointer) return;
    const factor = event.evt.deltaY > 0 ? 0.9 : 1.1;
    applyZoom(viewport.scale * factor, pointer);
  }, [applyZoom, viewport.scale]);

  const startPan = useCallback((screen: Point) => {
    panRef.current = { screen, view: { x: viewport.x, y: viewport.y } };
  }, [viewport.x, viewport.y]);

  const pointerDown = useCallback((event: KonvaEventObject<MouseEvent>) => {
    const stage = stageRef.current;
    const world = getWorld();
    const screen = stage?.getPointerPosition();
    if (!stage || !world || !screen) return;
    const targetId = event.target.id();
    const targetIsCanvas = event.target === stage;
    const targetIsBoundary = targetId === "floor-boundary" || targetId === "floor-boundary-hit-area";
    const targetIsDrawingSurface = targetIsCanvas || targetIsBoundary;

    if (tool === "boundary-draw" && targetIsDrawingSurface) {
      event.evt.preventDefault();
      const snapped = { x: Math.round(world.x / 8) * 8, y: Math.round(world.y / 8) * 8 };
      onDrawBoundaryPoint(snapped);
      return;
    }
    if (tool === "boundary-add" && (targetIsCanvas || targetIsBoundary)) {
      event.evt.preventDefault();
      onAddBoundaryPoint(world);
      return;
    }
    if (pendingTableKey && targetIsDrawingSurface) {
      onPlacePendingTable(world);
      return;
    }
    if (tool === "pen" && targetIsDrawingSurface) {
      event.evt.preventDefault();
      const draft = { kind: "freehand" as const, start: world, end: world, points: [0, 0] };
      draftRef.current = draft;
      setDrawingDraft(draft);
      return;
    }
    if (isDrawingTool(tool) && targetIsDrawingSurface) {
      event.evt.preventDefault();
      const draft = { kind: tool, start: world, end: world, points: [0, 0, 0, 0] };
      draftRef.current = draft;
      setDrawingDraft(draft);
      return;
    }
    if (tool === "select" || tool === "pan" || spaceHeld || event.evt.button === 1) {
      if (targetIsCanvas || targetIsBoundary) {
        event.evt.preventDefault();
        panRef.current = { screen, view: { x: viewport.x, y: viewport.y } };
        onSelect(null);
      }
      return;
    }
    if (targetIsCanvas) onSelect(null);
  }, [getWorld, onAddBoundaryPoint, onDrawBoundaryPoint, onPlacePendingTable, onSelect, pendingTableKey, spaceHeld, tool, viewport.x, viewport.y]);

  const pointerMove = useCallback(() => {
    const stage = stageRef.current;
    const screen = stage?.getPointerPosition();
    const world = getWorld();
    if (!screen || !world) return;

    if (panRef.current) {
      const pan = panRef.current;
      onViewportChange({ ...viewport, x: pan.view.x + screen.x - pan.screen.x, y: pan.view.y + screen.y - pan.screen.y });
      return;
    }
    if (edgeDragRef.current) {
      const drag = edgeDragRef.current;
      const currentWorld = {
        x: (screen.x - drag.viewStart.x) / viewport.scale,
        y: (screen.y - drag.viewStart.y) / viewport.scale,
      };
      const delta = { x: currentWorld.x - drag.worldStart.x, y: currentWorld.y - drag.worldStart.y };
      const count = layout.boundary.length;
      onUpdateBoundaryPoint(drag.index, { x: drag.first.x + delta.x, y: drag.first.y + delta.y });
      onUpdateBoundaryPoint((drag.index + 1) % count, { x: drag.second.x + delta.x, y: drag.second.y + delta.y });
      return;
    }
    if (draftRef.current) {
      const draft = draftRef.current;
      if (draft.kind === "freehand") {
        const previous = draft.points.length >= 2 ? { x: draft.start.x + draft.points[draft.points.length - 2], y: draft.start.y + draft.points[draft.points.length - 1] } : draft.start;
        if (Math.hypot(world.x - previous.x, world.y - previous.y) >= 4 / viewport.scale) draft.points.push(world.x - draft.start.x, world.y - draft.start.y);
      }
      draft.end = world;
      setDrawingDraft({ ...draft, points: [...draft.points] });
    }
  }, [getWorld, layout.boundary.length, onUpdateBoundaryPoint, onViewportChange, viewport]);

  const finishDraft = useCallback(() => {
    const draft = draftRef.current;
    if (!draft) return;
    draftRef.current = null;
    setDrawingDraft(null);
    if (draft.kind === "freehand") {
      if (draft.points.length < 4) return;
      const xs = draft.points.filter((_, index) => index % 2 === 0);
      const ys = draft.points.filter((_, index) => index % 2 === 1);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);
      const points = draft.points.map((value, index) => value - (index % 2 === 0 ? minX : minY));
      onCreateDrawing({ kind: "freehand", x: draft.start.x + minX, y: draft.start.y + minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), points });
      return;
    }
    const x = Math.min(draft.start.x, draft.end.x);
    const y = Math.min(draft.start.y, draft.end.y);
    const width = Math.max(8, Math.abs(draft.end.x - draft.start.x));
    const height = Math.max(8, Math.abs(draft.end.y - draft.start.y));
    const points = [draft.start.x - x, draft.start.y - y, draft.end.x - x, draft.end.y - y];
    onCreateDrawing({ kind: draft.kind, x, y, width, height, points });
  }, [onCreateDrawing]);

  const pointerUp = useCallback(() => {
    panRef.current = null;
    edgeDragRef.current = null;
    finishDraft();
  }, [finishDraft]);

  const touchStart = useCallback((event: KonvaEventObject<TouchEvent>) => {
    const stage = stageRef.current;
    const touches = event.evt.touches;
    if (touches.length >= 2 && stage) {
      event.evt.preventDefault();
      const first = { x: touches[0].clientX, y: touches[0].clientY };
      const second = { x: touches[1].clientX, y: touches[1].clientY };
      const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      const rect = stage.container().getBoundingClientRect();
      const localCenter = { x: center.x - rect.left, y: center.y - rect.top };
      pinchRef.current = {
        distance: Math.hypot(first.x - second.x, first.y - second.y),
        scale: viewport.scale,
        world: { x: (localCenter.x - viewport.x) / viewport.scale, y: (localCenter.y - viewport.y) / viewport.scale },
      };
      panRef.current = null;
      draftRef.current = null;
      setDrawingDraft(null);
      return;
    }
    const targetId = event.target.id();
    const targetIsCanvas = event.target === stage;
    const targetIsBoundary = targetId === "floor-boundary" || targetId === "floor-boundary-hit-area";
    if (touches.length === 1 && (targetIsCanvas || targetIsBoundary)) {
      const world = getWorld();
      const screen = stage?.getPointerPosition();
      if (!world || !screen) return;
      if (tool === "boundary-draw") {
        event.evt.preventDefault();
        const snapped = { x: Math.round(world.x / 8) * 8, y: Math.round(world.y / 8) * 8 };
        onDrawBoundaryPoint(snapped);
      } else if (tool === "boundary-add") {
        event.evt.preventDefault();
        onAddBoundaryPoint(world);
      } else if (pendingTableKey) {
        event.evt.preventDefault();
        onPlacePendingTable(world);
      } else if (tool === "pen") {
        event.evt.preventDefault();
        const draft = { kind: "freehand" as const, start: world, end: world, points: [0, 0] };
        draftRef.current = draft;
        setDrawingDraft(draft);
      } else if (isDrawingTool(tool)) {
        event.evt.preventDefault();
        const draft = { kind: tool, start: world, end: world, points: [0, 0, 0, 0] };
        draftRef.current = draft;
        setDrawingDraft(draft);
      } else if (tool === "select" || tool === "pan") {
        startPan(screen);
        onSelect(null);
      }
    }
  }, [getWorld, onAddBoundaryPoint, onDrawBoundaryPoint, onPlacePendingTable, onSelect, pendingTableKey, startPan, tool, viewport]);

  const touchMove = useCallback((event: KonvaEventObject<TouchEvent>) => {
    const touches = event.evt.touches;
    const stage = stageRef.current;
    if (touches.length >= 2 && pinchRef.current && stage) {
      event.evt.preventDefault();
      const first = { x: touches[0].clientX, y: touches[0].clientY };
      const second = { x: touches[1].clientX, y: touches[1].clientY };
      const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      const rect = stage.container().getBoundingClientRect();
      const localCenter = { x: center.x - rect.left, y: center.y - rect.top };
      const nextScale = clampScale(pinchRef.current.scale * Math.hypot(first.x - second.x, first.y - second.y) / Math.max(1, pinchRef.current.distance));
      onViewportChange({ x: localCenter.x - pinchRef.current.world.x * nextScale, y: localCenter.y - pinchRef.current.world.y * nextScale, scale: nextScale });
      return;
    }
    pointerMove();
  }, [onViewportChange, pointerMove]);

  const touchEnd = useCallback(() => {
    if (pinchRef.current) {
      pinchRef.current = null;
      panRef.current = null;
      return;
    }
    pointerUp();
  }, [pointerUp]);

  const onBoundaryEdgeDown = useCallback((event: KonvaEventObject<MouseEvent | TouchEvent>, index: number) => {
    if (tool !== "boundary-edit" || layout.boundaryStyle.locked) return;
    const stage = stageRef.current;
    const world = getWorld();
    const screen = stage?.getPointerPosition();
    if (!world || !screen) return;
    const count = layout.boundary.length;
    event.cancelBubble = true;
    event.evt.preventDefault();
    edgeDragRef.current = {
      index,
      screenStart: screen,
      viewStart: { x: viewport.x, y: viewport.y },
      worldStart: world,
      first: layout.boundary[index],
      second: layout.boundary[(index + 1) % count],
    };
    onSelect({ kind: "boundary", id: "floor" }, world);
  }, [getWorld, layout.boundary, layout.boundaryStyle.locked, onSelect, tool, viewport.x, viewport.y]);

  const handleBoundaryPointDrag = useCallback((index: number, event: KonvaEventObject<DragEvent>) => {
    const node = event.target;
    onSelect({ kind: "boundary", id: `point:${index}` }, { x: node.x(), y: node.y() });
    onUpdateBoundaryPoint(index, { x: node.x(), y: node.y() });
  }, [onSelect, onUpdateBoundaryPoint]);

  const handleTransformEnd = useCallback((event: KonvaEventObject<Event>) => {
    if (!selected || selected.kind === "boundary") return;
    const node = event.target as unknown as Konva.Group;
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    const rotation = ((node.rotation() % 360) + 360) % 360;
    if (selected.kind === "table") {
      const table = visibleTables.find((item) => item.recordKey === selected.id);
      if (!table) return;
      let nextWidth = Math.max(48, Math.min(600, table.width * Math.abs(scaleX)));
      let nextHeight = Math.max(48, Math.min(600, table.height * Math.abs(scaleY)));
      if (table.shape === "circle" || table.shape === "rounded-square") {
        const size = Math.max(48, Math.min(600, Math.max(nextWidth, nextHeight)));
        nextWidth = size;
        nextHeight = size;
      }
      node.scaleX(1);
      node.scaleY(1);
      onUpdateTable(table.id, { x: node.x(), y: node.y(), width: nextWidth, height: nextHeight, rotation });
    } else {
      const item = layout.elements.find((element) => element.id === selected.id);
      if (!item) return;
      const width = Math.max(8, Math.min(1200, Math.abs(item.width * scaleX)));
      const height = Math.max(8, Math.min(1200, Math.abs(item.height * scaleY)));
      const points = item.points?.map((coordinate, index) => coordinate * (index % 2 === 0 ? scaleX : scaleY));
      node.scaleX(1);
      node.scaleY(1);
      onUpdateElement(item.id, { x: node.x(), y: node.y(), width, height, rotation, points });
    }
  }, [layout.elements, onUpdateElement, onUpdateTable, selected, visibleTables]);

  const handleTableDragEnd = useCallback((table: TableCanvasItem, event: KonvaEventObject<DragEvent>) => {
    onUpdateTable(table.id, { x: event.target.x(), y: event.target.y() });
  }, [onUpdateTable]);

  const handleElementDragEnd = useCallback((item: DesignerElement, event: KonvaEventObject<DragEvent>) => {
    onUpdateElement(item.id, { x: event.target.x(), y: event.target.y() });
  }, [onUpdateElement]);

  const registerNode = (id: string, node: Konva.Group | null) => {
    if (node) nodeRefs.current.set(id, node);
    else nodeRefs.current.delete(id);
  };

  const selectionAction = (kind: "table" | "element" | "boundary", id: string, worldPoint?: Point) => {
    onSelect({ kind, id }, worldPoint);
  };

  const handleTableChairDrag = (table: TableCanvasItem, index: number, event: KonvaEventObject<DragEvent>) => {
    const node = event.target;
    const angle = (Math.atan2(node.y(), node.x()) * 180 / Math.PI + 360) % 360;
    const chairAngles = [...table.chairAngles];
    chairAngles[index] = angle;
    onUpdateTable(table.id, { chairAngles });
  };

  const selectedBoundaryIndex = selected?.kind === "boundary" && selected.id.startsWith("point:") ? Number(selected.id.slice(6)) : null;
  const outlineCenter = layout.boundary.length ? layout.boundary.reduce((sum, point) => ({ x: sum.x + point.x / layout.boundary.length, y: sum.y + point.y / layout.boundary.length }), { x: 0, y: 0 }) : null;
  return (
    <Stage
      ref={stageRef}
      width={Math.max(1, width)}
      height={Math.max(1, height)}
      x={viewport.x}
      y={viewport.y}
      scaleX={viewport.scale}
      scaleY={viewport.scale}
      onWheel={handleWheel}
      onMouseDown={pointerDown}
      onMouseMove={pointerMove}
      onMouseUp={pointerUp}
      onMouseLeave={pointerUp}
      onTouchStart={touchStart}
      onTouchMove={touchMove}
      onTouchEnd={touchEnd}
      onContextMenu={(event) => event.evt.preventDefault()}
      style={{ touchAction: "none", cursor: tool === "select" || tool === "pan" || spaceHeld ? "grab" : "crosshair" }}
      perfectDrawEnabled={false}
    >
      <Layer listening={false}>
        {grid.map((line) => <Line key={line.key} points={line.points} stroke={line.strong ? "#E6DCCF" : "#F0E9E1"} strokeWidth={(line.strong ? 1.15 : .7) / viewport.scale} listening={false} />)}
      </Layer>

      <Layer>
        {layout.boundary.length >= 3 && (
          <>
            <Line
              id="floor-boundary"
              points={boundaryFlat}
              closed
              fill={layout.boundaryStyle.fill}
              stroke={layout.boundaryStyle.stroke}
              strokeWidth={layout.boundaryStyle.strokeWidth / viewport.scale}
              opacity={layout.boundaryStyle.opacity}
              lineJoin="round"
              hitStrokeWidth={36 / viewport.scale}
              onClick={() => selectionAction("boundary", "floor", outlineCenter ?? undefined)}
              onTap={() => selectionAction("boundary", "floor", outlineCenter ?? undefined)}
            />
            {!layout.boundaryStyle.locked && layout.boundary.length > 1 && layout.boundary.map((point, index) => {
              const next = layout.boundary[(index + 1) % layout.boundary.length];
              return (
                <Line
                  key={`boundary-hit-${index}`}
                  id="floor-boundary-hit-area"
                  points={[point.x, point.y, next.x, next.y]}
                  stroke="rgba(139,94,60,.01)"
                  strokeWidth={tool === "boundary-edit" ? 42 / viewport.scale : 0}
                  hitStrokeWidth={tool === "boundary-edit" ? 42 / viewport.scale : 0}
                  onMouseDown={(event) => onBoundaryEdgeDown(event, index)}
                  onTouchStart={(event) => onBoundaryEdgeDown(event, index)}
                />
              );
            })}
            {layout.boundaryStyle.label.trim() && outlineCenter && <Text x={outlineCenter.x - 140} y={outlineCenter.y - 10} width={280} text={layout.boundaryStyle.label} align="center" fontFamily="Inter, Segoe UI, Arial, sans-serif" fontSize={16 / viewport.scale} fontStyle="bold" fill={layout.boundaryStyle.stroke} listening={false} />}
          </>
        )}

        {layout.elements.map((item) => {
          const id = `element:${item.id}`;
          const chosen = selected?.kind === "element" && selected.id === item.id;
          return (
            <Group
              key={id}
              id={id}
              ref={(node) => registerNode(id, node)}
              x={item.x}
              y={item.y}
              rotation={item.rotation}
              opacity={item.opacity}
              draggable={!item.locked && tool === "select"}
              onClick={(event) => { event.cancelBubble = true; selectionAction("element", item.id, itemBoundsCenter(item)); }}
              onTap={(event) => { event.cancelBubble = true; selectionAction("element", item.id, itemBoundsCenter(item)); }}
              onDragEnd={(event) => handleElementDragEnd(item, event)}
              onTransformEnd={handleTransformEnd}
            >
              {chosen && <Rect x={-8} y={-8} width={Math.max(16, Math.abs(item.width) + 16)} height={Math.max(16, Math.abs(item.height) + 16)} fill="rgba(139,94,60,.04)" stroke="#8B5E3C" strokeWidth={1.5 / viewport.scale} dash={[7 / viewport.scale, 5 / viewport.scale]} listening={false} />}
              {renderElementBody(item, viewport.scale)}
              {itemLabel(item)}
              {item.locked && <Text x={Math.min(0, item.width) + 4} y={Math.min(0, item.height) + 3} text="🔒" fontSize={15 / viewport.scale} listening={false} />}
            </Group>
          );
        })}

        {visibleTables.map((table) => {
          const id = `table:${table.recordKey}`;
          const chosen = selected?.kind === "table" && selected.id === table.recordKey;
          const capacity = Math.max(0, Math.round(table.seatingCapacity ?? 0));
          const angles = Array.from({ length: capacity }, (_, index) => table.chairAngles[index] ?? -90 + 360 * index / Math.max(1, capacity));
          return (
            <Group
              key={id}
              id={id}
              ref={(node) => registerNode(id, node)}
              x={table.x}
              y={table.y}
              rotation={table.rotation}
              opacity={table.opacity}
              draggable={!table.locked && tool === "select"}
              onClick={(event) => { event.cancelBubble = true; selectionAction("table", table.recordKey, { x: table.x, y: table.y }); }}
              onTap={(event) => { event.cancelBubble = true; selectionAction("table", table.recordKey, { x: table.x, y: table.y }); }}
              onDragEnd={(event) => handleTableDragEnd(table, event)}
              onTransformEnd={handleTransformEnd}
            >
              {angles.map((angle, index) => {
                const radians = angle * Math.PI / 180;
                const x = Math.cos(radians) * (table.width / 2 + 26);
                const y = Math.sin(radians) * (table.height / 2 + 26);
                return (
                  <Group
                    key={`chair-${index}`}
                    x={x}
                    y={y}
                    rotation={angle + 90}
                    draggable={!table.locked && tool === "select"}
                    onMouseDown={(event) => { event.cancelBubble = true; }}
                    onTouchStart={(event) => { event.cancelBubble = true; }}
                    onClick={(event) => { event.cancelBubble = true; selectionAction("table", table.recordKey, { x: table.x, y: table.y }); }}
                    onTap={(event) => { event.cancelBubble = true; selectionAction("table", table.recordKey, { x: table.x, y: table.y }); }}
                    onDragEnd={(event) => handleTableChairDrag(table, index, event)}
                  >
                    <Circle radius={22 / viewport.scale} fill="#FFFFFF" opacity={.002} stroke="#FFFFFF" strokeWidth={1} />
                    <Rect x={-9 / viewport.scale} y={-6 / viewport.scale} width={18 / viewport.scale} height={12 / viewport.scale} cornerRadius={4 / viewport.scale} fill="#FFFEFC" stroke="#BCA58C" strokeWidth={1.2 / viewport.scale} shadowColor="#57432F" shadowBlur={2 / viewport.scale} shadowOpacity={.14} />
                  </Group>
                );
              })}
              <TableShapeView table={table} />
              <Text x={-table.width / 2 + 6} y={-15} width={table.width - 12} text={table.label.trim() || table.tableNo} align="center" verticalAlign="middle" fontFamily="Inter, Segoe UI, Arial, sans-serif" fontSize={15} fontStyle="bold" fill="#45301D" listening={false} ellipsis />
              <Text x={-table.width / 2 + 6} y={5} width={table.width - 12} text={`${capacity} ${capacity === 1 ? "seat" : "seats"}`} align="center" verticalAlign="middle" fontFamily="Inter, Segoe UI, Arial, sans-serif" fontSize={11} fontStyle="bold" fill="#806B56" listening={false} />
              {table.locked && <Text x={-table.width / 2 + 5} y={-table.height / 2 + 3} text="🔒" fontSize={15 / viewport.scale} listening={false} />}
              {chosen && <Circle radius={Math.max(table.width, table.height) / 2 + 8} stroke="#8B5E3C" strokeWidth={1.4 / viewport.scale} dash={[7 / viewport.scale, 5 / viewport.scale]} listening={false} />}
            </Group>
          );
        })}

        {tool === "boundary-edit" && layout.boundary.map((point, index) => (
          <Circle
            key={`vertex-${index}`}
            x={point.x}
            y={point.y}
            radius={9 / viewport.scale}
            fill={selectedBoundaryIndex === index ? "#8B5E3C" : "#FFFFFF"}
            stroke="#5C4033"
            strokeWidth={2.4 / viewport.scale}
            hitStrokeWidth={26 / viewport.scale}
            draggable={!layout.boundaryStyle.locked}
            onMouseDown={(event) => { event.cancelBubble = true; onSelect({ kind: "boundary", id: `point:${index}` }, point); }}
            onTouchStart={(event) => { event.cancelBubble = true; onSelect({ kind: "boundary", id: `point:${index}` }, point); }}
            onClick={(event) => { event.cancelBubble = true; selectionAction("boundary", `point:${index}`, point); }}
            onTap={(event) => { event.cancelBubble = true; selectionAction("boundary", `point:${index}`, point); }}
            onDragMove={(event) => handleBoundaryPointDrag(index, event)}
          />
        ))}

        {tool === "boundary-draw" && boundaryDraft.length > 0 && (
          <>
            <Line points={boundaryDraft.flatMap((point) => [point.x, point.y])} stroke="#8B5E3C" strokeWidth={2.4 / viewport.scale} dash={[10 / viewport.scale, 7 / viewport.scale]} lineCap="round" lineJoin="round" listening={false} />
            {boundaryDraft.map((point, index) => <Circle key={`draft-${index}`} x={point.x} y={point.y} radius={8 / viewport.scale} fill="#FFFFFF" stroke="#5C4033" strokeWidth={2 / viewport.scale} listening={false} />)}
          </>
        )}

        {drawingDraft && <RenderDraft draft={drawingDraft} scale={viewport.scale} />}

        <Transformer
          ref={transformerRef}
          rotateEnabled
          resizeEnabled
          flipEnabled={false}
          keepRatio={false}
          anchorSize={40 / viewport.scale}
          anchorCornerRadius={8 / viewport.scale}
          rotateAnchorOffset={48 / viewport.scale}
          borderStroke="#8B5E3C"
          borderStrokeWidth={1.5 / viewport.scale}
          anchorFill="#FFFEFC"
          anchorStroke="#5C4033"
          anchorStrokeWidth={2 / viewport.scale}
          padding={6 / viewport.scale}
          enabledAnchors={["top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"]}
          visible={!selectedIsLocked && Boolean(selected && selected.kind !== "boundary")}
          ignoreStroke
        />
      </Layer>
    </Stage>
  );
}
