import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type TransferBody = {
  sourceTable?: unknown;
  targetTable?: unknown;
  orderDate?: unknown;
};

const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

async function resolveLocCode(pool: sql.ConnectionPool, userId: string): Promise<string> {
  try {
    const result = await pool.request().input("uid", sql.VarChar(20), userId).query(`
      SELECT TOP 1 LTRIM(RTRIM(LocationID)) AS code
      FROM dbo.Tbl_UserLocationAccess
      WHERE LTRIM(RTRIM(UserId)) = LTRIM(RTRIM(@uid)) AND IsDefault = 1;
    `);
    const code = clean(result.recordset[0]?.code, 10);
    if (code) return code;
  } catch { /* Use the user profile location as a fallback. */ }
  try {
    const result = await pool.request().input("uid", sql.VarChar(20), userId).query(`
      SELECT TOP 1 LTRIM(RTRIM(LOCCODE)) AS code
      FROM dbo.Tbl_UserDetails
      WHERE LTRIM(RTRIM(UserId)) = LTRIM(RTRIM(@uid));
    `);
    return clean(result.recordset[0]?.code, 10);
  } catch {
    return "";
  }
}

export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionValue(token) : null;
  if (!session) return NextResponse.json({ ok: false, error: "Please log in to transfer a table." }, { status: 401 });

  try {
    await requireWebPermission(session, "pos:VIEW");
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return NextResponse.json({ ok: false, error: "You do not have access to transfer tables." }, { status: 403 });
    }
    console.error("Table transfer authorization unavailable:", error);
    return NextResponse.json({ ok: false, error: "Table transfer service is temporarily unavailable." }, { status: 503 });
  }

  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "Database not configured (DB_* env vars missing)." }, { status: 503 });
  }

  const body = await req.json().catch(() => null) as TransferBody | null;
  const sourceTable = clean(body?.sourceTable, 10);
  const targetTable = clean(body?.targetTable, 10);
  const orderDate = clean(body?.orderDate, 10);
  if (!sourceTable || !targetTable || sourceTable === targetTable || !/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) {
    return NextResponse.json({ ok: false, error: "Choose an open Dining table and an available destination." }, { status: 400 });
  }
  const parsedDate = new Date(`${orderDate}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== orderDate) {
    return NextResponse.json({ ok: false, error: "The selected order date is invalid. Refresh the order list." }, { status: 400 });
  }

  let transaction: sql.Transaction | null = null;
  try {
    const pool = await getPool();
    const locCode = await resolveLocCode(pool, String(session.userId ?? ""));
    if (!locCode) {
      return NextResponse.json({ ok: false, error: "Your account has no assigned location; transfer was not made." }, { status: 409 });
    }

    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const day = new Date(`${orderDate}T00:00:00.000Z`);
    const request = () => transaction!.request()
      .input("source", sql.VarChar(10), sourceTable)
      .input("target", sql.VarChar(10), targetTable)
      .input("loc", sql.VarChar(10), locCode)
      .input("orderDate", sql.Date, day);

    const target = await request().query(`
      SELECT TOP (1) LTRIM(RTRIM(TableNo)) AS TableNo
      FROM dbo.Tbl_Tables WITH (UPDLOCK, HOLDLOCK)
      WHERE LTRIM(RTRIM(TableNo)) = LTRIM(RTRIM(@target))
        AND Enable = 1;
    `);
    if (!target.recordset.length) {
      await transaction.rollback();
      transaction = null;
      return NextResponse.json({ ok: false, error: "Destination is not an enabled database table." }, { status: 409 });
    }

    const occupied = await request().query(`
      SELECT TOP (1) 1 AS Occupied
      FROM dbo.Tbl_HoldUps WITH (UPDLOCK, HOLDLOCK)
      WHERE LTRIM(RTRIM(TableNo)) = LTRIM(RTRIM(@target))
        AND UPPER(LTRIM(RTRIM(OrderMode))) = 'DI'
        AND ISNULL(CANCEL, 0) = 0
        AND CONVERT(date, TxnDate) = @orderDate
        AND LTRIM(RTRIM(LocCode)) IN (LTRIM(RTRIM(@loc)), '');
    `);
    if (occupied.recordset.length) {
      await transaction.rollback();
      transaction = null;
      return NextResponse.json({ ok: false, error: "That table is no longer available. Refresh and choose another table." }, { status: 409 });
    }

    const source = await request().query(`
      SELECT COUNT_BIG(1) AS RowCount
      FROM dbo.Tbl_HoldUps WITH (UPDLOCK, HOLDLOCK)
      WHERE LTRIM(RTRIM(TableNo)) = LTRIM(RTRIM(@source))
        AND UPPER(LTRIM(RTRIM(OrderMode))) = 'DI'
        AND ISNULL(CANCEL, 0) = 0
        AND CONVERT(date, TxnDate) = @orderDate
        AND LTRIM(RTRIM(LocCode)) IN (LTRIM(RTRIM(@loc)), '');
    `);
    const rowCount = Number(source.recordset[0]?.RowCount ?? 0);
    if (!rowCount) {
      await transaction.rollback();
      transaction = null;
      return NextResponse.json({ ok: false, error: "The selected open Dining order was not found. Refresh the order list." }, { status: 409 });
    }

    const updated = await request().query(`
      UPDATE dbo.Tbl_HoldUps
      SET TableNo = @target
      WHERE LTRIM(RTRIM(TableNo)) = LTRIM(RTRIM(@source))
        AND UPPER(LTRIM(RTRIM(OrderMode))) = 'DI'
        AND ISNULL(CANCEL, 0) = 0
        AND CONVERT(date, TxnDate) = @orderDate
        AND LTRIM(RTRIM(LocCode)) IN (LTRIM(RTRIM(@loc)), '');
      SELECT @@ROWCOUNT AS UpdatedRows;
    `);
    const updatedRows = Number(updated.recordset[0]?.UpdatedRows ?? 0);
    if (updatedRows !== rowCount) {
      throw new Error("The selected HoldUps rows changed during transfer; transaction rolled back.");
    }
    await transaction.commit();
    transaction = null;
    return NextResponse.json({ ok: true, sourceTable, targetTable, updatedRows });
  } catch (error) {
    if (transaction) {
      try { await transaction.rollback(); } catch { /* retain the original failure */ }
    }
    console.error("POS table transfer failed:", error);
    return NextResponse.json({ ok: false, error: "Could not transfer this table. No partial update was kept." }, { status: 500 });
  }
}
