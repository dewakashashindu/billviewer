"use client";

import { useState } from "react";
import type { AgentReport } from "@/lib/aiReport";

type ExportFmt = "pdf" | "excel" | "word" | "csv";

const FORMATS: { id: ExportFmt; label: string }[] = [
  { id: "pdf", label: "PDF" },
  { id: "excel", label: "Excel" },
  { id: "word", label: "Word" },
  { id: "csv", label: "CSV" },
];

export default function AgentExportBar({ report }: { report: AgentReport }) {
  const [busy, setBusy] = useState<ExportFmt | null>(null);

  async function handleExport(format: ExportFmt) {
    setBusy(format);
    try {
      const res = await fetch("/api/ai-export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report, format }),
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const ext = format === "excel" ? "xls" : format === "word" ? "doc" : format;
      a.download = `${(report.title || "report").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${ext}`;
      a.href = url;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      window.alert("Could not export report. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: "#806B56", marginRight: 4 }}>
        Export:
      </span>
      {FORMATS.map((f) => (
        <button
          key={f.id}
          type="button"
          disabled={busy !== null}
          onClick={() => handleExport(f.id)}
          style={{
            height: 28,
            padding: "0 10px",
            borderRadius: 7,
            border: "1px solid #E4D6BF",
            background: "#FFFFFF",
            color: "#45301D",
            fontSize: 11.5,
            fontWeight: 700,
            cursor: busy ? "wait" : "pointer",
            opacity: busy && busy !== f.id ? 0.55 : 1,
          }}
        >
          {busy === f.id ? "…" : f.label}
        </button>
      ))}
    </div>
  );
}
