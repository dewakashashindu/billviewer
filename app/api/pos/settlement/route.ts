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

type ServiceType = "Dining" | "Take Away" | "Delivery" | "Pick Up";
type BillKind = "Standard" | "Cost" | "Complimentary";
type SettlementLineInput = {
  itemCode?: unknown;
  itemName?: unknown;
  qty?: unknown;
  unitPrice?: unknown;
  costPrice?: unknown;
  discount?: unknown;
  lineItemDiscountPercentage?: unknown;
  discountRemarks?: unknown;
  openItem?: unknown;
  openItemName?: unknown;
  setMenu?: unknown;
};
type SettlementBody = {
  order?: {
    serviceType?: unknown;
    tableNo?: unknown;
    stewardId?: unknown;
    localPax?: unknown;
    foreignPax?: unknown;
    customerId?: unknown;
    remarks?: unknown;
    deliveryId?: unknown;
  };
  billType?: unknown;
  deliveryCharge?: unknown;
  expectedNetTotal?: unknown;
  lines?: unknown;
  payments?: unknown;
  sourceGroups?: unknown;
  traceSourceGroups?: unknown;
};
type SettlementLine = {
  itemCode: string;
  itemName: string;
  qty: number;
  unitPrice: number;
  costPrice: number;
  gross: number;
  discount: number;
  lineItemDiscountPercentage: number;
  lineItemDiscountAmount: number;
  discountRemarks: string;
  openItem: boolean;
  openItemName: string;
  setMenu: boolean;
  salesDept: string;
};
type SettlementPayment = { payCode: string; tendered: number; remarks: string; isCash: boolean };
type SourceGroup = { tableNo: string; orderDay: string; cutoff: string };

const SERVICE_MODES: Record<ServiceType, string> = {
  Dining: "DI",
  "Take Away": "TA",
  Delivery: "DL",
  "Pick Up": "PU",
};
const BILL_TYPES: Record<BillKind, string> = { Standard: "SD", Cost: "CO", Complimentary: "CM" };
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const number = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
};
const money = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;
const flag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());
const cleanCode = (value: unknown) => String(value ?? "").trim().toUpperCase();

async function getCalculationConfig(pool: sql.ConnectionPool, mode: string, locCode: string): Promise<ForwardCalculationConfig> {
  const dynamic = await loadPosDynamicCalculationSettings(pool, locCode);
  if (!dynamic?.dynamicNetTotalFormula) throw new Error("TAX_SETTINGS");
  return {
    mode,
    serviceChargeEnabled: false,
    tdlEnabled: false,
    otherVatEnabled: false,
    vatEnabled: false,
    serviceChargeRate: 0,
    tdlRate: 0,
    otherVatRate: 0,
    vatRate: 0,
    otherVatName: "Other VAT",
    itemWiseVatCalculation: false,
    ...dynamic,
  };
}

async function loadSalesDepartments(pool: sql.ConnectionPool, itemCodes: string[]): Promise<Map<string, string>> {
  const output = new Map<string, string>();
  if (!itemCodes.length) return output;
  const schema = await pool.request().query(`
    SELECT LOWER(COLUMN_NAME) AS ColumnName
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='dbo' AND TABLE_NAME='Tbl_MenuItems';
  `);
  const columns = new Set<string>(schema.recordset.map((row) => String(row.ColumnName ?? "").toLowerCase()));
  const deptColumn = columns.has("salesdeptcode") ? "SalesDeptCode" : columns.has("salesdept") ? "SalesDept" : "";
  const req = pool.request();
  itemCodes.forEach((code, index) => req.input(`item${index}`, sql.VarChar(50), code));
  const deptExpr = deptColumn ? `LTRIM(RTRIM(ISNULL([${deptColumn}], '')))` : "CAST('' AS varchar(10))";
  const result = await req.query(`
    SELECT LTRIM(RTRIM(MenuItmId)) AS ItemCode, ${deptExpr} AS SalesDept
    FROM dbo.Tbl_MenuItems
    WHERE LTRIM(RTRIM(MenuItmId)) IN (${itemCodes.map((_, index) => `@item${index}`).join(",")});
  `);
  for (const row of result.recordset) output.set(cleanCode(row.ItemCode), text(row.SalesDept, 10));
  return output;
}

export async function POST(request: NextRequest) {
  let tx: sql.Transaction | undefined;
  try {
    const sessionValue = request.cookies.get(SESSION_COOKIE)?.value;
    const session = sessionValue ? await verifySessionValue(sessionValue) : null;
    if (!session) return NextResponse.json({ ok: false, error: "Please log in before settling a bill." }, { status: 401 });

    let access: Awaited<ReturnType<typeof requireWebPermission>>;
    try {
      access = await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) return NextResponse.json({ ok: false, error: "You do not have access to POS settlement." }, { status: 403 });
      throw error;
    }
    if (!isDbConfigured()) return NextResponse.json({ ok: false, error: "POS database is not configured." }, { status: 503 });

    const body = await request.json().catch(() => null) as SettlementBody | null;
    if (!body?.order || !Array.isArray(body.lines) || !body.lines.length || body.lines.length > 200 || !Array.isArray(body.payments)) {
      return NextResponse.json({ ok: false, error: "Invalid settlement data." }, { status: 400 });
    }

    const rawSourceGroups = Array.isArray(body.sourceGroups) ? body.sourceGroups as Array<Record<string, unknown>> : [];
    if (rawSourceGroups.length > 20) return NextResponse.json({ ok: false, error: "Too many source orders to settle at once." }, { status: 400 });
    const sourceGroups: SourceGroup[] = [];
    for (const raw of rawSourceGroups) {
      const tableNo = text(raw?.tableNo, 10);
      const orderDay = text(raw?.orderDay, 10);
      const cutoff = text(raw?.cutoff, 23);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDay) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(cutoff) || cutoff.slice(0, 10) !== orderDay) {
        return NextResponse.json({ ok: false, error: "Invalid HoldUps source reference. Refresh Orders and retry." }, { status: 400 });
      }
      sourceGroups.push({ tableNo, orderDay, cutoff });
    }
    const rawTraceSourceGroups = Array.isArray(body.traceSourceGroups) ? body.traceSourceGroups as Array<Record<string, unknown>> : rawSourceGroups;
    if (rawTraceSourceGroups.length > 20) return NextResponse.json({ ok: false, error: "Too many source orders for serial allocation." }, { status: 400 });
    const traceSourceGroups: SourceGroup[] = [];
    for (const raw of rawTraceSourceGroups) {
      const tableNo = text(raw?.tableNo, 10);
      const orderDay = text(raw?.orderDay, 10);
      const cutoff = text(raw?.cutoff, 23);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDay) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(cutoff) || cutoff.slice(0, 10) !== orderDay) {
        return NextResponse.json({ ok: false, error: "Invalid serial source reference. Refresh Orders and retry." }, { status: 400 });
      }
      traceSourceGroups.push({ tableNo, orderDay, cutoff });
    }

    const serviceType = text(body.order.serviceType, 20) as ServiceType;
    const mode = SERVICE_MODES[serviceType];
    const billKind = text(body.billType, 20) as BillKind;
    const billType = BILL_TYPES[billKind];
    if (!mode || !billType) return NextResponse.json({ ok: false, error: "Invalid order mode or bill type." }, { status: 400 });

    const pool = await getPool();
    const locCode = text(access.defaultLocation, 10);
    if (!locCode) return NextResponse.json({ ok: false, error: "A default POS location is required." }, { status: 403 });
    const locationLookup = await pool.request().input("loc", sql.Char(10), locCode)
      .query("SELECT RTRIM(LocDes) AS LocationName FROM dbo.Tbl_LocationMaster WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc));");
    const locationName = text(locationLookup.recordset[0]?.LocationName, 100) || locCode;
    const cashierName = text(session.userName, 100) || text(session.loginName, 100) || text(session.userId, 100);
    const tableNo = text(body.order.tableNo, 10);
    const stewardId = text(body.order.stewardId, 10);
    if (serviceType === "Dining" && (!tableNo || !stewardId)) {
      return NextResponse.json({ ok: false, error: "Dining settlement requires the table and steward details." }, { status: 400 });
    }
    const localPax = Math.max(0, Math.floor(number(body.order.localPax ?? 0)) || 0);
    const foreignPax = Math.max(0, Math.floor(number(body.order.foreignPax ?? 0)) || 0);
    const customerId = text(body.order.customerId, 10) || " ";
    const remarks = text(body.order.remarks, 200) || " ";
    const deliveryId = text(body.order.deliveryId, 15) || " ";
    const deliveryCharge = serviceType === "Delivery" ? number(body.deliveryCharge ?? 0) : 0;
    if (!Number.isFinite(deliveryCharge) || deliveryCharge < 0) return NextResponse.json({ ok: false, error: "Invalid delivery charge." }, { status: 400 });

    const rawLines = body.lines as SettlementLineInput[];
    const lines: SettlementLine[] = [];
    for (const [index, raw] of rawLines.entries()) {
      const itemCode = text(raw?.itemCode, 10);
      const qty = number(raw?.qty);
      const unitPrice = number(raw?.unitPrice);
      const costPrice = number(raw?.costPrice ?? 0);
      const discount = number(raw?.discount ?? 0);
      const lineItemDiscountPercentage = number(raw?.lineItemDiscountPercentage ?? 0);
      const discountRemarks = text(raw?.discountRemarks, 50) || " ";
      const openItem = flag(raw?.openItem);
      const itemName = text(raw?.itemName, 300) || itemCode || `Open item ${index + 1}`;
      const openItemName = openItem ? text(raw?.openItemName, 300) || itemName : " ";
      if ((!itemCode && !openItem) || !Number.isFinite(qty) || qty <= 0 || qty > 999 || !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1_000_000 || !Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(discount) || discount < 0
        || !Number.isFinite(lineItemDiscountPercentage) || lineItemDiscountPercentage < 0 || lineItemDiscountPercentage > 100) {
        return NextResponse.json({ ok: false, error: `Invalid bill item on line ${index + 1}.` }, { status: 400 });
      }
      const gross = money(qty * unitPrice);
      if (discount > gross + 0.005) return NextResponse.json({ ok: false, error: `Discount exceeds line amount on line ${index + 1}.` }, { status: 400 });
      const lineItemDiscountAmount = money(gross * lineItemDiscountPercentage / 100);
      if (lineItemDiscountAmount > discount + 0.02) return NextResponse.json({ ok: false, error: `Item discount does not match the total discount on line ${index + 1}.` }, { status: 400 });
      lines.push({ itemCode: itemCode || "OPENITEM", itemName, qty, unitPrice, costPrice, gross, discount: money(Math.min(gross, discount)), lineItemDiscountPercentage, lineItemDiscountAmount, discountRemarks, openItem, openItemName, setMenu: flag(raw?.setMenu), salesDept: "" });
    }

    const salesDepartments = await loadSalesDepartments(pool, [...new Set(lines.filter((line) => !line.openItem).map((line) => line.itemCode))]);
    for (const line of lines) line.salesDept = salesDepartments.get(cleanCode(line.itemCode)) ?? "";

    const gross = money(lines.reduce((sum, line) => sum + line.gross, 0));
    const discount = money(lines.reduce((sum, line) => sum + line.discount, 0));
    if (discount > gross + 0.005) return NextResponse.json({ ok: false, error: "Bill discount exceeds gross." }, { status: 400 });
    const config = await getCalculationConfig(pool, mode, locCode);
    const calculationLines = lines.map((line) => ({ itemCode: line.itemCode, gross: line.gross, discount: line.discount }));
    const calculation = calculateForwardTotal({ gross, discount, deliveryCharge, lines: calculationLines }, config);
    // Complimentary bills retain cost-based gross and calculated tax values for
    // reporting, while the customer-facing amount due remains zero.
    const netTotal = billKind === "Complimentary" ? 0 : calculation.netTotal;
    const expectedNet = number(body.expectedNetTotal);
    if (!Number.isFinite(expectedNet) || Math.abs(expectedNet - netTotal) > 0.02) {
      return NextResponse.json({ ok: false, error: "The bill total changed or does not match the current tax settings. Reopen settlement and try again." }, { status: 409 });
    }

    const paymentModesResult = await pool.request().query(`
      SELECT LTRIM(RTRIM(PayCode)) AS PayCode,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(Cash, '0')))) IN ('1','Y','T') THEN 1 ELSE 0 END AS IsCash,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL([OneOff], '0')))) IN ('1','Y','T') THEN 1 ELSE 0 END AS OneOff,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL([COMPLEMENTRY], '0')))) IN ('1','Y','T') THEN 1 ELSE 0 END AS Complimentary,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL([RmksNeed], '0')))) IN ('1','Y','T') THEN 1 ELSE 0 END AS RemarksNeed
      FROM dbo.Tbl_PaymentModes
      WHERE ISNULL(Enable, 0) = 1
        AND UPPER(LTRIM(RTRIM(ISNULL(DoNotShowInSales, '0')))) NOT IN ('1','Y','T');
    `);
    const paymentModeByCode = new Map<string, { isCash: boolean; oneOff: boolean; complimentary: boolean; remarksNeed: boolean }>();
    for (const row of paymentModesResult.recordset) paymentModeByCode.set(cleanCode(row.PayCode), {
      isCash: Boolean(row.IsCash),
      oneOff: Boolean(row.OneOff),
      complimentary: Boolean(row.Complimentary),
      remarksNeed: Boolean(row.RemarksNeed),
    });
    const payments: SettlementPayment[] = [];
    const seenPayCodes = new Set<string>();
    for (const [index, raw] of (body.payments as Array<Record<string, unknown>>).entries()) {
      const payCode = text(raw?.payCode, 10);
      const tendered = number(raw?.tendered);
      if (!payCode || !Number.isFinite(tendered) || tendered < 0 || tendered > 100_000_000 || seenPayCodes.has(cleanCode(payCode))) {
        return NextResponse.json({ ok: false, error: `Invalid payment on row ${index + 1}.` }, { status: 400 });
      }
      const paymentMode = paymentModeByCode.get(cleanCode(payCode));
      if (!paymentMode) return NextResponse.json({ ok: false, error: `Payment method ${payCode} is not enabled.` }, { status: 400 });
      if (tendered <= 0 && !(billKind === "Complimentary" && paymentMode.complimentary && number(body.expectedNetTotal) === 0)) continue;
      const paymentRemark = text(raw?.remarks, 200);
      if ((tendered > 0 || (billKind === "Complimentary" && paymentMode.complimentary)) && paymentMode.remarksNeed && !paymentRemark) {
        return NextResponse.json({ ok: false, error: `A remark is required for payment method ${payCode}.` }, { status: 400 });
      }
      seenPayCodes.add(cleanCode(payCode));
      payments.push({ payCode, tendered: money(tendered), remarks: paymentRemark || " ", isCash: paymentMode.isCash });
    }
    const positivePaymentModes = payments.filter((payment) => payment.tendered > 0).map((payment) => paymentModeByCode.get(cleanCode(payment.payCode))!);
    if (billKind === "Complimentary") {
      const compPayment = payments.length === 1 ? paymentModeByCode.get(cleanCode(payments[0].payCode)) : undefined;
      if (!compPayment?.complimentary || Math.abs(payments[0].tendered - netTotal) > 0.02) {
        return NextResponse.json({ ok: false, error: "Complimentary bills must use only the enabled Complimentary payment mode for the full net total." }, { status: 400 });
      }
    } else if (payments.some((payment) => paymentModeByCode.get(cleanCode(payment.payCode))?.complimentary && payment.tendered > 0)) {
      return NextResponse.json({ ok: false, error: "The Complimentary payment mode can only be used with Complimentary bill type." }, { status: 400 });
    }
    if (positivePaymentModes.some((paymentMode) => paymentMode.oneOff) && positivePaymentModes.length !== 1) {
      return NextResponse.json({ ok: false, error: "A OneOff payment mode cannot be combined with another payment mode." }, { status: 400 });
    }
    const tenderedTotal = money(payments.reduce((sum, payment) => sum + payment.tendered, 0));
    if (tenderedTotal + 0.005 < netTotal) return NextResponse.json({ ok: false, error: `Payment is short by Rs. ${money(netTotal - tenderedTotal).toFixed(2)}.` }, { status: 400 });
    let change = money(Math.max(0, tenderedTotal - netTotal));
    const cashTotal = payments.filter((payment) => payment.isCash).reduce((sum, payment) => sum + payment.tendered, 0);
    if (change > 0.005 && cashTotal + 0.005 < change) return NextResponse.json({ ok: false, error: "Change can only be returned from a cash tender." }, { status: 400 });
    const actualAmounts = payments.map((payment) => {
      const reduction = payment.isCash ? Math.min(payment.tendered, change) : 0;
      change = money(Math.max(0, change - reduction));
      return money(payment.tendered - reduction);
    });

    const taxAmountForLine = (lineIndex: number) => {
      const values = calculation.lines?.[lineIndex]?.dynamicValues;
      if (values && config.dynamicRules) {
        return money(config.dynamicRules.filter((rule) => rule.enabled && rule.modes.includes(mode) && rule.kind === "TAX")
          .reduce((sum, rule) => sum + (values[rule.code] ?? values[rule.code.toUpperCase()] ?? 0), 0));
      }
      const line = calculation.lines?.[lineIndex];
      return money((line?.tdl ?? 0) + (line?.otherVat ?? 0) + (line?.vat ?? 0));
    };
    const getBreakdown = (codes: string[], names: string[]) => calculation.dynamicBreakdown?.find((rule) =>
      codes.includes(rule.code.trim().toUpperCase()) || names.includes(rule.name.trim().toLowerCase()),
    )?.amount ?? 0;
    const serviceCharge = money(calculation.serviceCharge || getBreakdown(["SC"], ["service charge"]));
    const tdl = money(calculation.tdl || getBreakdown(["TDL"], ["tdl"]));
    const otherVat = money(calculation.otherVat || getBreakdown(["OVAT"], ["other vat"]));
    const vat = money(calculation.vat || getBreakdown(["VAT"], ["vat"]));
    const otherServiceCharge = money((config.dynamicRules ?? [])
      .filter((rule) => rule.enabled && rule.modes.includes(mode) && rule.kind === "CHARGE"
        && !["SC", "DEL", "DELIVERY", "PACK", "PACKING"].includes(rule.code.trim().toUpperCase())
        && !["service charge", "delivery", "delivery charge", "packing", "packing charge"].includes(rule.name.trim().toLowerCase()))
      .reduce((sum, rule) => sum + (calculation.dynamicBreakdown?.find((entry) => entry.code.toUpperCase() === rule.code.toUpperCase())?.amount ?? 0), 0));
    const billTaxVatRules = (config.dynamicRules ?? []).filter((rule) => rule.enabled && rule.modes.includes(mode)
      && ["TAX", "CHARGE"].includes(rule.kind)
      && (calculation.dynamicBreakdown?.find((entry) => entry.code.trim().toUpperCase() === rule.code.trim().toUpperCase())?.amount ?? 0) > 0);
    if (billTaxVatRules.some((rule) => rule.code.trim().length > 10)) throw new Error("TAXVAT_CODE");

    tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const billReferenceSchema = await tx.request().query(`
      SELECT LOWER(TABLE_NAME) AS TableName, LOWER(COLUMN_NAME) AS ColumnName
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA='dbo' AND TABLE_NAME IN ('Tbl_BillHeader','Tbl_BillDetails');
    `);
    const billReferenceColumns = new Set<string>(billReferenceSchema.recordset.map((row) => `${String(row.TableName ?? "")}.${String(row.ColumnName ?? "")}`));
    const billHeaderHasRefNo = billReferenceColumns.has("tbl_billheader.refno");
    const billDetailsHasRefNo = billReferenceColumns.has("tbl_billdetails.refno");
    const headerRefNoColumn = billHeaderHasRefNo ? ", RefNo" : "";
    const headerRefNoValue = billHeaderHasRefNo ? ", @RefNo" : "";
    const detailsRefNoColumn = billDetailsHasRefNo ? ", RefNo" : "";
    const detailsRefNoValue = billDetailsHasRefNo ? ", @RefNo" : "";

    const counter = await tx.request()
      .input("loc", sql.Char(10), locCode)
      .input("type", sql.VarChar(10), "INV")
      .query(`SELECT RTRIM(Prefix) AS Prefix, TxnNo, Enable
        FROM dbo.Tbl_TxnNumbers WITH (UPDLOCK, HOLDLOCK)
        WHERE LTRIM(RTRIM(LocCode)) = LTRIM(RTRIM(@loc)) AND LTRIM(RTRIM(TxnType)) = @type;`);
    if (counter.recordset.length !== 1 || !flag(counter.recordset[0].Enable)) throw new Error("COUNTER");
    const prefix = text(counter.recordset[0].Prefix, 15);
    const currentTxnNo = number(counter.recordset[0].TxnNo);
    if (!prefix || !Number.isSafeInteger(currentTxnNo) || currentTxnNo < 0) throw new Error("COUNTER");
    const nextTxnNo = currentTxnNo + 1;
    const billNo = `${prefix}${String(nextTxnNo).padStart(6, "0")}`;
    if (billNo.length > 15) throw new Error("COUNTER");
    if (billTaxVatRules.length && billNo.length > 10) throw new Error("TAXVAT_BILLNO");
    const duplicate = await tx.request()
      .input("loc", sql.Char(10), locCode)
      .input("bill", sql.Char(15), billNo)
      .query(`SELECT COUNT_BIG(*) AS Total FROM dbo.Tbl_BillHeader WITH (UPDLOCK, HOLDLOCK)
        WHERE LTRIM(RTRIM(LocCode)) = LTRIM(RTRIM(@loc)) AND LTRIM(RTRIM(BillNo)) = LTRIM(RTRIM(@bill));`);
    if (Number(duplicate.recordset[0]?.Total ?? 0) > 0) throw new Error("DUPLICATE_BILL");

    let systemSerialNo = 0;
    let slipRefNo = 0;
    if (traceSourceGroups.length) {
      const traceConditions = traceSourceGroups.map((_, index) => `(ISNULL(LTRIM(RTRIM(TableNo)),'')=@traceTable${index}
        AND TxnDate>=CONVERT(datetime,@traceDay${index},120)
        AND TxnDate<DATEADD(day,1,CONVERT(datetime,@traceDay${index},120))
        AND TxnDate<=CONVERT(datetime,@traceCutoff${index},121))`);
      const traceRequest = tx.request().input("traceLoc", sql.Char(10), locCode);
      traceSourceGroups.forEach((source, index) => {
        traceRequest.input(`traceTable${index}`, sql.VarChar(10), source.tableNo)
          .input(`traceDay${index}`, sql.VarChar(10), source.orderDay)
          .input(`traceCutoff${index}`, sql.VarChar(23), source.cutoff);
      });
      const traceRows = await traceRequest.query(`SELECT TRACENO AS TraceNo, SlipPrintRef
        FROM dbo.Tbl_HoldUps WITH (UPDLOCK, HOLDLOCK)
        WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@traceLoc)) AND ISNULL(CANCEL,0)=0
          AND (${traceConditions.join(" OR ")});`);
      if (!traceRows.recordset.length) throw new Error("HOLDUPS_CHANGED");
      const existingTraceNos = [...new Set(traceRows.recordset.map((row) => Number(row.TraceNo)).filter((value) => Number.isSafeInteger(value) && value > 0))];
      if (existingTraceNos.length === 1 && traceRows.recordset.every((row) => Number(row.TraceNo) === existingTraceNos[0])) {
        systemSerialNo = existingTraceNos[0];
      } else {
        systemSerialNo = await allocatePosSystemSerial(tx, locCode);
        const updateTrace = tx.request().input("traceLoc", sql.Char(10), locCode).input("systemSerial", sql.Float, systemSerialNo);
        traceSourceGroups.forEach((source, index) => {
          updateTrace.input(`traceTable${index}`, sql.VarChar(10), source.tableNo)
            .input(`traceDay${index}`, sql.VarChar(10), source.orderDay)
            .input(`traceCutoff${index}`, sql.VarChar(23), source.cutoff);
        });
        await updateTrace.query(`UPDATE dbo.Tbl_HoldUps SET TRACENO=@systemSerial
          WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@traceLoc)) AND ISNULL(CANCEL,0)=0
            AND (${traceConditions.join(" OR ")});`);
      }
      slipRefNo = traceRows.recordset.reduce((max, row) => Math.max(max, number(row.SlipPrintRef ?? 0) || 0), 0);
    } else {
      systemSerialNo = await allocatePosSystemSerial(tx, locCode);
    }

    const header = tx.request()
      .input("LocCode", sql.Char(10), locCode)
      .input("BillNo", sql.Char(15), billNo)
      .input("DeptID", sql.Char(10), lines.find((line) => line.salesDept)?.salesDept || " ")
      .input("Gross", sql.Float, gross)
      .input("DisPre", sql.Float, gross > 0 ? money(discount / gross * 100) : 0)
      .input("DisVal", sql.Float, discount)
      .input("GrossAfterDis", sql.Float, money(gross - discount))
      .input("SerChg", sql.Float, serviceCharge)
      .input("OtherSerChg", sql.Float, otherServiceCharge)
      .input("VAT", sql.Float, vat)
      .input("TDL", sql.Float, tdl)
      .input("PackChg", sql.Float, 0)
      .input("DelChg", sql.Float, deliveryCharge)
      .input("NetTotal", sql.Float, netTotal)
      .input("CasherID", sql.Char(10), text(session.userId, 10) || " ")
      .input("StewID", sql.Char(10), stewardId || " ")
      .input("NOPax", sql.Float, localPax + foreignPax)
      .input("TableNo", sql.Char(10), tableNo || " ")
      .input("RefNo", sql.Float, slipRefNo)
      .input("BillType", sql.Char(2), billType)
      .input("OrderMode", sql.Char(2), mode)
      .input("CusID", sql.Char(10), customerId)
      .input("DeliveryId", sql.Char(15), deliveryId)
      .input("Rmks", sql.VarChar(200), remarks)
      .input("OtherVAT", sql.Float, otherVat)
      .input("TRACENO", sql.Float, 0)
      .input("SysSerialNo", sql.Float, systemSerialNo)
      .input("MemberID", sql.Char(10), " ")
      .input("VatCusID", sql.VarChar(50), " ")
      .input("VatCusName", sql.VarChar(500), " ")
      .input("DeleveryAreaID", sql.Char(10), " ")
      .input("DeleveryDriverID", sql.Char(10), " ")
      .input("DeleveryCusID", sql.Char(10), " ")
      .input("DeleveryAreaChg", sql.Float, 0)
      .input("DeleveredTime", sql.DateTime, new Date("1900-01-01T00:00:00.000Z"))
      .input("TableGroupID", sql.Char(10), " ")
      .input("TabGrpChgPrecentage", sql.Float, 0)
      .input("SerChgOffDes", sql.VarChar(400), " ")
      .input("LocalPax", sql.Float, localPax)
      .input("ForiegnPax", sql.Float, foreignPax)
      .input("BillDuration", sql.Float, 0)
      .input("SalesWOTAX", sql.Float, money(gross - discount))
      .input("PromoDisScheCode", sql.Char(10), " ")
      .input("DiscountValidatedCode", sql.VarChar(50), " ")
      .input("DoNotShowInSales", sql.Bit, 0)
      .input("Upload", sql.Bit, 0)
      .input("PassengerOrStaff", sql.Char(1), " ")
      .input("DisCusID", sql.Char(10), " ")
      .input("BIRTHNO", sql.Float, nextTxnNo)
      .input("Uploaded", sql.Bit, 0);
    await header.query(`
      DECLARE @now datetime = GETDATE();
      INSERT INTO dbo.Tbl_BillHeader (
        LocCode, BillNo, DeptID, Txndate, Gross, DisPre, DisVal, GrossAfterDis,
        SerChg, OtherSerChg, VAT, TDL, PackChg, DelChg, NetTotal, CasherID,
        StewID, NOPax, TableNo${headerRefNoColumn}, BillType, OrderMode, CusID, DeliveryId,
        Rmks, TxnTime, OtherVAT, TRACENO, SysSerialNo, MemberID, VatCusID,
        VatCusName, DeleveryAreaID, DeleveryDriverID, DeleveryCusID,
        DeleveryAreaChg, DeleveredTime, TableGroupID, TabGrpChgPrecentage,
        SerChgOffDes, LocalPax, ForiegnPax, BillDuration, SalesWOTAX,
        PromoDisScheCode, DiscountValidatedCode, DoNotShowInSales, Upload,
        PassengerOrStaff, DisCusID, BIRTHNO, Uploaded
      ) VALUES (
        @LocCode, @BillNo, @DeptID, @now, @Gross, @DisPre, @DisVal, @GrossAfterDis,
        @SerChg, @OtherSerChg, @VAT, @TDL, @PackChg, @DelChg, @NetTotal, @CasherID,
        @StewID, @NOPax, @TableNo${headerRefNoValue}, @BillType, @OrderMode, @CusID, @DeliveryId,
        @Rmks, @now, @OtherVAT, @TRACENO, @SysSerialNo, @MemberID, @VatCusID,
        @VatCusName, @DeleveryAreaID, @DeleveryDriverID, @DeleveryCusID,
        @DeleveryAreaChg, @DeleveredTime, @TableGroupID, @TabGrpChgPrecentage,
        @SerChgOffDes, @LocalPax, @ForiegnPax, @BillDuration, @SalesWOTAX,
        @PromoDisScheCode, @DiscountValidatedCode, @DoNotShowInSales, @Upload,
        @PassengerOrStaff, @DisCusID, @BIRTHNO, @Uploaded
      );
    `);

    for (const [index, line] of lines.entries()) {
      const taxAmount = taxAmountForLine(index);
      const taxableBase = money(Math.max(0, line.gross - line.discount));
      const taxRate = taxableBase > 0 ? money(taxAmount / taxableBase * 100) : 0;
      await tx.request()
        .input("LocCode", sql.Char(10), locCode)
        .input("BillNo", sql.Char(15), billNo)
        .input("RefNo", sql.Float, slipRefNo)
        .input("SubItmId", sql.Char(10), line.itemCode)
        .input("Qty", sql.Float, line.qty)
        .input("SalesPrice", sql.Float, line.unitPrice)
        .input("TotalItmPrice", sql.Float, line.gross)
        .input("CostPrice", sql.Float, line.costPrice)
        .input("KOTBOTNO", sql.VarChar(50), " ")
        .input("Taxrate", sql.Float, taxRate)
        .input("TaxAmt", sql.Float, taxAmount)
        .input("LineItemDisPer", sql.Float, line.lineItemDiscountPercentage)
        .input("LineItemDisAmt", sql.Float, line.lineItemDiscountAmount)
        .input("DiscountRmk", sql.VarChar(50), line.discountRemarks)
        .input("DAYENDUSED", sql.Bit, 0)
        .input("ComboProNo", sql.Char(10), line.setMenu ? line.itemCode : " ")
        .input("PROMOCODE", sql.Char(10), " ")
        .input("SalesDept", sql.Char(10), line.salesDept || " ")
        .input("Uploaded", sql.Bit, 0)
        .input("OpenItemName", sql.VarChar(300), line.openItemName || " ")
        .query(`INSERT INTO dbo.Tbl_BillDetails (
          LocCode, BillNo${detailsRefNoColumn}, SubItmId, Qty, SalesPrice, TotalItmPrice, CostPrice,
          KOTBOTNO, Taxrate, TaxAmt, LineItemDisPer, LineItemDisAmt, DiscountRmk,
          DAYENDUSED, ComboProNo, PROMOCODE, SalesDept, Uploaded, OpenItemName
        ) VALUES (
          @LocCode, @BillNo${detailsRefNoValue}, @SubItmId, @Qty, @SalesPrice, @TotalItmPrice, @CostPrice,
          @KOTBOTNO, @Taxrate, @TaxAmt, @LineItemDisPer, @LineItemDisAmt, @DiscountRmk,
          @DAYENDUSED, @ComboProNo, @PROMOCODE, @SalesDept, @Uploaded, @OpenItemName
        );`);
    }

    for (let index = 0; index < payments.length; index += 1) {
      const payment = payments[index];
      await tx.request()
        .input("LocCode", sql.Char(10), locCode)
        .input("BillNo", sql.Char(15), billNo)
        .input("PayCode", sql.Char(10), payment.payCode)
        .input("TenderedAmt", sql.Float, payment.tendered)
        .input("ActAmt", sql.Float, actualAmounts[index])
        .input("Rmks", sql.VarChar(200), payment.remarks)
        .input("PromoCCID", sql.Char(10), " ")
        .input("Uploaded", sql.Bit, 0)
        .query(`INSERT INTO dbo.Tbl_BillPayTxn (LocCode, BillNo, PayCode, TenderedAmt, ActAmt, Rmks, PromoCCID, Uploaded)
          VALUES (@LocCode, @BillNo, @PayCode, @TenderedAmt, @ActAmt, @Rmks, @PromoCCID, @Uploaded);`);
    }

    for (const rule of billTaxVatRules) {
      const ruleAmount = money(calculation.dynamicBreakdown?.find((entry) => entry.code.trim().toUpperCase() === rule.code.trim().toUpperCase())?.amount ?? 0);
      if (ruleAmount <= 0) continue;
      const insertedTaxVat = await tx.request()
        .input("LocCode", sql.Char(10), locCode)
        .input("BillNo", sql.Char(15), billNo)
        .input("TaxVatCode", sql.Char(10), rule.code.trim())
        .input("TaxVatRate", sql.Float, rule.amount)
        .input("TaxVatAmount", sql.Float, ruleAmount)
        .query(`INSERT INTO dbo.Tbl_BillPayTaxVat (LocCode, BillNo, TaxVatCode, TaxVatRate, TaxVatAmount, TxnDate)
          SELECT @LocCode, @BillNo, @TaxVatCode, @TaxVatRate, @TaxVatAmount, h.Txndate
          FROM dbo.Tbl_BillHeader h
          WHERE LTRIM(RTRIM(h.LocCode))=LTRIM(RTRIM(@LocCode))
            AND LTRIM(RTRIM(h.BillNo))=LTRIM(RTRIM(@BillNo));`);
      if (insertedTaxVat.rowsAffected[0] !== 1) throw new Error("TAXVAT_INSERT");
    }

    for (const source of sourceGroups) {
      const removed = await tx.request()
        .input("loc", sql.Char(10), locCode)
        .input("tableNo", sql.VarChar(10), source.tableNo)
        .input("orderDay", sql.VarChar(10), source.orderDay)
        .input("cutoff", sql.VarChar(23), source.cutoff)
        .query(`DELETE FROM dbo.Tbl_HoldUps WITH (UPDLOCK, ROWLOCK)
          WHERE LTRIM(RTRIM(LocCode))=LTRIM(RTRIM(@loc))
            AND ISNULL(LTRIM(RTRIM(TableNo)), '')=@tableNo
            AND ISNULL(CANCEL, 0)=0
            AND TxnDate>=CONVERT(datetime, @orderDay, 120)
            AND TxnDate<DATEADD(day, 1, CONVERT(datetime, @orderDay, 120))
            AND TxnDate<=CONVERT(datetime, @cutoff, 121);`);
      if (!removed.rowsAffected[0]) throw new Error("HOLDUPS_CHANGED");
    }

    if (serviceType === "Dining") {
      const diningTableNos = [...new Set([tableNo, ...sourceGroups.map((source) => source.tableNo)].filter(Boolean))];
      for (const diningTableNo of diningTableNos) {
        await tx.request()
          .input("loc", sql.Char(10), locCode)
          .input("tableNo", sql.VarChar(10), diningTableNo)
          .input("settledAt", sql.DateTime, new Date())
          .query(`UPDATE dbo.Tbl_Tables
            SET Vaccant='Y'
            WHERE LTRIM(RTRIM(TableNo))=LTRIM(RTRIM(@tableNo))
              AND Enable=1
              AND NOT EXISTS (
                SELECT 1 FROM dbo.Tbl_HoldUps h WITH (UPDLOCK, HOLDLOCK)
                WHERE LTRIM(RTRIM(h.LocCode))=LTRIM(RTRIM(@loc))
                  AND LTRIM(RTRIM(h.TableNo))=LTRIM(RTRIM(@tableNo))
                  AND ISNULL(h.CANCEL,0)=0
                  AND h.TxnDate>=CONVERT(date,@settledAt)
                  AND h.TxnDate<DATEADD(day,1,CONVERT(date,@settledAt))
              );`);
      }
    }

    const counterUpdate = await tx.request()
      .input("loc", sql.Char(10), locCode)
      .input("type", sql.VarChar(10), "INV")
      .input("nextNo", sql.Float, nextTxnNo)
      .query(`UPDATE dbo.Tbl_TxnNumbers SET TxnNo=@nextNo
        WHERE LTRIM(RTRIM(LocCode)) = LTRIM(RTRIM(@loc))
          AND LTRIM(RTRIM(TxnType)) = @type AND Enable=1;`);
    if (counterUpdate.rowsAffected[0] !== 1) throw new Error("COUNTER");
    await tx.commit();
    tx = undefined;
    return NextResponse.json({ ok: true, billNo, locCode, locationName, cashierName, netTotal, billType, orderMode: mode }, { status: 201 });
  } catch (error) {
    if (tx) await tx.rollback().catch(() => undefined);
    if (error instanceof Error && error.message === "TAX_SETTINGS") return NextResponse.json({ ok: false, error: "Tax definitions or the Net Total formula are missing for this location." }, { status: 503 });
    if (error instanceof Error && error.message === "TAXVAT_CODE") return NextResponse.json({ ok: false, error: "A configured tax/charge code exceeds the 10-character Tbl_BillPayTaxVat limit." }, { status: 409 });
    if (error instanceof Error && error.message === "TAXVAT_BILLNO") return NextResponse.json({ ok: false, error: "This BillNo exceeds the 10-character Tbl_BillPayTaxVat limit. Increase that table column length before settling." }, { status: 409 });
    if (error instanceof Error && error.message === "COUNTER") return NextResponse.json({ ok: false, error: "The INV number setup is missing, disabled or invalid for this location." }, { status: 409 });
    if (error instanceof Error && error.message === "DUPLICATE_BILL") return NextResponse.json({ ok: false, error: "The next BillNo already exists. Nothing was saved; check the INV counter." }, { status: 409 });
    if (error instanceof Error && error.message === "HOLDUPS_CHANGED") return NextResponse.json({ ok: false, error: "The HoldUps order changed or was already settled. Refresh Orders; no bill was saved." }, { status: 409 });
    console.error("POS settlement persistence failed:", error);
    return NextResponse.json({ ok: false, error: "Settlement failed. No bill data was committed." }, { status: 500 });
  }
}
