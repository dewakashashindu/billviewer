"use client";

import { Arc, Group, Line, Rect, Text } from "react-konva";
import { PX_PER_M, isClockwise } from "./floorKit";
import type { DesignerElement, Point } from "./types";

export function Walls({ boundary, scale }: { boundary: Point[]; scale: number }) {
  const points = boundary.flatMap((p) => [p.x, p.y]);
  const size = Math.max(18, 12 / scale);
  const cw = isClockwise(boundary) ? 1 : -1;
  return (
    <Group listening={false}>
      <Line points={points} closed stroke="#33261D" strokeWidth={22} lineJoin="miter" />
      <Line points={points} closed stroke="#CDBBA5" strokeWidth={10} lineJoin="miter" />
      {boundary.map((a, i) => {
        const b = boundary[(i + 1) % boundary.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = (cw * (b.y - a.y)) / len, ny = (-cw * (b.x - a.x)) / len;
        let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (angle > 90 || angle <= -90) angle += 180;
        return <Text key={i} x={(a.x + b.x) / 2 + nx * (60 + size)} y={(a.y + b.y) / 2 + ny * (60 + size)} rotation={angle} width={300} offsetX={150} offsetY={size / 2} align="center" fontSize={size} fill="#5C4033" text={`${(len / PX_PER_M).toFixed(2)} m`} />;
      })}
    </Group>
  );
}

export function Opening({ item, scale }: { item: DesignerElement; scale: number }) {
  const p = item.points;
  const L = p ? Math.hypot(p[2] - p[0], p[3] - p[1]) : item.width;
  const angle = p ? (Math.atan2(p[3] - p[1], p[2] - p[0]) * 180) / Math.PI : 0;
  const total = (((angle + item.rotation) % 360) + 360) % 360;
  const size = Math.max(15, 11 / scale);
  const door = item.kind === "door";
  return (
    <Group rotation={angle}>
      <Rect y={-13} width={L} height={26} fill={door ? "#FFF8EC" : "#BFE3F5"} stroke={door ? "#A8541C" : "#1F6F99"} strokeWidth={3} />
      {door ? (
        <>
          <Line points={[0, 0, 0, L]} stroke="#A8541C" strokeWidth={8} />
          <Arc innerRadius={L} outerRadius={L} angle={90} stroke="#A8541C" strokeWidth={2} dash={[10, 7]} />
        </>
      ) : (
        <Line points={[0, 0, L, 0]} stroke="#1F6F99" strokeWidth={4} />
      )}
      <Text x={L / 2} y={-22 - size} offsetX={150} offsetY={size / 2} width={300} rotation={total > 90 && total < 270 ? 180 : 0} align="center" fontStyle="bold" fontSize={size} fill={door ? "#8A4212" : "#155374"} text={`${item.label || (door ? "Door" : "Window")} (${(L / PX_PER_M).toFixed(1)} m)`} />
    </Group>
  );
}
