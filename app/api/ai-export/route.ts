import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { getSessionFromRequest } from "@/lib/session";
import type { AgentReport, ReportCell } from "@/lib/aiReport";

export const runtime = "nodejs";

type ExportFormat = "pdf" | "excel" | "word" | "csv" | "html" | "json";

function safeFilename(title: string, ext: string) {
  const base =
    (title || "report")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "report";
  return `${base}.${ext}`;
}

function escapeHtml(val: unknown) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeXml(val: unknown) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function csvCell(val: ReportCell) {
  const s = val === null || val === undefined ? "" : String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function getLogoBuffer(): Buffer | null {
  try {
    const p = path.join(process.cwd(), "public", "millamirissa.png");
    if (fs.existsSync(p)) return fs.readFileSync(p);
  } catch {}
  return null;
}

function fmtNum(val: unknown): { text: string; isNum: boolean; num: number } {
  if (typeof val === "number" && Number.isFinite(val)) {
    return {
      text: val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      isNum: true,
      num: val,
    };
  }
  return { text: String(val ?? ""), isNum: false, num: 0 };
}

function extractTables(report: AgentReport) {
  const blocks = report.blocks || [];
  const hasExplicitTable = blocks.some((b) => b.type === "table");
  const tables: { title: string; columns: string[]; rows: ReportCell[][] }[] = [];

  for (const b of blocks) {
    if (b.type === "table") {
      tables.push({
        title: b.table.title || "",
        columns: b.table.columns,
        rows: b.table.rows,
      });
    } else if (b.type === "chart" && !hasExplicitTable) {
      tables.push({
        title: b.chart.title || "Chart Data",
        columns: ["Label", ...b.chart.datasets.map((d) => d.label)],
        rows: b.chart.labels.map((lbl, i) => [lbl, ...b.chart.datasets.map((d) => d.data[i] ?? 0)]),
      });
    }
  }
  return tables;
}

function buildWordHtml(report: AgentReport) {
  const logoBuf = getLogoBuffer();
  const logoImg = logoBuf
    ? `<td style="width:72px;padding-bottom:10px;vertical-align:middle;"><img src="data:image/png;base64,${logoBuf.toString("base64")}" width="58" height="58" alt="Logo" /></td>`
    : "";
  const generated = `Generated on ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
  const hasExplicitTable = (report.blocks || []).some((b) => b.type === "table");

  const blocksHtml = (report.blocks || [])
    .map((b) => {
      if (b.type === "text") {
        return `<p style="margin:8px 0;font-size:11pt;line-height:1.55;color:#45301D;">${escapeHtml(b.text).replace(/\n/g, "<br/>")}</p>`;
      }
      if (b.type === "note") {
        return `<div style="margin:12px 0;padding:10px 12px;background:#FAF3EA;border-left:3px solid #B37E4C;color:#684830;font-size:10pt;">${escapeHtml(b.text)}</div>`;
      }
      if (b.type === "table" || (b.type === "chart" && !hasExplicitTable)) {
        const title = b.type === "table" ? b.table.title : b.chart.title;
        const columns = b.type === "table" ? b.table.columns : ["Label", ...b.chart.datasets.map((d) => d.label)];
        const rows =
          b.type === "table"
            ? b.table.rows
            : b.chart.labels.map((lbl, i) => [lbl, ...b.chart.datasets.map((d) => d.data[i] ?? 0)]);
        const isNumCol = columns.map((_, ci) =>
          rows.some((r) => typeof r[ci] === "number" && Number.isFinite(r[ci] as number))
        );
        return `
          ${title ? `<h3 style="margin:14px 0 6px;font-size:12.5pt;color:#45301D;">${escapeHtml(title)}</h3>` : ""}
          <table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-size:10.5pt;margin-bottom:16px;">
            <thead>
              <tr style="background:#684830;color:#FFFFFF;font-weight:bold;">
                ${columns
                  .map(
                    (c, ci) =>
                      `<th style="text-align:${isNumCol[ci] ? "right" : "left"};padding:8px 10px;border:1px solid #C8B49A;background:#684830;color:#FFFFFF;">${escapeHtml(c)}</th>`
                  )
                  .join("")}
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r, ri) => `<tr style="background:${ri % 2 === 0 ? "#FFFFFF" : "#FAF6F0"};">
                    ${r
                      .map((cell) => {
                        const f = fmtNum(cell);
                        return `<td style="padding:7px 10px;border:1px solid #E4D6BF;text-align:${f.isNum ? "right" : "left"};">${escapeHtml(f.text)}</td>`;
                      })
                      .join("")}
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>`;
      }
      return "";
    })
    .join("\n");

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta charset="utf-8" /><title>${escapeHtml(report.title)}</title></head>
<body style="font-family:Calibri,Arial,sans-serif;color:#45301D;background:#FFFFFF;padding:24px;max-width:900px;margin:0 auto;">
  <table style="width:100%;border-collapse:collapse;border-bottom:2px solid #684830;margin-bottom:16px;">
    <tr>
      ${logoImg}
      <td style="padding-bottom:10px;vertical-align:middle;">
        <div style="font-size:9.5pt;font-weight:bold;color:#806B56;letter-spacing:1px;">MILA MIRISSA · BUSINESS REPORT</div>
        <h2 style="margin:2px 0 2px;font-size:17pt;color:#45301D;">${escapeHtml(report.title)}</h2>
        <div style="font-size:9.5pt;color:#806B56;">${generated}</div>
      </td>
    </tr>
  </table>
  <p style="font-size:11pt;line-height:1.55;margin-bottom:14px;">${escapeHtml(report.answer).replace(/\n/g, "<br/>")}</p>
  ${blocksHtml}
</body>
</html>`;
}

function buildSpreadsheetXml(report: AgentReport): string {
  const generated = `Generated on ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
  const tables = extractTables(report);
  const notes = (report.blocks || [])
    .filter((b): b is Extract<AgentReport["blocks"][number], { type: "note" }> => b.type === "note")
    .map((b) => b.text);

  // Compute max column count and widths across all tables
  let maxCols = 3;
  const colCharMax: number[] = [];
  for (const t of tables) {
    if (t.columns.length > maxCols) maxCols = t.columns.length;
    t.columns.forEach((c, ci) => {
      colCharMax[ci] = Math.max(colCharMax[ci] || 12, String(c).length);
    });
    for (const r of t.rows) {
      r.forEach((cell, ci) => {
        colCharMax[ci] = Math.max(colCharMax[ci] || 12, String(cell ?? "").length);
      });
    }
  }
  const colDefs = Array.from({ length: maxCols }, (_, ci) => {
    const chars = colCharMax[ci] || 18;
    const width = Math.min(280, Math.max(95, chars * 7.2 + 24));
    return `   <Column ss:Width="${width.toFixed(0)}"/>`;
  }).join("\n");

  const rowsXml: string[] = [
    `   <Row ss:Height="24"><Cell ss:StyleID="Title"><Data ss:Type="String">${escapeXml(report.title)}</Data></Cell></Row>`,
    `   <Row ss:Height="18"><Cell ss:StyleID="Sub"><Data ss:Type="String">MILA MIRISSA · ${escapeXml(generated)}</Data></Cell></Row>`,
    `   <Row ss:Height="10"/>`,
  ];

  for (const t of tables) {
    if (t.title) {
      rowsXml.push(`   <Row ss:Height="22"><Cell ss:StyleID="Section"><Data ss:Type="String">${escapeXml(t.title)}</Data></Cell></Row>`);
    }
    rowsXml.push(
      `   <Row ss:Height="24">\n` +
        t.columns.map((c) => `    <Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`).join("\n") +
        `\n   </Row>`
    );
    t.rows.forEach((r, ri) => {
      const odd = ri % 2 === 1;
      const cells = r
        .map((cell) => {
          if (typeof cell === "number" && Number.isFinite(cell)) {
            return `    <Cell ss:StyleID="${odd ? "NumOdd" : "NumEven"}"><Data ss:Type="Number">${cell}</Data></Cell>`;
          }
          return `    <Cell ss:StyleID="${odd ? "RowOdd" : "RowEven"}"><Data ss:Type="String">${escapeXml(cell ?? "")}</Data></Cell>`;
        })
        .join("\n");
      rowsXml.push(`   <Row ss:Height="20">\n${cells}\n   </Row>`);
    });
    rowsXml.push(`   <Row ss:Height="12"/>`);
  }

  for (const n of notes) {
    rowsXml.push(`   <Row ss:Height="22"><Cell ss:StyleID="Note"><Data ss:Type="String">${escapeXml(n)}</Data></Cell></Row>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#45301D"/></Style>
  <Style ss:ID="Title"><Font ss:FontName="Calibri" ss:Size="16" ss:Bold="1" ss:Color="#45301D"/></Style>
  <Style ss:ID="Sub"><Font ss:FontName="Calibri" ss:Size="9.5" ss:Color="#806B56"/></Style>
  <Style ss:ID="Section"><Font ss:FontName="Calibri" ss:Size="12" ss:Bold="1" ss:Color="#45301D"/></Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#684830" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#C8B49A"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#C8B49A"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#C8B49A"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#C8B49A"/>
   </Borders>
  </Style>
  <Style ss:ID="RowEven">
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
   </Borders>
  </Style>
  <Style ss:ID="RowOdd">
   <Interior ss:Color="#FAF6F0" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
   </Borders>
  </Style>
  <Style ss:ID="NumEven">
   <Alignment ss:Horizontal="Right"/>
   <NumberFormat ss:Format="#,##0.00"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
   </Borders>
  </Style>
  <Style ss:ID="NumOdd">
   <Alignment ss:Horizontal="Right"/>
   <NumberFormat ss:Format="#,##0.00"/>
   <Interior ss:Color="#FAF6F0" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4D6BF"/>
   </Borders>
  </Style>
  <Style ss:ID="Note"><Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="#684830"/><Interior ss:Color="#FAF3EA" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="Report">
  <Table>
${colDefs}
${rowsXml.join("\n")}
  </Table>
 </Worksheet>
</Workbook>`;
}

function buildPdfBuffer(report: AgentReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageW = doc.page.width - 88;
    const leftX = 44;
    const logoBuf = getLogoBuffer();
    const generated = `Generated on ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;

    // Branded Header with Logo
    const headerTop = doc.y;
    let textX = leftX;
    if (logoBuf) {
      try {
        doc.image(logoBuf, leftX, headerTop, { width: 44, height: 44 });
        textX = leftX + 54;
      } catch {}
    }
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#806B56").text("MILA MIRISSA  |  BUSINESS REPORT", textX, headerTop + 1);
    doc.font("Helvetica-Bold").fontSize(15).fillColor("#45301D").text(report.title || "Business Report", textX, doc.y + 1, { width: pageW - (textX - leftX) });
    doc.font("Helvetica").fontSize(8.5).fillColor("#806B56").text(generated, textX, doc.y + 1);

    const lineY = Math.max(doc.y + 8, headerTop + 50);
    doc.moveTo(leftX, lineY).lineTo(leftX + pageW, lineY).lineWidth(1.5).strokeColor("#684830").stroke();
    doc.y = lineY + 12;

    // Summary
    doc.font("Helvetica").fontSize(10).fillColor("#45301D").text(report.answer || "", leftX, doc.y, { width: pageW, lineGap: 2 });
    doc.moveDown(0.9);

    const hasExplicitTable = (report.blocks || []).some((b) => b.type === "table");

    for (const b of report.blocks || []) {
      if (b.type === "text") {
        doc.font("Helvetica").fontSize(9.5).fillColor("#45301D").text(b.text, leftX, doc.y, { width: pageW, lineGap: 2 });
        doc.moveDown(0.6);
      } else if (b.type === "note") {
        const noteY = doc.y;
        const noteH = doc.heightOfString(`Note: ${b.text}`, { width: pageW - 18 }) + 14;
        if (noteY + noteH > doc.page.height - 50) doc.addPage();
        const y0 = doc.y;
        doc.save();
        doc.rect(leftX, y0, pageW, noteH).fill("#FAF3EA");
        doc.rect(leftX, y0, 3, noteH).fill("#B37E4C");
        doc.restore();
        doc.font("Helvetica-Oblique").fontSize(9).fillColor("#684830").text(`Note: ${b.text}`, leftX + 10, y0 + 7, { width: pageW - 18 });
        doc.y = y0 + noteH + 8;
      } else if (b.type === "table" || (b.type === "chart" && !hasExplicitTable)) {
        const title = b.type === "table" ? b.table.title : b.chart.title;
        const columns = b.type === "table" ? b.table.columns : ["Label", ...b.chart.datasets.map((d) => d.label)];
        const rows =
          b.type === "table"
            ? b.table.rows
            : b.chart.labels.map((lbl, i) => [lbl, ...b.chart.datasets.map((d) => d.data[i] ?? 0)]);

        if (title) {
          if (doc.y > doc.page.height - 90) doc.addPage();
          doc.font("Helvetica-Bold").fontSize(11).fillColor("#45301D").text(title, leftX, doc.y);
          doc.moveDown(0.35);
        }

        const nCols = Math.max(1, columns.length);
        const isNumCol = columns.map((_, ci) =>
          rows.some((r) => typeof r[ci] === "number" && Number.isFinite(r[ci] as number))
        );
        // Allocate wider first column if multiple columns
        const colWidths =
          nCols === 1
            ? [pageW]
            : [
                Math.round(pageW * (nCols === 2 ? 0.62 : nCols === 3 ? 0.52 : 0.36)),
                ...Array.from({ length: nCols - 1 }, () =>
                  Math.floor((pageW - Math.round(pageW * (nCols === 2 ? 0.62 : nCols === 3 ? 0.52 : 0.36))) / (nCols - 1))
                ),
              ];

        const drawHeader = () => {
          const y = doc.y;
          const rowH = 22;
          doc.save();
          doc.rect(leftX, y, pageW, rowH).fill("#684830");
          doc.restore();
          let cx = leftX;
          doc.font("Helvetica-Bold").fontSize(8.8).fillColor("#FFFFFF");
          columns.forEach((col, ci) => {
            doc.text(String(col), cx + 6, y + 6, {
              width: colWidths[ci] - 12,
              align: isNumCol[ci] ? "right" : "left",
              ellipsis: true,
              lineBreak: false,
            });
            cx += colWidths[ci];
          });
          doc.y = y + rowH;
        };

        drawHeader();

        const rowH = 20;
        for (let ri = 0; ri < Math.min(rows.length, 150); ri++) {
          if (doc.y + rowH > doc.page.height - 48) {
            doc.addPage();
            drawHeader();
          }
          const y = doc.y;
          if (ri % 2 === 1) {
            doc.save();
            doc.rect(leftX, y, pageW, rowH).fill("#FAF6F0");
            doc.restore();
          }
          doc.save();
          doc.rect(leftX, y, pageW, rowH).lineWidth(0.4).strokeColor("#E4D6BF").stroke();
          doc.restore();

          let cx = leftX;
          doc.font("Helvetica").fontSize(8.5).fillColor("#45301D");
          rows[ri].forEach((cell, ci) => {
            const f = fmtNum(cell);
            doc.text(f.text, cx + 6, y + 5.5, {
              width: colWidths[ci] - 12,
              align: f.isNum ? "right" : "left",
              ellipsis: true,
              lineBreak: false,
            });
            cx += colWidths[ci];
          });
          doc.y = y + rowH;
        }
        doc.moveDown(0.8);
      }
    }

    doc.end();
  });
}

function buildCsvString(report: AgentReport): string {
  const lines: string[] = [];
  const tables = extractTables(report);
  for (const t of tables) {
    if (t.title) lines.push(csvCell(t.title));
    lines.push(t.columns.map(csvCell).join(","));
    for (const r of t.rows) {
      lines.push(r.map(csvCell).join(","));
    }
    lines.push("");
  }
  if (!lines.length) {
    lines.push("Title,Answer");
    lines.push(`${csvCell(report.title)},${csvCell(report.answer)}`);
  }
  return lines.join("\r\n");
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { report?: AgentReport; format?: ExportFormat };
    const report = body?.report;
    const format = body?.format;
    if (!report || !format) {
      return NextResponse.json({ error: "Missing report or format" }, { status: 400 });
    }

    if (format === "excel") {
      const xml = buildSpreadsheetXml(report);
      return new NextResponse(xml, {
        headers: {
          "Content-Type": "application/vnd.ms-excel; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename(report.title, "xls")}"`,
        },
      });
    }

    if (format === "pdf") {
      const buf = await buildPdfBuffer(report);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${safeFilename(report.title, "pdf")}"`,
        },
      });
    }

    if (format === "word") {
      const html = buildWordHtml(report);
      return new NextResponse(html, {
        headers: {
          "Content-Type": "application/msword; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename(report.title, "doc")}"`,
        },
      });
    }

    if (format === "csv") {
      const csv = buildCsvString(report);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename(report.title, "csv")}"`,
        },
      });
    }

    if (format === "json") {
      return new NextResponse(JSON.stringify(report, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename(report.title, "json")}"`,
        },
      });
    }

    const html = buildWordHtml(report);
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeFilename(report.title, "html")}"`,
      },
    });
  } catch (err) {
    console.error("[ai-export]", err);
    return NextResponse.json({ error: "Failed to export report" }, { status: 500 });
  }
}
