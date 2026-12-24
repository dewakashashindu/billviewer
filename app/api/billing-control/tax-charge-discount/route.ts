import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import {
  expressionToFormulaTokens,
  formulaTokensToExpression,
  validateBillFormula,
  type BillRuleGroup,
  type BillRuleType,
} from "@/lib/billCalculationRules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MODE_CODES = ["DI", "TA", "DL", "PU"] as const;
type UiMode = typeof MODE_CODES[number];
type RuleInput = { id?: unknown; name?: unknown; code?: unknown; kind?: unknown; rateType?: unknown; rate?: unknown; enabled?: unknown; modes?: unknown; formula?: unknown[]; order?: unknown; itemFlag?: unknown; calculateFlaggedItems?: unknown };
type PartInput = { id?: unknown; label?: unknown; detail?: unknown; enabled?: unknown; sign?: unknown; ruleId?: unknown };

type DbRuleRow = {
  RuleCode: string;
  DisplayName: string;
  GroupCode: string;
  RuleType: string;
  RateType: string;
  Amount: number;
  Formula: string;
  CalculationScope: string;
  ApplyDI: unknown;
  ApplyTA: unknown;
  ApplyDL: unknown;
  ApplyPU: unknown;
  ItemFlag: unknown;
  CalculateFlaggedItems: unknown;
  CalcOrder: number;
  DisplayOrder: number;
  IsEnabled: unknown;
};

type SaveRow = {
  ruleCode: string;
  displayName: string;
  groupCode: BillRuleGroup;
  ruleType: BillRuleType;
  rateType: string;
  amount: number;
  formula: string;
  calculationScope: "LINE" | "BILL";
  applyDI: boolean;
  applyTA: boolean;
  applyDL: boolean;
  applyPU: boolean;
  itemFlag: boolean;
  calculateFlaggedItems: boolean;
  calcOrder: number;
  displayOrder: number;
  isEnabled: boolean;
};

const str = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const flag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());
const num = (value: unknown, fallback = 0) => {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error("A rate or calculation order is not a valid number.");
  return parsed;
};
const safeCode = (value: unknown) => {
  const code = str(value, 30).toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(code)) throw new Error("Rule codes must start with a letter and contain only A–Z, 0–9 or underscores.");
  return code;
};
const uiIdForCode = (code: string) => ({ SC: "service-charge", TDL: "tdl", OVAT: "other-vat", VAT: "vat", DELIVERY: "delivery-charge", PACK: "packing-charge" } as Record<string, string>)[code] ?? code;
async function authorize(req: NextRequest, permission: string) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionValue(token) : null;
  if (!session) return { session: null, error: NextResponse.json({ error: "Please log in to manage billing calculation settings." }, { status: 401 }) };
  try {
    await requireWebPermission(session, permission);
    return { session, error: null };
  } catch (error) {
    if (error instanceof AccessDeniedError) return { session: null, error: NextResponse.json({ error: "You do not have permission to manage billing calculation settings." }, { status: 403 }) };
    throw error;
  }
}

async function authorizeAny(req: NextRequest, permissions: string[]) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionValue(token) : null;
  if (!session) return { session: null, error: NextResponse.json({ error: "Please log in to manage billing calculation settings." }, { status: 401 }) };
  for (const permission of permissions) {
    try {
      await requireWebPermission(session, permission);
      return { session, error: null };
    } catch (error) {
      if (!(error instanceof AccessDeniedError)) {
        console.error("Billing calculation authorization failed:", error);
        return { session: null, error: NextResponse.json({ error: "Billing settings are temporarily unavailable." }, { status: 503 }) };
      }
    }
  }
  return { session: null, error: NextResponse.json({ error: "You do not have permission to save billing calculation settings." }, { status: 403 }) };
}

async function ensureTable(pool: sql.ConnectionPool) {
  const result = await pool.request().query("SELECT OBJECT_ID(N'dbo.Tbl_BillCalcRule', N'U') AS TableId");
  if (!result.recordset[0]?.TableId) throw new Error("Run sql/Tbl_BillCalcRule.sql before using this screen.");
}

function mapRows(rows: DbRuleRow[]) {
  const byCode = new Map(rows.map((row) => [String(row.RuleCode).toUpperCase(), row]));
  const gross = byCode.get("GROSS");
  const grossParts = gross ? [{ id: "lines", label: gross.DisplayName, detail: "Sales price × quantity", enabled: flag(gross.IsEnabled), sign: "+" as const }] : [];
  const discountParts: PartInput[] = [];
  const discountUi: Record<string, { id: string; detail: string }> = {
    LINE_ITEM_DISCOUNT: { id: "item-discount", detail: "Discounted order lines" },
    BILL_DISCOUNT: { id: "order-discount", detail: "Bill-level discount entered for this order" },
    CUSTOMER_DISCOUNT: { id: "customer-discount", detail: "Customer discount rate from the customer record" },
  };
  for (const row of rows.filter((item) => item.GroupCode === "DISCOUNT")) {
    const ui = discountUi[String(row.RuleCode).toUpperCase()];
    if (ui) discountParts.push({ id: ui.id, label: row.DisplayName, detail: ui.detail, enabled: flag(row.IsEnabled), sign: "−" });
  }
  const rules = rows.filter((row) => row.GroupCode === "RULE").map((row, index) => ({
    id: uiIdForCode(row.RuleCode),
    name: row.DisplayName,
    code: row.RuleCode,
    kind: row.RuleType === "TAX" ? "Tax" : "Charge",
    rateType: row.RateType === "PERCENT" ? "Percentage" : row.RateType === "INPUT" ? "Input" : "Fixed amount",
    rate: String(row.Amount),
    itemFlag: flag(row.ItemFlag),
    calculateFlaggedItems: flag(row.CalculateFlaggedItems),
    enabled: flag(row.IsEnabled),
    modes: MODE_CODES.filter((mode) => flag(row[({ DI: "ApplyDI", TA: "ApplyTA", DL: "ApplyDL", PU: "ApplyPU" } as const)[mode]])) as UiMode[],
    formula: expressionToFormulaTokens(row.Formula),
    order: index + 1,
  }));
  const netRows = rows.filter((row) => row.GroupCode === "TOTAL" && row.RuleCode !== "NET_TOTAL").sort((a, b) => Number(a.DisplayOrder) - Number(b.DisplayOrder));
  const netParts = netRows.map((row) => {
    const match = /^\s*([+-]?)\s*\[([A-Z][A-Z0-9_]*)\]\s*$/.exec(row.Formula);
    const code = match?.[2]?.toUpperCase() ?? "";
    return { id: row.RuleCode, sign: match?.[1] === "-" ? "−" : "+", ruleId: code === "AFTER_DISCOUNT" ? "gross-after-discount" : uiIdForCode(code) };
  });
  return { grossParts, discountParts, rules, netParts };
}

async function readAll(pool: sql.ConnectionPool): Promise<DbRuleRow[]> {
  await ensureTable(pool);
  const result = await pool.request().query(`
    SELECT RuleCode, DisplayName, GroupCode, RuleType, RateType, Amount, Formula,
           CalculationScope, ApplyDI, ApplyTA, ApplyDL, ApplyPU, ItemFlag, CalculateFlaggedItems,
           CalcOrder, DisplayOrder, IsEnabled
    FROM dbo.Tbl_BillCalcRule
    ORDER BY DisplayOrder, CalcOrder, RuleID;
  `);
  return result.recordset as DbRuleRow[];
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req, "void-approval:VIEW");
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    const pool = await getPool();
    const rows = await readAll(pool);
    return NextResponse.json({ settings: mapRows(rows) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load billing calculation settings.";
    console.error("Billing calculation settings GET failed:", error);
    return NextResponse.json({ error: message }, { status: message.startsWith("Run sql/") ? 503 : 500 });
  }
}

function buildSaveRows(body: Record<string, unknown>): SaveRow[] {
  const grossParts = Array.isArray(body.grossParts) ? body.grossParts as PartInput[] : [];
  const discountParts = Array.isArray(body.discountParts) ? body.discountParts as PartInput[] : [];
  const rules = Array.isArray(body.rules) ? body.rules as RuleInput[] : [];
  const netParts = Array.isArray(body.netParts) ? body.netParts as PartInput[] : [];
  if (!grossParts.length || rules.length > 100 || netParts.length < 1 || netParts.length > 30) throw new Error("The calculation setup is incomplete or contains too many rules.");
  const output: SaveRow[] = [];
  const add = (row: SaveRow) => {
    if (output.some((item) => item.ruleCode === row.ruleCode)) throw new Error(`Duplicate rule code: ${row.ruleCode}.`);
    if (row.formula.length > 1000) throw new Error(`Formula for ${row.ruleCode} is too long.`);
    validateBillFormula(row.formula);
    output.push(row);
  };
  const modeFlags = (modes: unknown) => {
    const selected = Array.isArray(modes) ? modes.map((item) => String(item).toUpperCase()) : [];
    return { applyDI: selected.includes("DI"), applyTA: selected.includes("TA"), applyDL: selected.includes("DL"), applyPU: selected.includes("PU") };
  };
  const orderNum = (value: unknown, fallback: number) => {
    const n = Math.floor(num(value, fallback));
    if (n < 0 || n > 10000) throw new Error("Calculation/display order is outside the allowed range.");
    return n;
  };
  const gross = grossParts[0];
  add({ ruleCode: "GROSS", displayName: str(gross.label, 100) || "Sum of sales value", groupCode: "BASE", ruleType: "BASE", rateType: "SOURCE", amount: 0, formula: "[SUM_LINE_SALES_VALUE]", calculationScope: "BILL", ...modeFlags(MODE_CODES), itemFlag: false, calculateFlaggedItems: true, calcOrder: 10, displayOrder: 10, isEnabled: flag(gross.enabled) });
  const discountDefaults: Record<string, { code: string; name: string; type: string; formula: string }> = {
    "item-discount": { code: "LINE_ITEM_DISCOUNT", name: "Line item discount", type: "SOURCE", formula: "[SUM_ITEM_DISCOUNT]" },
    "order-discount": { code: "BILL_DISCOUNT", name: "Bill-wise discount", type: "INPUT", formula: "[BILL_DISCOUNT_INPUT]" },
    "customer-discount": { code: "CUSTOMER_DISCOUNT", name: "Customer discount", type: "SOURCE", formula: "[CUSTOMER_DISCOUNT_FROM_MASTER]" },
  };
  for (let i = 0; i < discountParts.length; i += 1) {
    const part = discountParts[i];
    const def = discountDefaults[String(part.id ?? "")];
    if (!def) continue;
    add({ ruleCode: def.code, displayName: str(part.label, 100) || def.name, groupCode: "DISCOUNT", ruleType: "DISCOUNT", rateType: def.type, amount: 0, formula: def.formula, calculationScope: "LINE", ...modeFlags(MODE_CODES), itemFlag: false, calculateFlaggedItems: true, calcOrder: 20 + i, displayOrder: 20 + i, isEnabled: flag(part.enabled) });
  }
  add({ ruleCode: "AFTER_DISCOUNT", displayName: "Gross after discount", groupCode: "BASE", ruleType: "BASE", rateType: "SOURCE", amount: 0, formula: "[GROSS]-[LINE_ITEM_DISCOUNT]-[BILL_DISCOUNT]-[CUSTOMER_DISCOUNT]", calculationScope: "BILL", ...modeFlags(MODE_CODES), itemFlag: false, calculateFlaggedItems: true, calcOrder: 50, displayOrder: 50, isEnabled: true });

  const codeMap = new Map<string, string>();
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const code = safeCode(rule.code);
    codeMap.set(String(rule.id ?? ""), code);
    const kind = String(rule.kind ?? "").toUpperCase();
    if (kind !== "TAX" && kind !== "CHARGE") throw new Error(`Unsupported rule type for ${code}.`);
    const uiRateType = String(rule.rateType ?? "").toLowerCase();
    const rateType = uiRateType === "percentage" ? "PERCENT" : uiRateType === "input" ? "INPUT" : "FIXED";
    const amount = rule.rate == null || rule.rate === "" ? 0 : num(rule.rate);
    if (amount < 0 || amount > 1000000000) throw new Error(`Invalid amount for ${code}.`);
    const formula = formulaTokensToExpression(Array.isArray(rule.formula) ? rule.formula.map(String) : []);
    const scope = code === "VAT" ? "BILL" : code === "DELIVERY" || rateType === "INPUT" ? "BILL" : "LINE";
    const itemFlag = flag(rule.itemFlag);
    const calculateFlaggedItems = flag(rule.calculateFlaggedItems);
    add({ ruleCode: code, displayName: str(rule.name, 100) || code, groupCode: "RULE", ruleType: kind as "TAX" | "CHARGE", rateType, amount, formula, calculationScope: scope, ...modeFlags(rule.modes), itemFlag, calculateFlaggedItems, calcOrder: orderNum(rule.order, i + 1), displayOrder: i + 1, isEnabled: flag(rule.enabled) });
  }

  const afterCode = "AFTER_DISCOUNT";
  const netFormulaParts: string[] = [];
  for (let i = 0; i < netParts.length; i += 1) {
    const part = netParts[i];
    const ruleId = String(part.ruleId ?? "");
    const code = ruleId === "gross-after-discount" ? afterCode : codeMap.get(ruleId) ?? safeCode(ruleId);
    const sign = String(part.sign ?? "+") === "−" || String(part.sign ?? "+") === "-" ? "-" : "+";
    const expression = `${sign}[${code}]`;
    netFormulaParts.push(expression);
    add({ ruleCode: `NET_COMPONENT_${String(i + 1).padStart(2, "0")}`, displayName: code === afterCode ? "Gross After Discount" : rules.find((rule) => String(rule.id) === ruleId)?.name ? str(rules.find((rule) => String(rule.id) === ruleId)?.name, 100) : code, groupCode: "TOTAL", ruleType: "TOTAL", rateType: "NONE", amount: 0, formula: expression, calculationScope: "BILL", ...modeFlags(MODE_CODES), itemFlag: false, calculateFlaggedItems: true, calcOrder: i + 1, displayOrder: i + 1, isEnabled: true });
  }
  add({ ruleCode: "NET_TOTAL", displayName: "Net Total", groupCode: "TOTAL", ruleType: "TOTAL", rateType: "NONE", amount: 0, formula: netFormulaParts.join(" "), calculationScope: "BILL", ...modeFlags(MODE_CODES), itemFlag: false, calculateFlaggedItems: true, calcOrder: 0, displayOrder: 0, isEnabled: true });

  const required = ["GROSS", "LINE_ITEM_DISCOUNT", "BILL_DISCOUNT", "CUSTOMER_DISCOUNT", "AFTER_DISCOUNT", "NET_TOTAL"];
  for (const code of required) if (!output.some((row) => row.ruleCode === code)) throw new Error(`Required setup row ${code} is missing.`);
  const section = (row: SaveRow) => {
    if (row.ruleCode === "GROSS") return 0;
    if (row.groupCode === "DISCOUNT") return 1;
    if (row.ruleCode === "AFTER_DISCOUNT") return 2;
    if (row.groupCode === "RULE") return 3;
    if (row.groupCode === "TOTAL" && row.ruleCode !== "NET_TOTAL") return 4;
    return 5;
  };
  return output
    .slice()
    .sort((a, b) => section(a) - section(b) || a.calcOrder - b.calcOrder || a.displayOrder - b.displayOrder || a.ruleCode.localeCompare(b.ruleCode))
    .map((row, index) => ({ ...row, calcOrder: index + 1, displayOrder: index + 1 }));
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeAny(req, ["tax-charge-discount:SAVE", "void-approval:APPROVE"]);
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
    const rows = buildSaveRows(body);
    const pool = await getPool();
    await ensureTable(pool);
    const tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      await new sql.Request(tx).query("DELETE FROM dbo.Tbl_BillCalcRule;");
      for (const row of rows) {
        const request = new sql.Request(tx)
          .input("RuleCode", sql.VarChar(30), row.ruleCode)
          .input("DisplayName", sql.NVarChar(100), row.displayName)
          .input("GroupCode", sql.VarChar(12), row.groupCode)
          .input("RuleType", sql.VarChar(12), row.ruleType)
          .input("RateType", sql.VarChar(10), row.rateType)
          .input("Amount", sql.Decimal(18, 4), row.amount)
          .input("Formula", sql.NVarChar(1000), row.formula)
          .input("CalculationScope", sql.VarChar(8), row.calculationScope)
          .input("ApplyDI", sql.Bit, row.applyDI)
          .input("ApplyTA", sql.Bit, row.applyTA)
          .input("ApplyDL", sql.Bit, row.applyDL)
          .input("ApplyPU", sql.Bit, row.applyPU)
          .input("ItemFlag", sql.Bit, row.itemFlag)
          .input("CalculateFlaggedItems", sql.Bit, row.calculateFlaggedItems)
          .input("CalcOrder", sql.Int, row.calcOrder)
          .input("DisplayOrder", sql.Int, row.displayOrder)
          .input("IsEnabled", sql.Bit, row.isEnabled)
          .input("UpdatedBy", sql.VarChar(20), String(auth.session?.userId ?? "").slice(0, 20));
        await request.query(`
          INSERT INTO dbo.Tbl_BillCalcRule
            (RuleCode,DisplayName,GroupCode,RuleType,RateType,Amount,Formula,CalculationScope,
             ApplyDI,ApplyTA,ApplyDL,ApplyPU,ItemFlag,CalculateFlaggedItems,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
          VALUES
            (@RuleCode,@DisplayName,@GroupCode,@RuleType,@RateType,@Amount,@Formula,@CalculationScope,
             @ApplyDI,@ApplyTA,@ApplyDL,@ApplyPU,@ItemFlag,@CalculateFlaggedItems,@CalcOrder,@DisplayOrder,@IsEnabled,@UpdatedBy,GETDATE());
        `);
      }
      await tx.commit();
    } catch (error) {
      await tx.rollback();
      throw error;
    }
    return NextResponse.json({ ok: true, savedCount: rows.length }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save billing calculation settings.";
    console.error("Billing calculation settings POST failed:", error);
    const status = message.startsWith("Run sql/") ? 503 : /Formula|rule code|Duplicate|Required setup|amount|order|too many|incomplete|Unsupported/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
