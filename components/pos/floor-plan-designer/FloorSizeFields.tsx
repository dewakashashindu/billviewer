"use client";

import { useState } from "react";
import { PX_PER_M, bounds } from "./floorKit";
import type { Point } from "./types";

export function FloorSizeFields({ boundary, disabled, onApply }: { boundary: Point[]; disabled: boolean; onApply: (length: number, width: number) => void }) {
  const o = bounds(boundary);
  const [length, setLength] = useState((o.w / PX_PER_M).toFixed(1));
  const [width, setWidth] = useState((o.h / PX_PER_M).toFixed(1));
  const valid = Number(length) >= 2 && Number(width) >= 2;
  return (
    <div className="fpd-size-pair">
      <label className="fpd-field"><span>Length (m)</span><input type="number" min={2} step={0.5} value={length} onChange={(e) => setLength(e.target.value)} /></label>
      <label className="fpd-field"><span>Width (m)</span><input type="number" min={2} step={0.5} value={width} onChange={(e) => setWidth(e.target.value)} /></label>
      <button type="button" className="fpd-button" disabled={disabled || !valid} onClick={() => onApply(Number(length), Number(width))}>Resize floor</button>
    </div>
  );
}
