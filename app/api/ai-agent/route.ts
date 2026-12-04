import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getSessionFromRequest } from "@/lib/session";
import { requireWebPermission, AccessDeniedError } from "@/lib/webAuthorization";
import { getAiSalesPool, aiDbConfigured, aiLoginIsReadOnly } from "@/lib/aiSalesDb";
import { validateAiSql, aiSqlSystemPrompt } from "@/lib/aiSalesSql";
import { rateLimit } from "@/lib/rateLimit";
import { addUsage, emptyUsage, logTokenUsage, readUsage } from "@/lib/aiUsage";
import type {
  AgentChart,
  AgentContext,
  AgentReport,
  AgentReportBlock,
  AgentTable,
  AiOutput,
  AiTokenUsage,
  ReportCell,
  ReportFormat,
} from "@/lib/aiReport";

export const runtime = "nodejs";

type TemplatePayload = {
  name?: string;
  instructions?: string;
  defaultOutput?: string;
  includeCharts?: boolean;
  deepCompare?: boolean;
};

type Dataset = {
  id: string;
  columns: string[];
  rows: ReportCell[][];
};

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

const dateToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const outputValue = (value: unknown): AiOutput =>
  ["auto", "pdf", "excel", "word", "csv", "html", "json", "image", "chat"].includes(String(value))
    ? (String(value) as AiOutput)
    : "auto";

const formatValue = (value: unknown): ReportFormat | undefined =>
  ["currency", "number", "percent"].includes(String(value))
    ? (String(value) as ReportFormat)
    : undefined;

function parseJson(raw: string): Record<string, unknown> | null {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  const tryObj = (s: string) => {
    try {
      const parsed = JSON.parse(s);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      if (Array.isArray(parsed) && parsed[0] && typeof parsed[0] === "object") {
        return parsed[0] as Record<string, unknown>;
      }
    } catch {}
    return null;
  };
  const direct = tryObj(text);
  if (direct) return direct;
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const candidate = text.slice(firstBrace, lastBrace + 1);
    const sliced = tryObj(candidate);
    if (sliced) return sliced;
    // Auto-repair missing trailing closing braces/brackets (e.g. missing final '}')
    let openCurly = 0;
    let openSquare = 0;
    let inStr = false;
    let esc = false;
    for (let i = 0; i < candidate.length; i++) {
      const ch = candidate[i];
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === "{") openCurly++;
      else if (ch === "}") openCurly--;
      else if (ch === "[") openSquare++;
      else if (ch === "]") openSquare--;
    }
    if (openCurly > 0 || openSquare > 0) {
      const repaired = candidate + "]".repeat(Math.max(0, openSquare)) + "}".repeat(Math.max(0, openCurly));
      const fixed = tryObj(repaired);
      if (fixed) return fixed;
    }
  }
  return null;
}

function cell(value: unknown): ReportCell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") {
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : value.toString();
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Buffer.isBuffer(value)) return value.toString("hex").slice(0, 80);
  return String(value).trim().slice(0, 160);
}

function makeDataset(id: string, recordset: Record<string, unknown>[]): Dataset {
  const columns = recordset.length ? Object.keys(recordset[0]).slice(0, 20) : [];
  const rows = recordset.slice(0, 200).map((row) => columns.map((column) => cell(row[column])));
  return { id, columns, rows };
}

/** Compact arrays instead of repeating every column name on every row. */
function datasetForModel(dataset: Dataset) {
  return JSON.stringify({
    dataset: dataset.id,
    columns: dataset.columns,
    totalRows: dataset.rows.length,
    rows: dataset.rows.slice(0, 40),
    note:
      dataset.rows.length > 40
        ? "Only the first 40 rows are shown. Use SQL aggregation for conclusions about the full result."
        : undefined,
  });
}

function columnIndex(dataset: Dataset, name: unknown) {
  if (typeof name !== "string") return -1;
  return dataset.columns.findIndex((column) => column.toLowerCase() === name.trim().toLowerCase());
}

function buildTable(dataset: Dataset, raw: Record<string, unknown>): AgentTable {
  const requested = Array.isArray(raw.columns)
    ? raw.columns.map((column) => columnIndex(dataset, column)).filter((index) => index >= 0)
    : [];
  const indexes = [...new Set(requested.length ? requested : dataset.columns.map((_, index) => index))].slice(0, 12);
  return {
    title: clean(raw.title, 140) || undefined,
    columns: indexes.map((index) => dataset.columns[index]),
    rows: dataset.rows.map((row) => indexes.map((index) => row[index] ?? null)),
  };
}

const CHART_TYPES = new Set<AgentChart["type"]>([
  "bar",
  "horizontal_bar",
  "stacked_bar",
  "line",
  "area",
  "combo",
  "pie",
  "doughnut",
  "radar",
  "scatter",
  "funnel",
]);

function buildChart(dataset: Dataset, raw: Record<string, unknown>): AgentChart | null {
  if (!dataset.rows.length || !dataset.columns.length) return null;
  const rawType = String(raw.chartType || "bar").toLowerCase() as AgentChart["type"];
  const type: AgentChart["type"] = CHART_TYPES.has(rawType) ? rawType : "bar";
  let labelIndex = columnIndex(dataset, raw.labelColumn);
  if (labelIndex < 0) labelIndex = 0;
  const requestedValues = Array.isArray(raw.valueColumns)
    ? raw.valueColumns.map((column) => columnIndex(dataset, column)).filter((index) => index >= 0 && index !== labelIndex)
    : [];
  const numericIndexes = dataset.columns
    .map((_, index) => index)
    .filter(
      (index) =>
        index !== labelIndex &&
        dataset.rows.some((row) => typeof row[index] === "number" && Number.isFinite(row[index]))
    );
  const valueIndexes = [...new Set(requestedValues.length ? requestedValues : numericIndexes)].slice(0, 6);
  if (!valueIndexes.length) return null;
  const rows = dataset.rows.slice(0, type === "line" || type === "area" ? 60 : 30);
  return {
    type,
    title: clean(raw.title, 140) || "Chart",
    labels: rows.map((row) => String(row[labelIndex] ?? "—").slice(0, 100)),
    datasets: valueIndexes.map((index) => ({
      label: dataset.columns[index],
      data: rows.map((row) => {
        const value = row[index];
        return typeof value === "number" && Number.isFinite(value) ? value : 0;
      }),
    })),
    format: formatValue(raw.format),
  };
}

function buildReport(
  parsed: Record<string, unknown>,
  datasets: Map<string, Dataset>,
  fallbackOutput: AiOutput
): AgentReport {
  const rawReport =
    parsed.report && typeof parsed.report === "object" && !Array.isArray(parsed.report)
      ? (parsed.report as Record<string, unknown>)
      : {};
  const answer = clean(parsed.answer, 6000) || "I could not prepare an answer from the available data.";
  const title = clean(rawReport.title, 180) || "EChef Business Report";
  const output = fallbackOutput !== "auto" ? fallbackOutput : outputValue(rawReport.output);
  const blocks: AgentReportBlock[] = [];
  const rawBlocks = Array.isArray(rawReport.blocks) ? rawReport.blocks.slice(0, 12) : [];

  for (const item of rawBlocks) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    if (raw.type === "text" || raw.type === "note") {
      const text = clean(raw.text, 2500);
      if (text) blocks.push({ type: raw.type, text });
      continue;
    }
    const dataset = typeof raw.dataset === "string" ? datasets.get(raw.dataset) : undefined;
    if (!dataset) continue;
    if (raw.type === "table") {
      blocks.push({ type: "table", table: buildTable(dataset, raw) });
    } else if (raw.type === "chart") {
      const chart = buildChart(dataset, raw);
      if (chart) blocks.push({ type: "chart", chart });
    }
  }

  // If the model forgot to attach the data, still return a useful table.
  if (!blocks.length && datasets.size) {
    const first = [...datasets.values()].find((dataset) => dataset.rows.length);
    if (first) blocks.push({ type: "table", table: buildTable(first, {}) });
  }

  return { title, answer, output, blocks };
}

let readOnlyWarningStarted = false;
async function executeGuardedSelect(pool: sql.ConnectionPool, statement: string) {
  if (!readOnlyWarningStarted) {
    readOnlyWarningStarted = true;
    aiLoginIsReadOnly(pool)
      .then((readOnly) => {
        if (!readOnly)
          console.warn(
            "[AI agent] AI_DB login is not verified read-only. SQL validation and an always-rolled-back transaction are active; a SELECT-only login is still recommended."
          );
      })
      .catch(() => undefined);
  }

  const transaction = pool.transaction();
  await transaction.begin();
  try {
    const request = new sql.Request(transaction);
    (request as unknown as { timeout: number }).timeout = 15000;
    const result = await request.query(statement);
    return ((result.recordset || []) as Record<string, unknown>[]).slice(0, 200);
  } finally {
    try {
      await transaction.rollback();
    } catch {
      // The transaction may already be closed after a failed request.
    }
  }
}

async function callModel(
  url: string,
  key: string,
  model: string,
  messages: ChatMessage[],
  scope: string,
  step: number,
  totals: AiTokenUsage
) {
  let response: Response | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 3000,
        response_format: { type: "json_object" },
        messages,
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (response.ok) break;
    if ((response.status === 503 || response.status === 429) && attempt < 3) {
      await new Promise((r) => setTimeout(r, attempt * 1500));
      continue;
    }
    break;
  }
  if (!response || !response.ok) {
    const status = response?.status ?? 500;
    const detail = response ? await response.text().catch(() => "") : "";
    console.error(`[AI agent] provider error ${status}:`, detail.slice(0, 300));
    if (status === 503 || status === 429) {
      throw new Error("EChef is temporarily busy due to high demand. Please try again in a few seconds.");
    }
    throw new Error("Unable to reach the AI service right now. Please try again shortly.");
  }
  const payload = await response.json();
  const raw = String(payload?.choices?.[0]?.message?.content || "{}");
  const usage = readUsage(payload);
  const nextTotals = addUsage(totals, usage);
  logTokenUsage(scope, model, step, usage, nextTotals);
  return { raw, totals: nextTotals };
}

export async function POST(req: NextRequest) {
  let usage = emptyUsage();
  try {
    const session = await getSessionFromRequest();
    if (!session) return json({ error: "Please sign in again." }, 401);
    try {
      await requireWebPermission(session, "ai-assistant:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError)
        return json({ error: "You do not have permission to use the AI Assistant." }, 403);
      throw error;
    }

    const rawBody = await req.text();
    if (rawBody.length > 20000) return json({ error: "Request is too long." }, 413);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid request." }, 400);
    }

    const template =
      body.template && typeof body.template === "object" && !Array.isArray(body.template)
        ? (body.template as TemplatePayload)
        : undefined;

    const rawQuestion = clean(body.question, 2000);
    const question =
      rawQuestion ||
      (template ? `Run the saved template "${clean(template.name, 160) || "Report"}" following all its instructions.` : "");
    if (!question) return json({ error: "Question or template is required." }, 400);
    if (!aiDbConfigured()) return json({ error: "AI database is not configured." }, 500);

    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    if (!geminiKey && !groqKey)
      return json({ error: "GEMINI_API_KEY or GROQ_API_KEY is not configured." }, 500);
    if (!rateLimit(`ai-agent:${session.userId}`, 12, 60000).allowed)
      return json({ error: "Too many requests. Please wait and try again." }, 429);

    const apiUrl = geminiKey
      ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
      : "https://api.groq.com/openai/v1/chat/completions";
    const apiKey = geminiKey || groqKey;
    const model = geminiKey
      ? process.env.GEMINI_MODEL || "gemini-2.5-flash"
      : process.env.GROQ_MODEL || "openai/gpt-oss-120b";

    const previous =
      body.previous && typeof body.previous === "object" && !Array.isArray(body.previous)
        ? (body.previous as Partial<AgentContext>)
        : undefined;
    const previousReport =
      body.previousReport && typeof body.previousReport === "object" && !Array.isArray(body.previousReport)
        ? (body.previousReport as AgentReport)
        : undefined;

    const datasets = new Map<string, Dataset>();
    const prevDatasetSummaries: string[] = [];
    if (previousReport && Array.isArray(previousReport.blocks)) {
      let idx = 0;
      for (const b of previousReport.blocks) {
        if (b.type === "table" && b.table?.columns?.length && b.table?.rows?.length) {
          const id = `prev_${idx++}`;
          datasets.set(id, { id, columns: b.table.columns, rows: b.table.rows });
          prevDatasetSummaries.push(`- ${id} (table "${b.table.title || "Table"}"): columns=[${b.table.columns.join(", ")}], rows=${b.table.rows.length}`);
        } else if (b.type === "chart" && b.chart?.labels?.length && b.chart?.datasets?.length) {
          const id = `prev_${idx++}`;
          const cols = ["Label", ...b.chart.datasets.map((d) => d.label)];
          const rows = b.chart.labels.map((lbl, ri) => [lbl, ...b.chart.datasets.map((d) => d.data[ri] ?? 0)]);
          datasets.set(id, { id, columns: cols, rows });
          prevDatasetSummaries.push(`- ${id} (chart "${b.chart.title || "Chart"}", type=${b.chart.type}): columns=[${cols.join(", ")}], rows=${rows.length}`);
        }
      }
    }

    const templateOutput = outputValue(template?.defaultOutput);
    const today = dateToday();
    const schemaHint = aiSqlSystemPrompt(today, `${question} ${template?.instructions ?? ""}`);
    const systemPrompt = `You are EChef, a careful restaurant business intelligence agent.
Today (Asia/Colombo): ${today}.

Your job is to produce the best possible answer from REAL database results, not merely a generic chat reply.
You may query more than once when a comparison, driver analysis, or follow-up needs it. Never invent numbers, columns, causes, or data.

DATABASE TOOL
To fetch data, return exactly:
{"action":"run_sql","sql":"SELECT TOP 100 ..."}
The SQL rules below apply to that tool. Only approved read-only views are available. Use at most 5 queries.
${schemaHint}

FINAL RESPONSE
When you have enough data, return exactly one JSON object:
{
  "action":"final",
  "answer":"A polished answer in the user's language",
  "report":{
    "title":"Short report title",
    "output":"auto|pdf|excel|image|chat",
    "blocks":[
      {"type":"text","text":"Optional short section or explanation"},
      {"type":"table","dataset":"q1","title":"Table title","columns":["ColumnA","ColumnB"]},
      {"type":"chart","dataset":"q1","chartType":"bar|horizontal_bar|stacked_bar|line|area|combo|pie|doughnut|radar|scatter|funnel","title":"Chart title","labelColumn":"ColumnA","valueColumns":["ColumnB"],"format":"currency|number|percent"},
      {"type":"note","text":"Optional data caveat or practical note"}
    ]
  }
}

REPORT RULES
- Do NOT create KPI cards or KPI blocks.
- Use dataset IDs returned by the tool (q1, q2, ...). Never put raw data rows in the final JSON.
- Table/chart columns must be exact column names from that dataset. Choose only useful columns.
- Use a table when the user asks for details or comparisons. Use a chart only when it adds understanding.
- For deep comparisons, query each required period/dimension and present them side by side where practical.
- The answer should directly answer first, then give the most important evidence, comparison, and caveats.
- Reply in English, Sinhala, or Singlish to match the user. Money is LKR. Be concise but insightful.
- NEVER mention internal database view names (such as Vw_SalesDetail, Vw_CatSales, Vw_Recipies, Vw_DailyPerformance, dbo.*), raw SQL, internal column names, or technical error codes anywhere in the answer, report title, table titles, or notes. Always use plain business language (e.g. "active recipe records", "sales records", "category sales data").
- NEVER return {"unsupported":true} if related data exists in the approved views. If one requested metric (like Profit or Cost) is missing from a view, use another approved view or produce the full report with all available columns and add a note about the missing metric.
- If the data is empty or insufficient, say so plainly and do not fill gaps with guesses.
- Omit report blocks for a greeting or a question that needs no data.`;

    const promptParts: string[] = [];
    if (template) {
      promptParts.push(
        `Saved template: ${clean(template.name, 160) || "Untitled"}\nInstructions: ${clean(
          template.instructions,
          4000
        )}\nPreferences: charts=${template.includeCharts === false ? "only when useful" : "allowed"}; deepCompare=${
          template.deepCompare ? "yes" : "auto"
        }; defaultOutput=${templateOutput}`
      );
    }
    if (previous?.question) {
      promptParts.push(
        `Previous question: ${clean(previous.question, 500)}\nPrevious answer summary: ${clean(
          previous.answer,
          700
        )}\nIf the current request is a follow-up, preserve its scope unless the user changes it.`
      );
    }
    if (prevDatasetSummaries.length) {
      promptParts.push(
        `Previous report datasets already in memory:\n${prevDatasetSummaries.join("\n")}\nIf the user is asking to edit the previous report's chart type, title, layout, columns, or notes (e.g. "change chart to line", "make it horizontal bar"), reuse these prev_* dataset IDs directly in {"action":"final",...} WITHOUT running new SQL queries! Only run SQL if new data is needed.`
      );
    }
    promptParts.push(`Current request:\n${question}`);

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: promptParts.join("\n\n") },
    ];

    const pool = await getAiSalesPool();
    let queryCount = 0;

    for (let step = 1; step <= 6; step++) {
      let result: { raw: string; totals: AiTokenUsage };
      try {
        result = await callModel(apiUrl, apiKey, model, messages, "ai-agent", step, usage);
      } catch (error) {
        return json(
          { error: error instanceof Error ? error.message : "AI service is unavailable." },
          502
        );
      }
      usage = result.totals;
      const parsed = parseJson(result.raw);
      messages.push({ role: "assistant", content: result.raw });

      if (!parsed) {
        if (/"action"\s*:\s*"(?:run_sql|final)"|SELECT\s+/i.test(result.raw) && step < 6) {
          messages.push({
            role: "user",
            content: "Invalid JSON format. Return ONLY a single valid, complete JSON object with all closing braces.",
          });
          continue;
        }
        const safeText = /"action"\s*:/.test(result.raw)
          ? "I had trouble formatting the report. Please try asking again."
          : result.raw;
        return json({
          answer: safeText,
          report: { title: "EChef Answer", answer: safeText, output: templateOutput, blocks: [] },
          context: { question, answer: safeText.slice(0, 700) },
          ...(process.env.NODE_ENV !== "production" ? { usage } : {}),
        });
      }

      const sqlText = typeof parsed.sql === "string" ? parsed.sql : "";
      if ((parsed.action === "run_sql" || (!parsed.answer && sqlText)) && sqlText) {
        if (queryCount >= 5) {
          messages.push({
            role: "user",
            content: "Query limit reached. Give the best final answer using the datasets already available.",
          });
          continue;
        }
        const safeSql = validateAiSql(sqlText);
        if (!safeSql) {
          messages.push({
            role: "user",
            content:
              "SQL rejected by the safety validator. Use one read-only SELECT over approved views, with an outer TOP of at most 200 and the required date filters.",
          });
          continue;
        }
        const started = Date.now();
        try {
          const recordset = await executeGuardedSelect(pool, safeSql);
          queryCount++;
          const id = `q${queryCount}`;
          const dataset = makeDataset(id, recordset);
          datasets.set(id, dataset);
          if (process.env.NODE_ENV !== "production") {
            console.log(
              `[AI agent] ${id} rows=${dataset.rows.length} columns=${dataset.columns.length} sql_ms=${Date.now() - started}`
            );
          }
          messages.push({
            role: "user",
            content: `TOOL RESULT\n${datasetForModel(dataset)}\nUse dataset "${id}" in report blocks if useful.`,
          });
        } catch (error) {
          messages.push({
            role: "user",
            content: `SQL execution error: ${
              error instanceof Error ? error.message.slice(0, 300) : "Unknown error"
            }. Correct the query and try again.`,
          });
        }
        continue;
      }

      if (parsed.unsupported === true && !parsed.answer) {
        const answer = clean(parsed.message, 1000) || "This information is not available in the approved data.";
        return json({
          answer,
          report: { title: "EChef Answer", answer, output: templateOutput, blocks: [] },
          context: { question, answer },
          ...(process.env.NODE_ENV !== "production" ? { usage } : {}),
        });
      }

      const report = buildReport(parsed, datasets, templateOutput);
      const charts = report.blocks
        .filter((block): block is Extract<AgentReportBlock, { type: "chart" }> => block.type === "chart")
        .map((block) => block.chart);
      const table = report.blocks.find(
        (block): block is Extract<AgentReportBlock, { type: "table" }> => block.type === "table"
      )?.table;
      return json({
        answer: report.answer,
        report,
        charts,
        table,
        context: {
          question,
          reportTitle: report.title,
          answer: report.answer.slice(0, 700),
        },
        ...(process.env.NODE_ENV !== "production" ? { usage } : {}),
      });
    }

    const fallbackAnswer =
      "I gathered the available data but reached the analysis step limit. Please narrow the question slightly so I can finish the comparison.";
    const fallbackReport = buildReport(
      { answer: fallbackAnswer, report: { title: "EChef Business Report", blocks: [] } },
      datasets,
      templateOutput
    );
    return json({
      answer: fallbackAnswer,
      report: fallbackReport,
      context: { question, reportTitle: fallbackReport.title, answer: fallbackAnswer },
      ...(process.env.NODE_ENV !== "production" ? { usage } : {}),
    });
  } catch (error) {
    console.error("[AI agent] request failed:", error instanceof Error ? error.message : "unknown");
    return json(
      { error: error instanceof Error ? error.message : "Unexpected error" },
      500
    );
  }
}