// ============================================================
// LOCATION: app/api/pos/holdups/route.ts
// POST — KOT/BOT batch write into dbo.Tbl_HoldUps (legacy
//         kitchen/bar ticket feed). One row per cart line of the batch.
// GET  — loads the open tickets back as Orders-panel orders: rows are
//         grouped per TableNo + TxnDate day (TableNo is the order's
//         own number: T-07 / TA00023 / PU00001 / DL00001).
// CostPrice, KOTBOT, discount and ExclSerChg plus
// current tax settings are read from the database on POST. Existing
// Tbl_HoldUps fields persist discount %, discount value, service charge
// and the calculated batch net total. Any failure rolls the
// whole transaction back so the POS can retry without half-sent
// rows (sendKitchenTicket aborts on a non-OK response).
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { calculateForwardTotal, type ForwardCalculationConfig } from "@/lib/forwardCalculation";
import { loadPosDynamicCalculationSettings } from "@/lib/posDynamicCalculationSettings";
import { generateTakeawayNo } from "@/lib/menuService";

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
  people?: unknown;
};

type HoldUpBody = {
  serviceType?: unknown;
  tableNo?: unknown;
  tableGroupId?: unknown;
  stewardId?: unknown;
  localPax?: unknown;
  foreignPax?: unknown;
  paxAssignments?: unknown;
  paxColors?: unknown;
  paxImages?: unknown;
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
  people: string[];
  itemNo: number;
  discountPercentage: number;
  discountValue: number;
  serviceCharge: number;
  billNetTotal: number;
};

/** ServiceType → legacy OrderMode code (DI / TA / DL / PU). */
const ORDER_MODES: Record<string, string> = {
  Dining: "DI",
  "Take Away": "TA",
  Delivery: "DL",
  "Pick Up": "PU",
};

const MAX_ROWS = 200;

type PaxColumnStatus = { assignments: boolean; colors: boolean; images: boolean; itemPax: boolean };
const getPaxColumnStatus = async (pool: sql.ConnectionPool): Promise<PaxColumnStatus> => {
  const result = await pool.request().query(`
    SELECT
      CASE WHEN COL_LENGTH('dbo.Tbl_HoldUps', 'PaxAssignments') IS NULL THEN 0 ELSE 1 END AS HasAssignments,
      CASE WHEN COL_LENGTH('dbo.Tbl_HoldUps', 'PaxColors') IS NULL THEN 0 ELSE 1 END AS HasColors,
      CASE WHEN COL_LENGTH('dbo.Tbl_HoldUps', 'PaxImages') IS NULL THEN 0 ELSE 1 END AS HasImages,
      CASE WHEN COL_LENGTH('dbo.Tbl_HoldUps', 'ItemPax') IS NULL THEN 0 ELSE 1 END AS HasItemPax;
  `);
  const row = result.recordset[0] ?? {};
  return {
    assignments: Number(row.HasAssignments) === 1,
    colors: Number(row.HasColors) === 1,
    images: Number(row.HasImages) === 1,
    itemPax: Number(row.HasItemPax) === 1,
  };
};

const str = (value: unknown, max: number) => String(value ?? "").slice(0, max);
const num = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const kotFlag = (value: unknown) => (String(value ?? "").trim().toUpperCase() === "B" ? "B" : "K");
const PAX_KEY = /^P\d{1,2}$/;
const asPaxRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const normalizePaxAssignments = (value: unknown): Record<string, string> => Object.fromEntries(
  Object.entries(asPaxRecord(value))
    .filter(([key, name]) => PAX_KEY.test(key) && typeof name === "string" && name.trim().length > 0)
    .slice(0, 30)
    .map(([key, name]) => [key, String(name).trim().slice(0, 24)]),
);
const normalizePaxColors = (value: unknown): Record<string, number> => Object.fromEntries(
  Object.entries(asPaxRecord(value))
    .filter(([key, hue]) => PAX_KEY.test(key) && Number.isInteger(Number(hue)) && Number(hue) >= 0 && Number(hue) <= 359)
    .slice(0, 30)
    .map(([key, hue]) => [key, Number(hue)]),
);
const normalizePaxImages = (value: unknown): Record<string, string> => Object.fromEntries(
  Object.entries(asPaxRecord(value))
    .filter(([key, image]) => PAX_KEY.test(key) && typeof image === "string" && image.length <= 480_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))
    .slice(0, 30)
    .map(([key, image]) => [key, String(image)]),
);
const normalizeItemPax = (value: unknown): string[] => Array.isArray(value)
  ? [...new Set(value.map((person) => String(person ?? "").trim().toUpperCase()).filter((person) => PAX_KEY.test(person)))].slice(0, 30)
  : [];
const parseItemPax = (value: unknown): string[] => {
  try {
    const parsed: unknown = JSON.parse(String(value ?? "[]"));
    return normalizeItemPax(parsed);
  } catch {
    return [];
  }
};
const parsePaxObject = <T extends string | number>(value: unknown, validate: (value: unknown) => value is T): Record<string, T> => {
  try {
    const parsed: unknown = JSON.parse(String(value ?? "{}"));
    return Object.fromEntries(Object.entries(asPaxRecord(parsed)).filter(([key, item]) => PAX_KEY.test(key) && validate(item))) as Record<string, T>;
  } catch {
    return {};
  }
};
const isString = (value: unknown): value is string => typeof value === "string";
const isHue = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 359;

// Pax columns are NOT NULL and contain JSON maps; legacy rows use {}.
// The other 75 NOT NULL columns of dbo.Tbl_HoldUps. Calculated DisPre, DisVal,
// ServiceChg and BillNetTotal are bound from the authoritative batch
// calculation; fields the POS does not own yet use legacy-safe defaults.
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
    BillNetTotal, CloudInvNo, MemberName, SMSNO, LocCode, VoidApproved,
    PaxAssignments, PaxColors, PaxImages, ItemPax
  ) VALUES (
    @TableNo, 0, @StewId, 0, @ItemCode, @ItemDes, @Qty, @SalesPrice, @KOTBOT,
    0, @OrderMode, '', @ItmCost, @DisPre, @DisVal, '0', '0',
    '0', '', '0', @NOPax, @TxnDate, @TxnTime, '0', @OpenItm, 0,
    '', @ServiceChg, '0', '0', 0, @ITEMNO, '',
    '', 0, '0', @OpenItemDes, @SetMenu, '', '0',
    '', '', '', '', '1900-01-01',
    'N', '', 0, @TableGroupID, 0,
    '', '', 1, @ForiPax, '',
    '1900-01-01', '', 0, '', '',
    '', '', '', '', '',
    '', 0, '', 0, @BillNetTotal,
    '', '', '', @LocCode, 0,
    @PaxAssignments, @PaxColors, @PaxImages, @ItemPax
  );`;
const INSERT_SQL_WITHOUT_ITEM_PAX = INSERT_SQL
  .replace(/,\s*ItemPax/, "")
  .replace(/,\s*@ItemPax/, "");
const INSERT_SQL_WITHOUT_PAX_COLUMNS = INSERT_SQL
  .replace(/,\s*PaxAssignments, PaxColors, PaxImages/, "")
  .replace(/,\s*@PaxAssignments, @PaxColors, @PaxImages/, "");
const INSERT_SQL_LEGACY = INSERT_SQL_WITHOUT_ITEM_PAX
  .replace(/,\s*PaxAssignments, PaxColors, PaxImages/, "")
  .replace(/,\s*@PaxAssignments, @PaxColors, @PaxImages/, "");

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

type MenuCalculationInfo = {
  cost: number;
  kotBot: string;
  discountedItem: boolean;
  itemDiscountPercentage: number;
  exclSerChg: boolean;
};

const asFlag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());
const roundMoney = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;

/** Read current menu flags/rates from the DB; optional legacy columns default off. */
async function loadMenuInfo(pool: sql.ConnectionPool, itemCodes: string[]): Promise<Map<string, MenuCalculationInfo>> {
  const info = new Map<string, MenuCalculationInfo>();
  if (!itemCodes.length) return info;
  const columns = await pool.request().query(`
    SELECT LOWER(COLUMN_NAME) AS ColumnName
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='dbo' AND TABLE_NAME='Tbl_MenuItems';
  `);
  const names = new Set<string>(columns.recordset.map((row) => String(row.ColumnName ?? "").toLowerCase()));
  const optional = (column: string, fallback: string) => names.has(column.toLowerCase()) ? `ISNULL([${column}], ${fallback})` : fallback;
  const request = pool.request();
  itemCodes.forEach((code, index) => request.input(`c${index}`, sql.VarChar(50), code));
  const found = await request.query(`
    SELECT LTRIM(RTRIM(MenuItmId)) AS id,
      ${optional("CostPrice", "0")} AS CostPrice,
      ${names.has("kotbot") ? "LTRIM(RTRIM(ISNULL(KOTBOT, '')))" : "CAST('' AS char(2))"} AS KOTBOT,
      ${optional("DiscountedItem", "0")} AS DiscountedItem,
      ${optional("ItemDiscountPercentage", "0")} AS ItemDiscountPercentage,
      ${optional("ExclSerChg", "0")} AS ExclSerChg
    FROM dbo.Tbl_MenuItems
    WHERE LTRIM(RTRIM(MenuItmId)) IN (${itemCodes.map((_, index) => `@c${index}`).join(", ")});
  `);
  for (const item of found.recordset) {
    const rawFlag = String(item.KOTBOT ?? "").trim().toUpperCase();
    info.set(String(item.id ?? "").trim().toUpperCase(), {
      cost: Math.max(0, num(item.CostPrice, 0)),
      kotBot: rawFlag === "K" || rawFlag === "B" ? rawFlag : "",
      discountedItem: asFlag(item.DiscountedItem),
      itemDiscountPercentage: Math.min(100, Math.max(0, num(item.ItemDiscountPercentage))),
      exclSerChg: asFlag(item.ExclSerChg),
    });
  }
  return info;
}

async function loadCalculationConfig(pool: sql.ConnectionPool, mode: string, locCode: string): Promise<ForwardCalculationConfig> {
  const dynamicSettings = await loadPosDynamicCalculationSettings(pool, locCode);
  if (!dynamicSettings || !dynamicSettings.dynamicNetTotalFormula) {
    throw new Error("Tax definitions and a Net Total formula are required; KOT was not saved.");
  }
  return {
    mode,
    // KOT uses the same database-formula engine as POS payment; no legacy hardcoded rates.
    serviceChargeEnabled: false,
    tdlEnabled: false,
    vatEnabled: false,
    otherVatEnabled: false,
    serviceChargeRate: 0,
    tdlRate: 0,
    vatRate: 0,
    otherVatRate: 0,
    otherVatName: "Other VAT",
    itemWiseVatCalculation: false,
    ...dynamicSettings,
  };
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

    let tableNo = str(body.tableNo, 10).trim();
    const tableGroupId = orderMode === "DI" ? str(body.tableGroupId, 10).trim() : "";
    const stewardId = str(body.stewardId, 10).trim();
    if (orderMode === "DI" && (!tableNo || !stewardId || !tableGroupId)) {
      return NextResponse.json({ ok: false, error: "Dining orders require a selected table, table group, and steward." }, { status: 400 });
    }
    if (orderMode !== "DI" && orderMode !== "TA" && !tableNo) {
      return NextResponse.json({ ok: false, error: "An order reference is required." }, { status: 400 });
    }
    const localPax = Math.max(0, Math.floor(num(body.localPax, 1)));
    const foreignPax = Math.max(0, Math.floor(num(body.foreignPax, 0)));
    const nopax = String(localPax + foreignPax);
    const paxAssignments = normalizePaxAssignments(body.paxAssignments);
    const paxColors = normalizePaxColors(body.paxColors);
    const rawPaxImages = asPaxRecord(body.paxImages);
    const invalidPaxImage = Object.entries(rawPaxImages).some(([key, image]) =>
      PAX_KEY.test(key) && (typeof image !== "string" || image.length > 480_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)),
    );
    if (invalidPaxImage) {
      return NextResponse.json({ ok: false, error: "Pax photos must be compressed JPEG images under 350 KB each." }, { status: 400 });
    }
    const paxImages = normalizePaxImages(rawPaxImages);
    const paxImagePayloadLength = Object.values(paxImages).reduce((sum, image) => sum + image.length, 0);
    if (paxImagePayloadLength > 5_000_000) {
      return NextResponse.json({ ok: false, error: "Pax photos exceed the 5 MB total limit. Use smaller photos." }, { status: 413 });
    }
    const paxAssignmentsJson = JSON.stringify(paxAssignments);
    const paxColorsJson = JSON.stringify(paxColors);
    const paxImagesJson = JSON.stringify(paxImages);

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
        people: normalizeItemPax(raw.people),
        itemNo: index + 1,
        discountPercentage: 0,
        discountValue: 0,
        serviceCharge: 0,
        billNetTotal: 0,
      });
    }

    const pool = await getPool();
    const paxSchema = await getPaxColumnStatus(pool);
    const paxSchemaReady = paxSchema.assignments && paxSchema.colors && paxSchema.images;
    const paxDetailsProvided = Object.keys(paxAssignments).length > 0
      || Object.keys(paxColors).length > 0
      || Object.keys(paxImages).length > 0;
    const itemPaxProvided = rows.some((row) => row.people.length > 0);
    if (!paxSchemaReady && paxDetailsProvided) {
      return NextResponse.json(
        { ok: false, error: "Pax details cannot be saved yet because the database columns are missing. Run sql/Tbl_HoldUps_PaxDetails.sql, then retry." },
        { status: 503 },
      );
    }
    if (itemPaxProvided && !paxSchema.itemPax) {
      return NextResponse.json(
        { ok: false, error: "Per-item Pax assignments cannot be saved yet. Run sql/Tbl_HoldUps_PaxDetails.sql, then retry." },
        { status: 503 },
      );
    }
    const insertSql = paxSchemaReady
      ? paxSchema.itemPax ? INSERT_SQL : INSERT_SQL_WITHOUT_ITEM_PAX
      : paxSchema.itemPax ? INSERT_SQL_WITHOUT_PAX_COLUMNS : INSERT_SQL_LEGACY;
    const locCode = await resolveLocCode(pool, String(session.userId ?? ""));
    const menuInfo = await loadMenuInfo(pool, [...new Set(rows.map((row) => row.itemCode.toUpperCase()))]);
    const calculationConfig = await loadCalculationConfig(pool, orderMode, locCode);
    const calculationLines = rows.map((row) => {
      const info = menuInfo.get(row.itemCode.toUpperCase());
      const gross = roundMoney(row.salesPrice * row.qty);
      const discountPercentage = info?.discountedItem ? info.itemDiscountPercentage : 0;
      const discountValue = roundMoney(gross * discountPercentage / 100);
      row.discountPercentage = discountPercentage;
      row.discountValue = discountValue;
      return {
        itemCode: row.itemCode,
        gross,
        discount: discountValue,
        exclSerChg: info?.exclSerChg ?? false,
      };
    });
    const calculation = calculateForwardTotal({
      gross: calculationLines.reduce((sum, line) => sum + line.gross, 0),
      discount: calculationLines.reduce((sum, line) => sum + line.discount, 0),
      lines: calculationLines,
    }, calculationConfig);
    const lineCalculations = calculation.lines ?? [];
    rows.forEach((row, index) => {
      row.serviceCharge = lineCalculations[index]?.serviceCharge ?? 0;
      row.billNetTotal = calculation.netTotal;
    });

    const now = new Date();
    let sourceCutoff = "";
    const tx = await pool.transaction();
    await tx.begin();
    try {
      if (orderMode === "TA" && !tableNo) {
        tableNo = await generateTakeawayNo(tx, 10, locCode);
      }
      if (!tableNo) throw new Error("ORDER_REFERENCE");

      // A newly sent KOT/BOT changes the customer-facing slip. Invalidate any
      // saved slip for this open table/order before the new lines are inserted.
      const priorSlipRows = await tx.request()
        .input("loc", sql.VarChar(10), locCode)
        .input("tableNo", sql.VarChar(10), tableNo)
        .input("savedAt", sql.DateTime, now)
        .query(`SELECT DISTINCT TRACENO AS TraceNo
          FROM dbo.Tbl_HoldUps WITH (UPDLOCK, HOLDLOCK)
          WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc))
            AND LTRIM(RTRIM(TableNo))=LTRIM(RTRIM(@tableNo))
            AND ISNULL(CANCEL,0)=0
            AND TxnDate>=CONVERT(date,@savedAt)
            AND TxnDate<DATEADD(day,1,CONVERT(date,@savedAt))
            AND ISNULL(SlipPrintRef,0)<>0;`);
      const oldTraceNos = [...new Set(priorSlipRows.recordset.map((entry) => Math.max(0, num(entry.TraceNo, 0))).filter((value) => value > 0))];
      for (const oldTraceNo of oldTraceNos) {
        await tx.request().input("loc", sql.VarChar(10), locCode).input("trace", sql.Float, oldTraceNo)
          .query(`DELETE FROM dbo.Tbl_SlipPrintDetails WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND TraceNo=@trace;
                  DELETE FROM dbo.Tbl_SlipPrintHeder WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND TraceNo=@trace;
                  UPDATE dbo.Tbl_HoldUps SET TRACENO=0, SlipPrintRef=0, SlipPrintVal=0
                  WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND TRACENO=@trace;`);
      }
      await tx.request().input("loc", sql.VarChar(10), locCode).input("tableNo", sql.VarChar(10), tableNo).input("savedAt", sql.DateTime, now)
        .query(`UPDATE dbo.Tbl_HoldUps SET TRACENO=0, SlipPrintRef=0, SlipPrintVal=0
          WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc))
            AND LTRIM(RTRIM(TableNo))=LTRIM(RTRIM(@tableNo))
            AND ISNULL(CANCEL,0)=0
            AND TxnDate>=CONVERT(date,@savedAt)
            AND TxnDate<DATEADD(day,1,CONVERT(date,@savedAt));`);

      if (orderMode === "DI") {
        const tableStatus = await tx.request()
          .input("tableNo", sql.VarChar(10), tableNo)
          .query(`UPDATE dbo.Tbl_Tables
            SET Vaccant='N'
            WHERE LTRIM(RTRIM(TableNo))=LTRIM(RTRIM(@tableNo)) AND Enable=1;`);
        if (tableStatus.rowsAffected[0] < 1) throw new Error("TABLE_STATUS");
      }

      for (const row of rows) {
        const info = menuInfo.get(row.itemCode.toUpperCase());
        const itmCost = info ? info.cost : row.itmCost;
        const kotBot = info && info.kotBot ? info.kotBot : row.kotBot;
        const insertRequest = tx
          .request()
          .input("TableNo", sql.VarChar(10), tableNo)
          .input("TableGroupID", sql.Char(10), tableGroupId || " ")
          .input("StewId", sql.VarChar(10), stewardId)
          .input("ItemCode", sql.VarChar(10), row.itemCode)
          .input("ItemDes", sql.VarChar(50), row.itemDes)
          .input("Qty", sql.Float, row.qty)
          .input("SalesPrice", sql.Float, row.salesPrice)
          .input("KOTBOT", sql.VarChar(2), kotBot)
          .input("OrderMode", sql.VarChar(2), orderMode)
          .input("ItmCost", sql.Float, itmCost)
          .input("DisPre", sql.Float, row.discountPercentage)
          .input("DisVal", sql.Float, row.discountValue)
          .input("ServiceChg", sql.Float, row.serviceCharge)
          .input("BillNetTotal", sql.Float, row.billNetTotal)
          .input("NOPax", sql.VarChar(10), nopax)
          .input("TxnDate", sql.DateTime, now)
          .input("TxnTime", sql.DateTime, now)
          .input("OpenItm", sql.Char(1), row.openItm)
          .input("ITEMNO", sql.Int, row.itemNo)
          .input("OpenItemDes", sql.VarChar(100), row.openItemDes)
          .input("SetMenu", sql.Bit, row.setMenu === 1)
          .input("ForiPax", sql.Int, foreignPax)
          .input("LocCode", sql.VarChar(10), locCode);
        if (paxSchemaReady) {
          // Save order-level Pax metadata once per batch, on its first line.
          // Other item rows keep {} (NOT NULL) to avoid duplicating photo data.
          insertRequest
            .input("PaxAssignments", sql.NVarChar(sql.MAX), row.itemNo === 1 ? paxAssignmentsJson : "{}")
            .input("PaxColors", sql.NVarChar(sql.MAX), row.itemNo === 1 ? paxColorsJson : "{}")
            .input("PaxImages", sql.NVarChar(sql.MAX), row.itemNo === 1 ? paxImagesJson : "{}");
        }
        if (paxSchema.itemPax) insertRequest.input("ItemPax", sql.NVarChar(sql.MAX), JSON.stringify(row.people));
        await insertRequest.query(insertSql);
      }
      const sourceTime = await tx.request()
        .input("savedAt", sql.DateTime, now)
        .query("SELECT CONVERT(varchar(23), @savedAt, 121) AS TxnDateText;");
      sourceCutoff = str(sourceTime.recordset[0]?.TxnDateText, 23).trim();
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }

    return NextResponse.json({
      ok: true,
      inserted: rows.length,
      tableNo,
      sourceGroups: sourceCutoff ? [{ tableNo, orderDay: sourceCutoff.slice(0, 10), cutoff: sourceCutoff }] : [],
    });
  } catch (error) {
    if (error instanceof Error && error.message === "TABLE_STATUS") {
      return NextResponse.json({ ok: false, error: "The selected dining table could not be found or updated. No KOT was saved." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ORDER_REFERENCE") {
      return NextResponse.json({ ok: false, error: "Could not allocate an order number. No KOT was saved." }, { status: 409 });
    }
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
  people: string[];
};

type HoldUpsOrderDto = {
  id: string;
  reference: string;
  serviceType: string;
  time: string;
  stewardId: string;
  stewardName: string;
  tableContext: string;
  tableGroupId: string;
  localPax: number;
  foreignPax: number;
  sourceGroups: Array<{ tableNo: string; orderDay: string; cutoff: string }>;
  traceNo: number;
  slipRefNo: number;
  paxAssignments: Record<string, string>;
  paxColors: Record<string, number>;
  paxImages: Record<string, string>;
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
    const paxSchema = await getPaxColumnStatus(pool);
    const paxAssignmentsExpr = paxSchema.assignments ? "h.PaxAssignments" : "CAST(N'{}' AS nvarchar(max))";
    const paxColorsExpr = paxSchema.colors ? "h.PaxColors" : "CAST(N'{}' AS nvarchar(max))";
    const paxImagesExpr = paxSchema.images ? "h.PaxImages" : "CAST(N'{}' AS nvarchar(max))";
    const itemPaxExpr = paxSchema.itemPax ? "h.ItemPax" : "CAST(N'[]' AS nvarchar(max))";

    const result = await pool
      .request()
      .input("loc", sql.VarChar(10), locCode)
      .query(
        `SELECT TOP 10000
           LTRIM(RTRIM(h.TableNo)) AS TableNo,
           LTRIM(RTRIM(h.TableGroupID)) AS TableGroupID,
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
           ${paxAssignmentsExpr} AS PaxAssignments,
           ${paxColorsExpr} AS PaxColors,
           ${paxImagesExpr} AS PaxImages,
           ${itemPaxExpr} AS ItemPax,
           h.ITEMNO AS ITEMNO,
           h.TxnDate AS TxnDate,
           CONVERT(varchar(23), h.TxnDate, 121) AS TxnDateText,
           h.TxnTime AS TxnTime,
           h.TRACENO AS TraceNo,
           h.SlipPrintRef AS SlipPrintRef,
           u.UserName AS StewardName
         FROM dbo.Tbl_HoldUps h WITH (NOLOCK)
         LEFT JOIN dbo.Tbl_UserDetails u WITH (NOLOCK)
           ON LTRIM(RTRIM(u.UserId)) = LTRIM(RTRIM(h.StewId))
         WHERE ISNULL(h.CANCEL, 0) = 0
           AND (@loc = '' OR LTRIM(RTRIM(h.LocCode)) IN (@loc, ''))
         ORDER BY h.TxnDate DESC, h.TxnTime DESC, h.ITEMNO ASC`,
      );

    const groups = new Map<string, HoldUpsOrderDto>();
    for (const row of result.recordset) {
      const txDate = row.TxnDate instanceof Date ? row.TxnDate : new Date(row.TxnDate);
      const txDateText = str(row.TxnDateText, 23).trim();
      if (Number.isNaN(txDate.getTime()) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(txDateText)) continue;
      const tableNo = str(row.TableNo, 20).trim();
      const dayKey = txDateText.slice(0, 10);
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
          tableGroupId: str(row.TableGroupID, 10).trim(),
          localPax: serviceType === "Dining" ? Math.max(0, nopax - foriPax) : 0,
          foreignPax: serviceType === "Dining" ? foriPax : 0,
          sourceGroups: [{ tableNo, orderDay: dayKey, cutoff: txDateText }],
          traceNo: Math.max(0, num(row.TraceNo, 0)),
          slipRefNo: Math.max(0, num(row.SlipPrintRef, 0)),
          paxAssignments: parsePaxObject(row.PaxAssignments, isString),
          paxColors: parsePaxObject(row.PaxColors, isHue),
          paxImages: parsePaxObject(row.PaxImages, isString),
          total: 0,
          items: 0,
          lines: [],
        };
        groups.set(key, group);
      } else {
        if (!group.tableGroupId) group.tableGroupId = str(row.TableGroupID, 10).trim();
        const sourceGroup = group.sourceGroups[0];
        if (sourceGroup && txDateText > sourceGroup.cutoff) sourceGroup.cutoff = txDateText;
        const rowTraceNo = Math.max(0, num(row.TraceNo, 0));
        const rowSlipRef = Math.max(0, num(row.SlipPrintRef, 0));
        if (!group.traceNo && rowTraceNo) group.traceNo = rowTraceNo;
        if (rowSlipRef > group.slipRefNo) group.slipRefNo = rowSlipRef;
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
        people: parseItemPax(row.ItemPax),
      });
      group.total = Math.round((group.total + qty * unitPrice) * 100) / 100;
    }

    // Rows were pushed newest-first; restore oldest-first line order per order.
    // The POS item count is the number of distinct menu items, not total quantity.
    const orders = [...groups.values()].map((group) => {
      const lines = group.lines.reverse();
      const itemKeys = new Set(lines.map((line) => line.openItm === "Y"
        ? `OPEN:${line.openItemDes.trim().toLocaleUpperCase() || line.itemCode.trim().toLocaleUpperCase()}`
        : line.itemCode.trim().toLocaleUpperCase()));
      return { ...group, items: itemKeys.size, lines };
    });
    return NextResponse.json({ ok: true, orders });
  } catch (error) {
    console.error("HoldUps order list failed:", error);
    return NextResponse.json(
      { ok: false, error: "Could not load orders from HoldUps." },
      { status: 500 },
    );
  }
}
