"use client";

import { useRef } from "react";
import type { AgentChart, ReportFormat } from "@/lib/aiReport";

const PALETTE = ["#684830", "#B37E4C", "#2A6A42", "#A63434", "#3B6E8C", "#8C5312"];

function fmtVal(v: number, format?: ReportFormat) {
  if (format === "currency") {
    return `LKR ${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  if (format === "percent") return `${v.toFixed(1)}%`;
  return v.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

export default function DynamicAgentChart({ chart }: { chart: AgentChart }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const { type, title, labels, datasets, format } = chart;

  function downloadPng() {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 680;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const a = document.createElement("a");
        a.download = `${(title || "chart").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
        a.href = canvas.toDataURL("image/png");
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  const rotateLabels = labels.length > 5 || labels.some((l) => l.length > 9);
  const W = 680;
  const H = rotateLabels ? 375 : 330;
  const padL = 72;
  const padR = 24;
  const padT = 38;
  const padB = rotateLabels ? 102 : 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allVals = datasets.flatMap((d) => d.data);
  const maxVal = Math.max(1, ...allVals);

  function renderCartesian() {
    const n = Math.max(1, labels.length);
    const step = plotW / n;

    if (type === "horizontal_bar") {
      const barH = Math.max(12, Math.min(26, (plotH / n) * 0.72));
      return (
        <g>
          {labels.map((lbl, i) => {
            const val = datasets[0]?.data[i] ?? 0;
            const w = (val / maxVal) * (plotW - 90);
            const y = padT + (i * plotH) / n + 4;
            return (
              <g key={i}>
                <text x={padL + 75} y={y + barH / 2 + 4} textAnchor="end" fontSize="10" fill="#684830">
                  {lbl.slice(0, 14)}
                </text>
                <rect x={padL + 82} y={y} width={Math.max(2, w)} height={barH} rx="4" fill={PALETTE[0]} />
                <text x={padL + 88 + w} y={y + barH / 2 + 4} fontSize="10" fill="#806B56">
                  {fmtVal(val, format)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (type === "funnel") {
      const sorted = labels.map((l, i) => ({ l, v: datasets[0]?.data[i] ?? 0 }));
      const top = Math.max(1, ...sorted.map((s) => s.v));
      const rowH = Math.max(20, (plotH / n) * 0.78);
      return (
        <g>
          {sorted.map((s, i) => {
            const w = Math.max(40, (s.v / top) * (plotW * 0.82));
            const x = padL + (plotW - w) / 2;
            const y = padT + (i * plotH) / n + 3;
            return (
              <g key={i}>
                <rect x={x} y={y} width={w} height={rowH} rx="5" fill={PALETTE[i % PALETTE.length]} />
                <text x={W / 2} y={y + rowH / 2 + 4} textAnchor="middle" fontSize="10.5" fill="#FFFFFF" fontWeight="700">
                  {s.l.slice(0, 18)} · {fmtVal(s.v, format)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    const stackedMax =
      type === "stacked_bar"
        ? Math.max(
            1,
            ...labels.map((_, i) => datasets.reduce((s, d) => s + (d.data[i] ?? 0), 0))
          )
        : maxVal;

    return (
      <g>
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#EFE5D8" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="#806B56">
                {fmtVal(stackedMax * t, format)}
              </text>
            </g>
          );
        })}

        {/* Bars / Stacked / Combo */}
        {(type === "bar" || type === "stacked_bar" || type === "combo") &&
          labels.map((_, i) => {
            if (type === "stacked_bar") {
              let acc = 0;
              const bw = Math.max(8, Math.min(36, step * 0.62));
              return datasets.map((d, di) => {
                const v = d.data[i] ?? 0;
                const h = (v / stackedMax) * plotH;
                const y = padT + plotH - ((acc + v) / stackedMax) * plotH;
                acc += v;
                return (
                  <rect
                    key={`${i}-${di}`}
                    x={padL + i * step + (step - bw) / 2}
                    y={y}
                    width={bw}
                    height={Math.max(1, h)}
                    fill={PALETTE[di % PALETTE.length]}
                  />
                );
              });
            }

            const barSeries = type === "combo" ? datasets.slice(0, 1) : datasets;
            const bw = Math.max(6, Math.min(28, (step * 0.7) / Math.max(1, barSeries.length)));
            return barSeries.map((d, di) => {
              const v = d.data[i] ?? 0;
              const h = (v / stackedMax) * plotH;
              const x = padL + i * step + (step - bw * barSeries.length) / 2 + di * bw;
              return (
                <rect
                  key={`${i}-${di}`}
                  x={x}
                  y={padT + plotH - h}
                  width={bw - 2}
                  height={Math.max(1, h)}
                  rx="3"
                  fill={PALETTE[di % PALETTE.length]}
                />
              );
            });
          })}

        {/* Line / Area / Combo 2nd series / Scatter */}
        {(type === "line" || type === "area" || type === "scatter" || type === "combo") &&
          (type === "combo" ? datasets.slice(1) : datasets).map((d, di) => {
            const color = PALETTE[(type === "combo" ? di + 1 : di) % PALETTE.length];
            const pts = labels.map((_, i) => ({
              x: padL + i * step + step / 2,
              y: padT + plotH - ((d.data[i] ?? 0) / stackedMax) * plotH,
            }));
            const poly = pts.map((p) => `${p.x},${p.y}`).join(" ");
            return (
              <g key={di}>
                {type === "area" && pts.length > 1 && (
                  <polygon
                    points={`${pts[0].x},${padT + plotH} ${poly} ${pts[pts.length - 1].x},${padT + plotH}`}
                    fill={color}
                    fillOpacity="0.16"
                  />
                )}
                {type !== "scatter" && (
                  <polyline fill="none" stroke={color} strokeWidth="2.4" points={poly} />
                )}
                {pts.map((p, pi) => (
                  <circle key={pi} cx={p.x} cy={p.y} r={type === "scatter" ? 4.5 : 3.2} fill={color} />
                ))}
              </g>
            );
          })}

        {/* X Labels */}
        {labels.map((lbl, i) => {
          if (n > 15 && i % Math.ceil(n / 12) !== 0) return null;
          const lx = padL + i * step + step / 2;
          const ly = padT + plotH + 14;
          if (rotateLabels) {
            return (
              <text
                key={i}
                x={lx}
                y={ly}
                textAnchor="end"
                fontSize="9.5"
                fill="#45301D"
                transform={`rotate(-38 ${lx} ${ly})`}
              >
                {lbl.length > 16 ? `${lbl.slice(0, 15)}…` : lbl}
              </text>
            );
          }
          return (
            <text
              key={i}
              x={lx}
              y={ly + 6}
              textAnchor="middle"
              fontSize="9.5"
              fill="#45301D"
            >
              {lbl.slice(0, 14)}
            </text>
          );
        })}
      </g>
    );
  }

  function renderRadial() {
    const cx = 190;
    const cy = H / 2;
    const r = 104;
    const vals = datasets[0]?.data || [];
    const total = Math.max(1, vals.reduce((s, v) => s + Math.max(0, v), 0));

    if (type === "radar") {
      const n = Math.max(3, labels.length);
      const pts = labels.map((_, i) => {
        const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
        const frac = (vals[i] ?? 0) / maxVal;
        return `${cx + Math.cos(ang) * r * frac},${cy + Math.sin(ang) * r * frac}`;
      });
      return (
        <g>
          {[0.33, 0.66, 1].map((f, idx) => (
            <circle key={idx} cx={cx} cy={cy} r={r * f} fill="none" stroke="#E4D6BF" />
          ))}
          <polygon points={pts.join(" ")} fill="#684830" fillOpacity="0.28" stroke="#684830" strokeWidth="2" />
          {labels.map((l, i) => {
            const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
            return (
              <text
                key={i}
                x={cx + Math.cos(ang) * (r + 16)}
                y={cy + Math.sin(ang) * (r + 16)}
                textAnchor="middle"
                fontSize="9.5"
                fill="#45301D"
              >
                {l.slice(0, 12)}
              </text>
            );
          })}
        </g>
      );
    }

    let angle = -Math.PI / 2;
    return (
      <g>
        {vals.map((v, i) => {
          const slice = (Math.max(0, v) / total) * Math.PI * 2;
          const x1 = cx + r * Math.cos(angle);
          const y1 = cy + r * Math.sin(angle);
          const x2 = cx + r * Math.cos(angle + slice);
          const y2 = cy + r * Math.sin(angle + slice);
          const large = slice > Math.PI ? 1 : 0;
          const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
          angle += slice;
          return <path key={i} d={d} fill={PALETTE[i % PALETTE.length]} stroke="#FFFFFF" strokeWidth="1.5" />;
        })}
        {type === "doughnut" && (
          <>
            <circle cx={cx} cy={cy} r={52} fill="#FFFFFF" />
            <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#45301D">
              {fmtVal(total, format)}
            </text>
          </>
        )}
        {/* Legend */}
        {labels.slice(0, 8).map((l, i) => (
          <g key={i} transform={`translate(340, ${44 + i * 26})`}>
            <rect width="11" height="11" rx="3" fill={PALETTE[i % PALETTE.length]} />
            <text x="18" y="10" fontSize="11" fill="#45301D">
              {l.slice(0, 20)} ({fmtVal(vals[i] ?? 0, format)})
            </text>
          </g>
        ))}
      </g>
    );
  }

  return (
    <div
      style={{
        background: "#FFFFFF",
        border: "1px solid #E4D6BF",
        borderRadius: 10,
        padding: 14,
        marginBottom: 14,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 8,
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 13.5, color: "#45301D" }}>{title}</div>
        <button
          type="button"
          onClick={downloadPng}
          style={{
            height: 28,
            padding: "0 10px",
            borderRadius: 7,
            border: "1px solid #E4D6BF",
            background: "#FCF7F3",
            color: "#45301D",
            fontSize: 11,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Download PNG
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", display: "block" }}
      >
        {type === "pie" || type === "doughnut" || type === "radar"
          ? renderRadial()
          : renderCartesian()}
      </svg>

      {datasets.length > 1 && type !== "pie" && type !== "doughnut" && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 11, color: "#684830" }}>
          {datasets.map((d, i) => (
            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: PALETTE[i % PALETTE.length],
                  display: "inline-block",
                }}
              />
              {d.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
