import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { calculateForwardTotal, type ForwardCalculationConfig } from "@/lib/forwardCalculation";
import { loadPosDynamicCalculationSettings } from "@/lib/posDynamicCalculationSettings";
import { allocatePosSystemSerial } from "@/lib/posSystemSerial";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SourceGroup = { tableNo: string; orderDay: string; cutoff: string };
type PrintLine = { itemCode?: unknown; itemName?: unknown; qty?: unknown; unitPrice?: unknown; costPrice?: unknown; discount?: unknown; exclSerChg?: unknown };
type PrintBody = {
  order?: { serviceType?: unknown; tableNo?: unknown; stewardId?: unknown };
  sourceGroups?: unknown;
  billType?: unknown;
  deliveryCharge?: unknown;
  expectedNetTotal?: unknown;
  lines?: unknown;
};
type Line = { itemCode: string; qty: number; unitPrice: number; costPrice: number; gross: number; discount: number; exclSerChg: boolean };
const SERVICE_MODES: Record<string, string> = { Dining: "DI", "Take Away": "TA", Delivery: "DL", "Pick Up": "PU" };
const BILL_TYPES: Record<string, string> = { Standard: "SD", Cost: "CO", Complimentary: "CM" };
const str = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const num = (value: unknown) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : NaN; };
const money = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;
const flag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());
const clean = (value: unknown) => String(value ?? "").trim().toUpperCase();

async function getCalculationConfig(pool: sql.ConnectionPool, mode: string, locCode: string): Promise<ForwardCalculationConfig> {
  const dynamic = await loadPosDynamicCalculationSettings(pool, locCode);
  if (!dynamic?.dynamicNetTotalFormula) throw new Error("TAX_SETTINGS");
  return {
    mode, serviceChargeEnabled: false, tdlEnabled: false, otherVatEnabled: false, vatEnabled: false,
    serviceChargeRate: 0, tdlRate: 0, otherVatRate: 0, vatRate: 0, otherVatName: "Other VAT",
    itemWiseVatCalculation: false, ...dynamic,
  };
}

function bindSourceGroups(request: sql.Request, groups: SourceGroup[]) {
  groups.forEach((source, index) => {
    request.input(`table${index}`, sql.VarChar(10), source.tableNo)
      .input(`day${index}`, sql.VarChar(10), source.orderDay)
      .input(`cutoff${index}`, sql.VarChar(23), source.cutoff);
  });
  return request;
}

function parseSourceGroups(value: unknown): SourceGroup[] {
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new Error("SOURCE_GROUPS");
  const groups: SourceGroup[] = [];
  for (const entry of value as Array<Record<string, unknown>>) {
    const tableNo = str(entry?.tableNo, 10);
    const orderDay = str(entry?.orderDay, 10);
    const cutoff = str(entry?.cutoff, 23);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDay)
      || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(cutoff)
      || cutoff.slice(0, 10) !== orderDay) throw new Error("SOURCE_GROUPS");
    groups.push({ tableNo, orderDay, cutoff });
  }
  return groups;
}

async function allocateRfRefNo(tx: sql.Transaction, locCode: string): Promise<number> {
  const schema = await tx.request().query(`SELECT CASE WHEN COL_LENGTH(N'dbo.Tbl_Serials', N'LocCode') IS NULL THEN 0 ELSE 1 END AS HasLocCode;`);
  const hasLoc = Number(schema.recordset[0]?.HasLocCode) === 1;
  const request = tx.request();
  if (hasLoc) request.input("loc", sql.Char(10), locCode);
  const where = hasLoc ? "LTRIM(RTRIM(SeriCode))='RF' AND LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc))" : "LTRIM(RTRIM(SeriCode))='RF'";
  const found = await request.query(`SELECT TOP (2) SeriNo FROM dbo.Tbl_Serials WITH (UPDLOCK, HOLDLOCK) WHERE ${where};`);
  if (found.recordset.length !== 1) throw new Error("RF_SERIAL");
  const current = Number(found.recordset[0]?.SeriNo);
  if (!Number.isSafeInteger(current) || current < 0 || current >= Number.MAX_SAFE_INTEGER) throw new Error("RF_SERIAL");
  const next = current + 1;
  const update = tx.request().input("next", sql.Float, next);
  if (hasLoc) update.input("loc", sql.Char(10), locCode);
  const changed = await update.query(`UPDATE dbo.Tbl_Serials SET SeriNo=@next, SeriDate=GETDATE() WHERE ${where};`);
  if (changed.rowsAffected[0] !== 1) throw new Error("RF_SERIAL");
  return next;
}

export async function POST(request: NextRequest) {
  let tx: sql.Transaction | undefined;
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) return NextResponse.json({ ok: false, error: "Please log in before printing a customer slip." }, { status: 401 });
    let access: Awaited<ReturnType<typeof requireWebPermission>>;
    try { access = await requireWebPermission(session, "pos:VIEW"); }
    catch (error) {
      if (error instanceof AccessDeniedError) return NextResponse.json({ ok: false, error: "You do not have access to POS slips." }, { status: 403 });
      throw error;
    }
    if (!isDbConfigured()) return NextResponse.json({ ok: false, error: "POS database is not configured." }, { status: 503 });
    const body = await request.json().catch(() => null) as PrintBody | null;
    if (!body?.order || !Array.isArray(body.lines) || !body.lines.length || body.lines.length > 200) {
      return NextResponse.json({ ok: false, error: "Invalid customer slip data." }, { status: 400 });
    }
    const serviceType = str(body.order.serviceType, 20);
    const mode = SERVICE_MODES[serviceType];
    const billTypeText = str(body.billType, 20);
    const billType = BILL_TYPES[billTypeText];
    if (!mode || !billType) return NextResponse.json({ ok: false, error: "Invalid service mode or bill type." }, { status: 400 });
    const locCode = str(access.defaultLocation, 10);
    if (!locCode) return NextResponse.json({ ok: false, error: "A default POS location is required." }, { status: 403 });
    const sourceGroups = parseSourceGroups(body.sourceGroups);
    const rawLines = body.lines as PrintLine[];
    const lines: Line[] = [];
    for (const [index, raw] of rawLines.entries()) {
      const itemCode = str(raw?.itemCode, 15);
      const qty = num(raw?.qty);
      const unitPrice = num(raw?.unitPrice);
      const costPrice = num(raw?.costPrice ?? 0);
      const discount = num(raw?.discount ?? 0);
      if (!itemCode || !Number.isFinite(qty) || qty <= 0 || qty > 999 || !Number.isFinite(unitPrice) || unitPrice < 0
        || !Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(discount) || discount < 0) {
        return NextResponse.json({ ok: false, error: `Invalid customer slip line ${index + 1}.` }, { status: 400 });
      }
      const gross = money(qty * unitPrice);
      if (discount > gross + 0.005) return NextResponse.json({ ok: false, error: `Discount exceeds item total on line ${index + 1}.` }, { status: 400 });
      lines.push({ itemCode, qty, unitPrice, costPrice, gross, discount: money(discount), exclSerChg: flag(raw?.exclSerChg) });
    }
    const deliveryCharge = serviceType === "Delivery" ? num(body.deliveryCharge ?? 0) : 0;
    if (!Number.isFinite(deliveryCharge) || deliveryCharge < 0) return NextResponse.json({ ok: false, error: "Invalid delivery charge." }, { status: 400 });
    const gross = money(lines.reduce((sum, line) => sum + line.gross, 0));
    const discount = money(lines.reduce((sum, line) => sum + line.discount, 0));
    if (discount > gross + 0.005) return NextResponse.json({ ok: false, error: "Discount exceeds gross." }, { status: 400 });
    const pool = await getPool();
    const locationLookup = await pool.request().input("loc", sql.Char(10), locCode)
      .query("SELECT RTRIM(LocDes) AS LocationName FROM dbo.Tbl_LocationMaster WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc));");
    const locationName = str(locationLookup.recordset[0]?.LocationName, 100) || locCode;
    const config = await getCalculationConfig(pool, mode, locCode);
    const calculation = calculateForwardTotal({ gross, discount, deliveryCharge, lines: lines.map((line) => ({ itemCode: line.itemCode, gross: line.gross, discount: line.discount, exclSerChg: line.exclSerChg })) }, config);
    const netTotal = calculation.netTotal;
    const expectedNet = num(body.expectedNetTotal);
    if (!Number.isFinite(expectedNet) || Math.abs(expectedNet - netTotal) > 0.02) return NextResponse.json({ ok: false, error: "The customer slip total no longer matches current tax settings. Reopen settlement and retry." }, { status: 409 });

    const whereGroups = sourceGroups.map((_, index) => `(ISNULL(LTRIM(RTRIM(TableNo)),'')=@table${index}
        AND TxnDate>=CONVERT(datetime,@day${index},120)
        AND TxnDate<DATEADD(day,1,CONVERT(datetime,@day${index},120))
        AND TxnDate<=CONVERT(datetime,@cutoff${index},121))`);

    tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const holdRequest = bindSourceGroups(tx.request().input("loc", sql.Char(10), locCode), sourceGroups);
    const holdRows = await holdRequest.query(`SELECT TRACENO AS TraceNo FROM dbo.Tbl_HoldUps WITH (UPDLOCK, HOLDLOCK)
        WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND ISNULL(CANCEL,0)=0
          AND (${whereGroups.join(" OR ")});`);
    if (!holdRows.recordset.length) throw new Error("ORDER_CHANGED");
    const oldTraceNos = [...new Set(holdRows.recordset.map((row) => Number(row.TraceNo)).filter((value) => Number.isSafeInteger(value) && value > 0))];
    const traceNo = oldTraceNos.length === 1 && holdRows.recordset.every((row) => Number(row.TraceNo) === oldTraceNos[0])
      ? oldTraceNos[0]
      : await allocatePosSystemSerial(tx, locCode);
    const refNo = await allocateRfRefNo(tx, locCode);
    const oldTraceSet = [...new Set([...oldTraceNos, traceNo])];
    for (const oldTrace of oldTraceSet) {
      await tx.request().input("loc", sql.Char(10), locCode).input("trace", sql.Float, oldTrace)
        .query(`DELETE FROM dbo.Tbl_SlipPrintDetails WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND TraceNo=@trace;
          DELETE FROM dbo.Tbl_SlipPrintHeder WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND TraceNo=@trace;`);
    }
    const updateHoldUps = bindSourceGroups(tx.request().input("loc", sql.Char(10), locCode)
      .input("trace", sql.Float, traceNo).input("ref", sql.Float, refNo).input("value", sql.Float, netTotal), sourceGroups);
    const updated = await updateHoldUps.query(`UPDATE dbo.Tbl_HoldUps SET TRACENO=@trace, SlipPrintRef=@ref, SlipPrintVal=@value
      WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc)) AND ISNULL(CANCEL,0)=0 AND (${whereGroups.join(" OR ")});`);
    if (!updated.rowsAffected[0]) throw new Error("ORDER_CHANGED");

    const serviceCharge = money((config.dynamicRules ?? []).filter((rule) => rule.enabled && rule.modes.includes(mode) && rule.kind === "CHARGE")
      .reduce((sum, rule) => sum + (calculation.dynamicBreakdown?.find((entry) => clean(entry.code) === clean(rule.code))?.amount ?? 0), 0));
    const activeTaxes = (config.dynamicRules ?? []).filter((rule) => rule.enabled && rule.modes.includes(mode) && rule.kind === "TAX");
    const amountFor = (rule: typeof activeTaxes[number]) => calculation.dynamicBreakdown?.find((entry) => clean(entry.code) === clean(rule.code))?.amount ?? 0;
    const tdl = money(activeTaxes.filter((rule) => clean(rule.code) === "TDL" || clean(rule.name) === "TDL").reduce((sum, rule) => sum + amountFor(rule), 0));
    const vat = money(activeTaxes.filter((rule) => clean(rule.code) === "VAT" || clean(rule.name) === "VAT").reduce((sum, rule) => sum + amountFor(rule), 0));
    const otherVat = money(activeTaxes.filter((rule) => !["TDL", "VAT"].includes(clean(rule.code)) && !["TDL", "VAT"].includes(clean(rule.name))).reduce((sum, rule) => sum + amountFor(rule), 0));
    const now = new Date();
    const discountPercentage = gross > 0 ? money(discount / gross * 100) : 0;
    const tableNo = str(body.order.tableNo, 10) || " ";
    const billTypeCode = billType;
    await tx.request()
      .input("RefNo", sql.Float, refNo).input("TraceNo", sql.Float, traceNo)
      .input("UserID", sql.Char(10), str(session.userId, 10) || " ")
      .input("TableNo", sql.Char(10), tableNo)
      .input("Gross", sql.Float, gross).input("DisVal", sql.Float, discount).input("DisPre", sql.Float, discountPercentage)
      .input("GrossAfterDis", sql.Float, money(gross - discount)).input("SerChg", sql.Float, serviceCharge)
      .input("PackChg", sql.Float, 0).input("TDL", sql.Float, tdl).input("VAT", sql.Float, vat).input("OtherVAT", sql.Float, otherVat)
      .input("DeliveryChg", sql.Float, deliveryCharge).input("NetTotal", sql.Float, netTotal)
      .input("TxnDate", sql.DateTime, now).input("TxnTime", sql.DateTime, now)
      .input("BillType", sql.Char(2), billTypeCode).input("LocCode", sql.Char(10), locCode).input("BIRTHNO", sql.Float, 0)
      .query(`INSERT INTO dbo.Tbl_SlipPrintHeder
        (RefNo,TraceNo,UserID,TableNo,Gross,DisVal,DisPre,GRossAFDis,SerChg,PackChg,TDL,VAT,OtherVAT,DeleveryChg,NetTotal,TxnDate,TxnTime,BillType,LocCode,BIRTHNO)
        VALUES (@RefNo,@TraceNo,@UserID,@TableNo,@Gross,@DisVal,@DisPre,@GrossAfterDis,@SerChg,@PackChg,@TDL,@VAT,@OtherVAT,@DeliveryChg,@NetTotal,@TxnDate,@TxnTime,@BillType,@LocCode,@BIRTHNO);`);
    for (const line of lines) {
      await tx.request()
        .input("RefNo", sql.Float, refNo).input("TraceNo", sql.Float, traceNo).input("ItemCode", sql.Char(15), line.itemCode)
        .input("Qty", sql.Float, line.qty).input("UnitPrice", sql.Float, line.unitPrice).input("Amount", sql.Float, line.gross)
        .input("Cost", sql.Float, line.costPrice).input("CostAmt", sql.Float, money(line.costPrice * line.qty)).input("LocCode", sql.Char(10), locCode)
        .query(`INSERT INTO dbo.Tbl_SlipPrintDetails (RefNo,TraceNo,ItemCode,Qty,UnitPrice,Amount,Cost,CostAmt,LocCode)
          VALUES (@RefNo,@TraceNo,@ItemCode,@Qty,@UnitPrice,@Amount,@Cost,@CostAmt,@LocCode);`);
    }
    await tx.commit();
    tx = undefined;
    return NextResponse.json({ ok: true, refNo, traceNo, locCode, locationName, netTotal }, { status: 201 });
  } catch (error) {
    if (tx) await tx.rollback().catch(() => undefined);
    if (error instanceof Error && error.message === "TAX_SETTINGS") return NextResponse.json({ ok: false, error: "Tax definitions or the Net Total formula are missing for this location." }, { status: 503 });
    if (error instanceof Error && error.message === "SOURCE_GROUPS") return NextResponse.json({ ok: false, error: "Refresh Orders and retry printing this customer slip." }, { status: 400 });
    if (error instanceof Error && error.message === "RF_SERIAL") return NextResponse.json({ ok: false, error: "The RF reference serial is missing or invalid." }, { status: 409 });
    if (error instanceof Error && error.message === "ORDER_CHANGED") return NextResponse.json({ ok: false, error: "The open order changed. Refresh Orders and retry." }, { status: 409 });
    console.error("Customer slip persistence failed:", error);
    return NextResponse.json({ ok: false, error: "Customer slip could not be saved. Nothing was printed." }, { status: 500 });
  }
}
