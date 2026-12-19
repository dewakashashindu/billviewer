// ============================================================
// LOCATION: app/api/pos/holdups/route.ts
// POST — KOT/BOT batch write into dbo.Tbl_HoldUps (legacy
// kitchen/bar ticket feed). One row per cart line of the batch.
// CostPrice + KOTBOT (K/B) are re-read from Tbl_MenuItems so the
// ticket always carries authoritative menu-master values; the
// client-sent values remain as fallback. Any failure rolls the
// whole transaction back so the POS can retry without half-sent
// rows (sendKitchenTicket aborts on a non-OK response).
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type HoldUpRowInput = {
  itemCode?: unknown;
  itemDes?: unknown;
  qty?: unknown;
  salesPrice?: unknown;
  itmCost?: unknown;
  kotBot?: unknown;
  openItm?: unknown;
  openItemDes?: unknown;
  setMenu?: unknown;
};

type HoldUpBody = {
  serviceType?: unknown;
  tableNo?: unknown;
  stewardId?: unknown;
  localPax?: unknown;
  foreignPax?: unknown;
  rows?: unknown;
};

type HoldUpRow = {
  itemCode: string;
  itemDes: string;
  qty: number;
  salesPrice: number;
  itmCost: number;
  kotBot: string;
  openItm: "Y" | "N";
  openItemDes: string;
  setMenu: 0 | 1;
  itemNo: number;
};

/** ServiceType → legacy OrderMode code (DI / TA / DL / PU). */
const ORDER_MODES: Record<string, string> = {
  Dining: "DI",
  "Take Away": "TA",
  Delivery: "DL",
  "Pick Up": "PU",
};

const MAX_ROWS = 200;

const str = (value: unknown, max: number) => String(value ?? "").slice(0, max);
const num = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const kotFlag = (value: unknown) => (String(value ?? "").trim().toUpperCase() === "B" ? "B" : "K");

// All 75 NOT NULL columns of dbo.Tbl_HoldUps. Values the POS does not
// own yet are fixed defaults: SerialNo/RefNo/DisPre/TRACENO = 0 (float —
// a blank string would fail the conversion), ITEMNO = per-row sequence,
// dates without a business meaning = '1900-01-01', bits per plan.
const INSERT_SQL = `
  INSERT INTO dbo.Tbl_HoldUps (
    TableNo, SerialNo, StewId, RefNo, ItemCode, ItemDes, Qty, SalesPrice, KOTBOT,
    PrintedQty, OrderMode, KOTBOTAddings, ItmCost, DisPre, DisVal, MgrId, CusType,
    CusId, CusName, VATID, NOPax, TxnDate, TxnTime, BillTYpe, OpenItm, PackingChg,
    PackType, ServiceChg, DeliveryId, KOTBOTNO, CANCEL, ITEMNO, VOIDREMARKS,
    CASHERID, TRACENO, DelAreaCode, OpenItemDes, SetMenu, KOTBOTDES, MEMBERID,
    ComboProNo, DeleveryCusID, DeleveryAreaChg, DriverID, DeleveredTime, Delevered,
    DeleveryAreaID, BIRTHNO, TableGroupID, TabGrpChg, Terminal, SerChgOffDes,
    KOTBOTEnable, ForiPax, PickUpRemarks, PICKUPTIME, DelAddID, SetmenuCostPrice,
    PROMOCODE, DiscSchemeCode, DiscountValidatedCode, PrintKOTBOT, AdvSlipNo,
    PassengerOrStaff, DisCusID, ComboRmks, SlipPrintVal, SlipPrintRef, BIRTHNORef,
    BillNetTotal, CloudInvNo, MemberName, SMSNO, LocCode, VoidApproved
  ) VALUES (
    @TableNo, 0, @StewId, 0, @ItemCode, @ItemDes, @Qty, @SalesPrice, @KOTBOT,
    0, @OrderMode, '', @ItmCost, 0, 0, '0', '0',
    '0', '', '0', @NOPax, @TxnDate, @TxnTime, '0', @OpenItm, 0,
    '', 0, '0', '0', 0, @ITEMNO, '',
    '', 0, '0', @OpenItemDes, @SetMenu, '', '0',
    '', '', '', '', '1900-01-01',
    'N', '', 0, '', 0,
    '', '', 1, @ForiPax, '',
    '1900-01-01', '', 0, '', '',
    '', '', '', '', '',
    '', 0, '', 0, 0,
    '', '', '', @LocCode, 0
  );`;

/** Logged-in user's location: default location access first, Tbl_UserDetails.LOCCODE fallback. */
async function resolveLocCode(pool: sql.ConnectionPool, userId: string): Promise<string> {
  try {
    const result = await pool
      .request()
      .input("uid", sql.VarChar(20), userId)
      .query(
        `SELECT TOP 1 LTRIM(RTRIM(LocationID)) AS code
         FROM dbo.Tbl_UserLocationAccess
         WHERE LTRIM(RTRIM(UserId)) = LTRIM(RTRIM(@uid)) AND IsDefault = 1`,
      );
    const code = str(result.recordset[0]?.code, 10).trim();
    if (code) return code;
  } catch {
    /* fall through to the user-table lookup */
  }
  try {
    const result = await pool
      .request()
      .input("uid", sql.VarChar(20), userId)
      .query(
        `SELECT TOP 1 LTRIM(RTRIM(LOCCODE)) AS code
         FROM dbo.Tbl_UserDetails
         WHERE LTRIM(RTRIM(UserId)) = LTRIM(RTRIM(@uid))`,
      );
    return str(result.recordset[0]?.code, 10).trim();
  } catch {
    return "";
  }
}

/** Authoritative ItmCost + KOTBOT from the menu master for this batch. */
async function loadMenuInfo(
  pool: sql.ConnectionPool,
  itemCodes: string[],
): Promise<Map<string, { cost: number; kotBot: string }>> {
  const info = new Map<string, { cost: number; kotBot: string }>();
  if (!itemCodes.length) return info;
  try {
    const request = pool.request();
    itemCodes.forEach((code, index) => request.input(`c${index}`, sql.VarChar(50), code));
    const found = await request.query(
      `SELECT LTRIM(RTRIM(MenuItmId)) AS id, ISNULL(CostPrice, 0) AS CostPrice,
              LTRIM(RTRIM(ISNULL(KOTBOT, ''))) AS KOTBOT
       FROM dbo.Tbl_MenuItems
       WHERE LTRIM(RTRIM(MenuItmId)) IN (${itemCodes.map((_, index) => `@c${index}`).join(", ")})`,
    );
    for (const item of found.recordset) {
      const rawFlag = String(item.KOTBOT ?? "").trim().toUpperCase();
      info.set(String(item.id ?? "").trim().toUpperCase(), {
        cost: Math.max(0, num(item.CostPrice, 0)),
        kotBot: rawFlag === "K" || rawFlag === "B" ? rawFlag : "",
      });
    }
  } catch {
    /* best-effort: client-sent cost/flag remain as fallback */
  }
  return info;
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) {
      return NextResponse.json({ ok: false, error: "Please log in to send KOT / BOT." }, { status: 401 });
    }

    try {
      await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json({ ok: false, error: "You do not have access to send KOT / BOT." }, { status: 403 });
      }
      console.error("HoldUps authorization unavailable:", error);
      return NextResponse.json({ ok: false, error: "KOT service is temporarily unavailable." }, { status: 503 });
    }

    if (!isDbConfigured()) {
      return NextResponse.json({ ok: false, error: "Database not configured (DB_* env vars missing)." }, { status: 503 });
    }

    const body = (await req.json().catch(() => null)) as HoldUpBody | null;
    if (!body) {
      return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
    }
    const orderMode = ORDER_MODES[String(body.serviceType ?? "")];
    if (!orderMode) {
      return NextResponse.json({ ok: false, error: `Unknown service type for KOT / BOT.` }, { status: 400 });
    }

    const rawRows = Array.isArray(body.rows) ? (body.rows as HoldUpRowInput[]) : [];
    if (!rawRows.length) {
      return NextResponse.json({ ok: false, error: "No KOT / BOT rows to send." }, { status: 400 });
    }
    if (rawRows.length > MAX_ROWS) {
      return NextResponse.json({ ok: false, error: `Too many rows (max ${MAX_ROWS}).` }, { status: 400 });
    }

    const tableNo = str(body.tableNo, 10).trim();
    const stewardId = str(body.stewardId, 10).trim();
    const localPax = Math.max(0, Math.floor(num(body.localPax, 1)));
    const foreignPax = Math.max(0, Math.floor(num(body.foreignPax, 0)));
    const nopax = String(localPax + foreignPax);

    const rows: HoldUpRow[] = [];
    for (let index = 0; index < rawRows.length; index += 1) {
      const raw = (rawRows[index] ?? {}) as HoldUpRowInput;
      const itemCode = str(raw.itemCode, 10).trim();
      if (!itemCode) {
        return NextResponse.json(
          { ok: false, error: `Row ${index + 1} has no item code.` },
          { status: 400 },
        );
      }
      rows.push({
        itemCode,
        itemDes: str(raw.itemDes, 50).trim() || itemCode,
        qty: Math.max(1, Math.floor(num(raw.qty, 1))),
        salesPrice: Math.max(0, num(raw.salesPrice, 0)),
        itmCost: Math.max(0, num(raw.itmCost, 0)),
        kotBot: kotFlag(raw.kotBot),
        openItm: String(raw.openItm ?? "").toUpperCase() === "Y" ? "Y" : "N",
        openItemDes: str(raw.openItemDes, 100).trim(),
        setMenu: num(raw.setMenu, 0) ? 1 : 0,
        itemNo: index + 1,
      });
    }

    const pool = await getPool();
    const locCode = await resolveLocCode(pool, String(session.userId ?? ""));
    const menuInfo = await loadMenuInfo(pool, [...new Set(rows.map((row) => row.itemCode.toUpperCase()))]);

    const now = new Date();
    const tx = await pool.transaction();
    await tx.begin();
    try {
      for (const row of rows) {
        const info = menuInfo.get(row.itemCode.toUpperCase());
        const itmCost = info ? info.cost : row.itmCost;
        const kotBot = info && info.kotBot ? info.kotBot : row.kotBot;
        await tx
          .request()
          .input("TableNo", sql.VarChar(10), tableNo)
          .input("StewId", sql.VarChar(10), stewardId)
          .input("ItemCode", sql.VarChar(10), row.itemCode)
          .input("ItemDes", sql.VarChar(50), row.itemDes)
          .input("Qty", sql.Float, row.qty)
          .input("SalesPrice", sql.Float, row.salesPrice)
          .input("KOTBOT", sql.VarChar(2), kotBot)
          .input("OrderMode", sql.VarChar(2), orderMode)
          .input("ItmCost", sql.Float, itmCost)
          .input("NOPax", sql.VarChar(10), nopax)
          .input("TxnDate", sql.DateTime, now)
          .input("TxnTime", sql.DateTime, now)
          .input("OpenItm", sql.Char(1), row.openItm)
          .input("ITEMNO", sql.Int, row.itemNo)
          .input("OpenItemDes", sql.VarChar(100), row.openItemDes)
          .input("SetMenu", sql.Bit, row.setMenu === 1)
          .input("ForiPax", sql.Int, foreignPax)
          .input("LocCode", sql.VarChar(10), locCode)
          .query(INSERT_SQL);
      }
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }

    return NextResponse.json({ ok: true, inserted: rows.length });
  } catch (error) {
    console.error("HoldUps KOT write failed:", error);
    return NextResponse.json(
      { ok: false, error: "KOT write failed — nothing was sent. Please try again." },
      { status: 500 },
    );
  }
}
