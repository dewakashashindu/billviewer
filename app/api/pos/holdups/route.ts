// ============================================================
// LOCATION: app/api/pos/holdups/route.ts
// POST — KOT/BOT batch write into dbo.Tbl_HoldUps (legacy
//         kitchen/bar ticket feed). One row per cart line of the batch.
// GET  — loads the open tickets back as Orders-panel orders: rows are
//         grouped per TableNo + TxnDate day (TableNo is the order's
//         own number: T-07 / TA00023 / PU00001 / DL00001).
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

/** OrderMode → service type shown in the Orders panel. */
const SERVICE_BY_MODE: Record<string, string> = {
  DI: "Dining",
  TA: "Take Away",
  DL: "Delivery",
  PU: "Pick Up",
};

type HoldUpsLineDto = {
  itemCode: string;
  itemDes: string;
  qty: number;
  unitPrice: number;
  itmCost: number;
  kotBot: string;
  openItm: string;
  openItemDes: string;
  setMenu: number;
};

type HoldUpsOrderDto = {
  id: string;
  reference: string;
  serviceType: string;
  time: string;
  stewardId: string;
  stewardName: string;
  tableContext: string;
  localPax: number;
  foreignPax: number;
  total: number;
  items: number;
  lines: HoldUpsLineDto[];
};

/**
 * GET /api/pos/holdups — open tickets for the Orders panel.
 * Rows are read newest-first; each (TableNo, TxnDate day) group becomes one
 * order with its latest batch's time/steward/pax and all of its lines.
 */
export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) {
      return NextResponse.json({ ok: false, error: "Please log in to view orders." }, { status: 401 });
    }

    try {
      await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json({ ok: false, error: "You do not have access to view orders." }, { status: 403 });
      }
      console.error("HoldUps authorization unavailable:", error);
      return NextResponse.json({ ok: false, error: "Orders service is temporarily unavailable." }, { status: 503 });
    }

    if (!isDbConfigured()) {
      return NextResponse.json({ ok: false, error: "Database not configured (DB_* env vars missing)." }, { status: 503 });
    }

    const pool = await getPool();
    const locCode = await resolveLocCode(pool, String(session.userId ?? ""));

    const result = await pool
      .request()
      .input("loc", sql.VarChar(10), locCode)
      .query(
        `SELECT TOP 10000
           LTRIM(RTRIM(h.TableNo)) AS TableNo,
           LTRIM(RTRIM(h.StewId)) AS StewId,
           LTRIM(RTRIM(h.OrderMode)) AS OrderMode,
           LTRIM(RTRIM(h.ItemCode)) AS ItemCode,
           h.ItemDes AS ItemDes,
           h.Qty AS Qty,
           h.SalesPrice AS SalesPrice,
           h.ItmCost AS ItmCost,
           LTRIM(RTRIM(h.KOTBOT)) AS KOTBOT,
           LTRIM(RTRIM(h.OpenItm)) AS OpenItm,
           h.OpenItemDes AS OpenItemDes,
           h.SetMenu AS SetMenu,
           h.NOPax AS NOPax,
           h.ForiPax AS ForiPax,
           h.TxnDate AS TxnDate,
           h.TxnTime AS TxnTime,
           u.UserName AS StewardName
         FROM dbo.Tbl_HoldUps h WITH (NOLOCK)
         LEFT JOIN dbo.Tbl_UserDetails u WITH (NOLOCK)
           ON LTRIM(RTRIM(u.UserId)) = LTRIM(RTRIM(h.StewId))
         WHERE ISNULL(h.CANCEL, 0) = 0
           AND (@loc = '' OR LTRIM(RTRIM(h.LocCode)) IN (@loc, ''))
         ORDER BY h.TxnDate DESC, h.TxnTime DESC`,
      );

    const groups = new Map<string, HoldUpsOrderDto>();
    for (const row of result.recordset) {
      const txDate = row.TxnDate instanceof Date ? row.TxnDate : new Date(row.TxnDate);
      if (Number.isNaN(txDate.getTime())) continue;
      const tableNo = str(row.TableNo, 20).trim();
      const dayKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}-${String(txDate.getDate()).padStart(2, "0")}`;
      const key = `${tableNo || "notable"}::${dayKey}`;

      const mode = str(row.OrderMode, 2).trim().toUpperCase();
      const serviceType = SERVICE_BY_MODE[mode] ?? "Take Away";
      const qty = Math.max(1, Math.floor(num(row.Qty, 1)));
      const unitPrice = Math.max(0, num(row.SalesPrice, 0));
      const itemCode = str(row.ItemCode, 10).trim();

      let group = groups.get(key);
      if (!group) {
        // First row seen per group is the newest batch (DESC order) →
        // its time / steward / pax mirror the session's last-save values.
        const txTime = row.TxnTime instanceof Date ? row.TxnTime : txDate;
        const nopax = Math.max(0, Math.floor(num(String(row.NOPax ?? "").trim(), 0)));
        const foriPax = Math.max(0, Math.floor(num(row.ForiPax, 0)));
        group = {
          id: `holdup-${tableNo || "notable"}-${dayKey}`,
          reference: tableNo,
          serviceType,
          time: txTime.toLocaleTimeString("en-LK", { hour: "2-digit", minute: "2-digit" }),
          stewardId: str(row.StewId, 10).trim(),
          stewardName: str(row.StewardName, 50).trim(),
          tableContext: serviceType === "Dining" ? tableNo : "",
          localPax: serviceType === "Dining" ? Math.max(0, nopax - foriPax) : 0,
          foreignPax: serviceType === "Dining" ? foriPax : 0,
          total: 0,
          items: 0,
          lines: [],
        };
        groups.set(key, group);
      }

      const rawFlag = str(row.KOTBOT, 2).trim().toUpperCase();
      group.lines.push({
        itemCode,
        itemDes: str(row.ItemDes, 100).trim() || itemCode,
        qty,
        unitPrice,
        itmCost: Math.max(0, num(row.ItmCost, 0)),
        kotBot: rawFlag === "B" ? "B" : "K",
        openItm: str(row.OpenItm, 1).toUpperCase() === "Y" ? "Y" : "N",
        openItemDes: str(row.OpenItemDes, 100).trim(),
        setMenu: row.SetMenu ? 1 : 0,
      });
      group.total = Math.round((group.total + qty * unitPrice) * 100) / 100;
      group.items += qty;
    }

    // Rows were pushed newest-first; restore oldest-first line order per order.
    const orders = [...groups.values()].map((group) => ({ ...group, lines: group.lines.reverse() }));
    return NextResponse.json({ ok: true, orders });
  } catch (error) {
    console.error("HoldUps order list failed:", error);
    return NextResponse.json(
      { ok: false, error: "Could not load orders from HoldUps." },
      { status: 500 },
    );
  }
}
