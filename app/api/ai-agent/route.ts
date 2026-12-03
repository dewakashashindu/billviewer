import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/session';
import { getAiSalesPool, aiDbConfigured } from '@/lib/aiSalesDb';
import { validateAiSql, aiSqlSystemPrompt } from '@/lib/aiSalesSql';

export const runtime = 'nodejs';

type TemplatePayload = {
  name?: string;
  instructions?: string;
  defaultOutput?: string;
  includeCharts?: boolean;
  deepCompare?: boolean;
};

type AgentChart = {
  type: 'bar' | 'line' | 'pie' | 'doughnut';
  title: string;
  labels: string[];
  datasets: { label: string; data: number[] }[];
};

type AgentTable = {
  title?: string;
  columns: string[];
  rows: (string | number | null)[][];
};

const dateToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!aiDbConfigured()) {
      return NextResponse.json({ error: 'AI database is not configured.' }, { status: 500 });
    }
    const geminiKey = process.env.GEMINI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;
    if (!geminiKey && !groqKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY (or GROQ_API_KEY) is not configured.' }, { status: 500 });
    }
    const apiUrl = geminiKey
      ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      : 'https://api.groq.com/openai/v1/chat/completions';
    const apiKey = geminiKey || groqKey!;
    const model = geminiKey
      ? process.env.GEMINI_MODEL || 'gemini-2.5-flash'
      : process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

    const body = (await req.json()) as { question?: string; template?: TemplatePayload };
    const question = (body.question || '').trim();
    if (!question) {
      return NextResponse.json({ error: 'Question is required.' }, { status: 400 });
    }

    const today = dateToday();
    const schemaHint = aiSqlSystemPrompt({
      iso: today,
      weekday: '',
      yesterday: '',
      weekStart: '',
      lastWeekStart: '',
      lastWeekEnd: '',
      monthStart: '',
      lastMonthStart: '',
      lastMonthEnd: '',
      yearStart: '',
      nextMonthStart: '',
      nextMonthEnd: '',
      tomorrow: '',
      nextWeekTo: '',
    });

    const systemPrompt = `You are EChef, an autonomous restaurant business intelligence AI Agent.
Today's date (Asia/Colombo): ${today}.

You have access to a read-only SQL Server database. Schema & rules:
${schemaHint}

WORKFLOW:
You operate in steps. Always respond with a single valid JSON object.
1. To fetch data, respond with:
   { "action": "run_sql", "sql": "SELECT TOP 100 ..." }
   Only SELECT queries are allowed. You can call run_sql multiple times if needed for deep comparisons.
2. When you have all the data needed, respond with:
   {
     "action": "final",
     "answer": "Clear, insightful analysis in the user's language (English, Sinhala, or Singlish). Use only real numbers from SQL results.",
     "charts": [
       {
         "type": "bar" | "line" | "pie" | "doughnut",
         "title": "Chart Title",
         "labels": ["Label 1", "Label 2"],
         "datasets": [{ "label": "Series 1", "data": [100, 200] }]
       }
     ],
     "table": {
       "title": "Table Title",
       "columns": ["Col 1", "Col 2"],
       "rows": [["Val 1", 100]]
     }
   }
Omit "charts" or "table" if not applicable.`;

    const userPrompt = body.template?.instructions
      ? `Template "${body.template.name}": ${body.template.instructions}\nUser Request: ${question}\nPreferences: charts=${body.template.includeCharts ? 'yes' : 'auto'}, deepCompare=${body.template.deepCompare ? 'yes' : 'no'}, output=${body.template.defaultOutput || 'auto'}`
      : question;

    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const pool = await getAiSalesPool();

    for (let step = 0; step < 4; step++) {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 3000,
          response_format: { type: 'json_object' },
          messages,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json({ error: `AI error: ${errText.slice(0, 200)}` }, { status: 502 });
      }

      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content || '{}';
      messages.push({ role: 'assistant', content: raw });

      let parsed: {
        action?: string;
        sql?: string;
        answer?: string;
        charts?: AgentChart[];
        table?: AgentTable;
      };
      try {
        parsed = JSON.parse(raw);
      } catch {
        return NextResponse.json({ answer: raw });
      }

      if ((parsed.action === 'run_sql' || (!parsed.answer && parsed.sql)) && parsed.sql) {
        const validSql = validateAiSql(parsed.sql);
        if (!validSql) {
          messages.push({
            role: 'user',
            content: 'SQL rejected: only safe read-only SELECT queries on allowed views are permitted. Fix the SQL and try again.',
          });
          continue;
        }
        try {
          const result = await pool.request().query(validSql);
          const rows = (result.recordset || []).slice(0, 100);
          messages.push({
            role: 'user',
            content: `SQL Result (${rows.length} rows):\n${JSON.stringify(rows)}`,
          });
        } catch (dbErr) {
          messages.push({
            role: 'user',
            content: `SQL execution error: ${dbErr instanceof Error ? dbErr.message : 'Unknown error'}`,
          });
        }
        continue;
      }

      return NextResponse.json({
        answer: parsed.answer || raw,
        charts: Array.isArray(parsed.charts) ? parsed.charts : [],
        table: parsed.table && Array.isArray(parsed.table.columns) ? parsed.table : undefined,
      });
    }

    return NextResponse.json({
      answer: 'I gathered data but reached the step limit. Please try a slightly more specific question.',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected error' },
      { status: 500 }
    );
  }
}
