import { NextRequest, NextResponse } from 'next/server';
import sql from 'mssql';
import { getSessionFromRequest } from '@/lib/session';
import { getPool, isDbConfigured } from '@/lib/db';

export const runtime = 'nodejs';

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.Tbl_AiReportsTemplate', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.Tbl_AiReportsTemplate (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        user_id NVARCHAR(100) NOT NULL,
        name NVARCHAR(200) NOT NULL,
        instructions NVARCHAR(MAX) NOT NULL,
        default_output NVARCHAR(30) NOT NULL DEFAULT 'auto',
        include_charts BIT NOT NULL DEFAULT 1,
        deep_compare BIT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
      );
    END
  `);
}

function getUserKey(session: { userId?: string | number; username?: string }) {
  return String(session.userId ?? session.username ?? 'default');
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isDbConfigured()) return NextResponse.json({ templates: [] });

    const pool = await getPool();
    await ensureTable(pool);
    const userId = getUserKey(session);
    const res = await pool
      .request()
      .input('userId', sql.NVarChar(100), userId)
      .query(`
        SELECT id, name, instructions, default_output AS defaultOutput,
               include_charts AS includeCharts, deep_compare AS deepCompare
        FROM dbo.Tbl_AiReportsTemplate
        WHERE user_id = @userId
        ORDER BY updated_at DESC, id DESC
      `);

    const templates = (res.recordset || []).map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      instructions: String(r.instructions),
      defaultOutput: String(r.defaultOutput || 'auto'),
      includeCharts: Boolean(r.includeCharts),
      deepCompare: Boolean(r.deepCompare),
    }));
    return NextResponse.json({ templates });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load templates' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isDbConfigured()) {
      return NextResponse.json({ error: 'Database is not configured' }, { status: 500 });
    }

    const body = await req.json();
    const name = String(body.name || '').trim();
    const instructions = String(body.instructions || '').trim();
    const defaultOutput = String(body.defaultOutput || 'auto');
    const includeCharts = Boolean(body.includeCharts);
    const deepCompare = Boolean(body.deepCompare);
    if (!name || !instructions) {
      return NextResponse.json({ error: 'Name and instructions are required' }, { status: 400 });
    }

    const pool = await getPool();
    await ensureTable(pool);
    const userId = getUserKey(session);
    const res = await pool
      .request()
      .input('userId', sql.NVarChar(100), userId)
      .input('name', sql.NVarChar(200), name)
      .input('instructions', sql.NVarChar(sql.MAX), instructions)
      .input('defaultOutput', sql.NVarChar(30), defaultOutput)
      .input('includeCharts', sql.Bit, includeCharts ? 1 : 0)
      .input('deepCompare', sql.Bit, deepCompare ? 1 : 0)
      .query(`
        INSERT INTO dbo.Tbl_AiReportsTemplate (user_id, name, instructions, default_output, include_charts, deep_compare)
        OUTPUT INSERTED.id
        VALUES (@userId, @name, @instructions, @defaultOutput, @includeCharts, @deepCompare)
      `);

    const id = Number(res.recordset?.[0]?.id ?? Date.now());
    return NextResponse.json({
      template: { id, name, instructions, defaultOutput, includeCharts, deepCompare },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save template' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isDbConfigured()) {
      return NextResponse.json({ error: 'Database is not configured' }, { status: 500 });
    }

    const body = await req.json();
    const id = Number(body.id);
    const name = String(body.name || '').trim();
    const instructions = String(body.instructions || '').trim();
    const defaultOutput = String(body.defaultOutput || 'auto');
    const includeCharts = Boolean(body.includeCharts);
    const deepCompare = Boolean(body.deepCompare);
    if (!id || !name || !instructions) {
      return NextResponse.json({ error: 'ID, name and instructions are required' }, { status: 400 });
    }

    const pool = await getPool();
    await ensureTable(pool);
    const userId = getUserKey(session);
    await pool
      .request()
      .input('id', sql.BigInt, id)
      .input('userId', sql.NVarChar(100), userId)
      .input('name', sql.NVarChar(200), name)
      .input('instructions', sql.NVarChar(sql.MAX), instructions)
      .input('defaultOutput', sql.NVarChar(30), defaultOutput)
      .input('includeCharts', sql.Bit, includeCharts ? 1 : 0)
      .input('deepCompare', sql.Bit, deepCompare ? 1 : 0)
      .query(`
        UPDATE dbo.Tbl_AiReportsTemplate
        SET name = @name,
            instructions = @instructions,
            default_output = @defaultOutput,
            include_charts = @includeCharts,
            deep_compare = @deepCompare,
            updated_at = SYSUTCDATETIME()
        WHERE id = @id AND user_id = @userId
      `);

    return NextResponse.json({
      template: { id, name, instructions, defaultOutput, includeCharts, deepCompare },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update template' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isDbConfigured()) {
      return NextResponse.json({ error: 'Database is not configured' }, { status: 500 });
    }

    const id = Number(req.nextUrl.searchParams.get('id'));
    if (!id) {
      return NextResponse.json({ error: 'Template ID is required' }, { status: 400 });
    }

    const pool = await getPool();
    await ensureTable(pool);
    const userId = getUserKey(session);
    await pool
      .request()
      .input('id', sql.BigInt, id)
      .input('userId', sql.NVarChar(100), userId)
      .query(`DELETE FROM dbo.Tbl_AiReportsTemplate WHERE id = @id AND user_id = @userId`);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete template' },
      { status: 500 }
    );
  }
}
