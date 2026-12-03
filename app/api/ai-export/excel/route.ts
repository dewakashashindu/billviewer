import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSessionFromRequest } from "@/lib/session";
import { requireWebPermission, AccessDeniedError } from "@/lib/webAuthorization";
import type { AgentChart, AgentTable } from "@/lib/aiReport";

export const runtime = "nodejs";

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function sheetName(input: string, used: Set<string>, fallback: string) {
  const base = (input.replace(/[\\/?*[\]:]/g, " ").trim() || fallback).slice(0, 28);
  let name = base;
  let n = 2;
  while (used.has(name.toLowerCase())) name = `${base.slice(0, 24)} ${n++}`;
  used.add(name.toLowerCase());
  return name;
}

function tableFromChart(chart: AgentChart): AgentTable {
  return {
    title: chart.title,
    columns: ["Label", ...chart.datasets.map((dataset) => dataset.label || "Value")],
    rows: chart.labels.map((label, index) => [
      label,
      ...chart.datasets.map((dataset) => dataset.data[index] ?? 0),
    ]),
  };
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest();
    if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    try {
      await requireWebPermission(session, "ai-assistant:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError)
        return NextResponse.json({ error: "Access denied." }, { status: 403 });
      throw error;
    }

    const raw = await req.text();
    if (raw.length > 2_000_000) return NextResponse.json({ error: "Report is too large." }, { status: 413 });
    const body = JSON.parse(raw) as {
      title?: unknown;
      answer?: unknown;
      tables?: AgentTable[];
      charts?: AgentChart[];
    };
    const title = clean(body.title, 160) || "EChef Report";
    const answer = clean(body.answer, 10000);
    const tables = (Array.isArray(body.tables) ? body.tables : []).slice(0, 20);
    const charts = (Array.isArray(body.charts) ? body.charts : []).slice(0, 20);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "EChef";
    workbook.created = new Date();
    const used = new Set<string>();

    const summary = workbook.addWorksheet(sheetName("Summary", used, "Summary"));
    summary.columns = [{ width: 24 }, { width: 100 }];
    summary.addRow(["Report", title]);
    summary.addRow(["Generated", new Date().toLocaleString("en-LK", { timeZone: "Asia/Colombo" })]);
    summary.addRow([]);
    summary.addRow(["Answer", answer]);
    summary.getCell("A1").font = { bold: true };
    summary.getCell("A2").font = { bold: true };
    summary.getCell("A4").font = { bold: true };
    summary.getCell("B4").alignment = { wrapText: true, vertical: "top" };
    summary.getRow(4).height = Math.min(180, Math.max(36, answer.length / 4));

    const addTable = (table: AgentTable, index: number) => {
      const name = sheetName(table.title || `Table ${index + 1}`, used, `Table ${index + 1}`);
      const sheet = workbook.addWorksheet(name);
      const columns = (Array.isArray(table.columns) ? table.columns : []).slice(0, 30).map(String);
      if (!columns.length) return;
      sheet.columns = columns.map((column) => ({ header: column, key: column, width: 18 }));
      const rows = (Array.isArray(table.rows) ? table.rows : []).slice(0, 5000);
      for (const row of rows) {
        const values = columns.map((_, columnIndex) => {
          const value = Array.isArray(row) ? row[columnIndex] : null;
          return value === null || value === undefined ? "" : value;
        });
        sheet.addRow(values);
      }
      const header = sheet.getRow(1);
      header.font = { bold: true, color: { argb: "FFFFFFFF" } };
      header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB45309" } };
      header.alignment = { vertical: "middle" };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
      columns.forEach((column, index) => {
        let width = Math.min(42, Math.max(12, column.length + 2));
        for (const row of rows.slice(0, 200)) {
          const value = Array.isArray(row) ? row[index] : null;
          width = Math.max(width, Math.min(42, String(value ?? "").length + 2));
        }
        sheet.getColumn(index + 1).width = width;
        if (rows.some((row) => Array.isArray(row) && typeof row[index] === "number"))
          sheet.getColumn(index + 1).numFmt = "#,##0.##";
      });
    };

    tables.forEach(addTable);
    charts.forEach((chart, index) => {
      if (chart && Array.isArray(chart.labels)) addTable(tableFromChart(chart), tables.length + index);
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="echef-report.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[Excel export] failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Unable to create the Excel file." }, { status: 500 });
  }
}