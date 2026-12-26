import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import {
  expressionToFormulaTokens,
  formulaTokensToExpression,
  validateBillFormula,
} from "@/lib/billCalculationRules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MODE_CODES = ["DI", "TA", "DL", "PU"] as const;
type UiMode = typeof MODE_CODES[number];
const MODE_COLUMN: Record<UiMode, "ApplyDI" | "ApplyTA" | "ApplyDL" | "ApplyPU"> = { DI: "ApplyDI", TA: "ApplyTA", DL: "ApplyDL", PU: "ApplyPU" };
type RuleInput = { id?: unknown; name?: unknown; code?: unknown; kind?: unknown; rateType?: unknown; rate?: unknown; enabled?: unknown; modes?: unknown; formula?: unknown[]; order?: unknown; itemWiseCalculation?: unknown };
type PartInput = { id?: unknown; label?: unknown; detail?: unknown; enabled?: unknown; sign?: string };
type DbDefinitionRow = {
  TaxVatCode: string;
  TaxVatName: string;
  RuleType: string;
  RateType: string;
  Amount: number;
  Formula: string;
  IsItemWise: unknown;
  ApplyDI: unknown;
  ApplyTA: unknown;
  ApplyDL: unknown;
  ApplyPU: unknown;
  CalcOrder: number;
  DisplayOrder: number;
  IsEnabled: unknown;
};
type SaveRule = {
  sourceCode: string | null;
  code: string;
  name: string;
  ruleType: "TAX" | "CHARGE";
  rateType: "PERCENT" | "FIXED" | "INPUT";
  amount: number;
  formula: string;
  isItemWise: boolean;
  applyDI: boolean;
  applyTA: boolean;
  applyDL: boolean;
  applyPU: boolean;
  order: number;
  enabled: boolean;
};

const SYSTEM_CODES = new Set(["SV", "LID", "BWD", "CUD", "NT"]);
const DISCOUNTS = [
  { code: "LID", id: "LID", fallbackName: "Line item discount", detail: "Discounted order lines" },
  { code: "BWD", id: "BWD", fallbackName: "Bill-wise discount", detail: "Bill-level discount entered for this order" },
  { code: "CUD", id: "CUD", fallbackName: "Customer discount", detail: "Customer discount rate from the customer record" },
] as const;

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
  if (!/^[A-Z][A-Z0-9_]*$/.test(code)) throw new Error("Tax/VAT codes must start with a letter and contain only A–Z, 0–9 or underscores.");
  return code;
};
const normalizeLabel = (value: string) => value.trim().toLocaleLowerCase();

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
  const result = await pool.request().query("SELECT OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions', N'U') AS TableId");
  if (!result.recordset[0]?.TableId) throw new Error("Run sql/Tbl_TaxVatDefinitions.sql before using this screen.");
}

function assertSystemRows(rows: DbDefinitionRow[]) {
  const codes = new Set(rows.map((row) => String(row.TaxVatCode).toUpperCase()));
  for (const code of SYSTEM_CODES) {
    if (!codes.has(code)) throw new Error("Run sql/Tbl_TaxVatDefinitions.sql to seed the required system rows.");
  }
}

function formulaTokensForDisplay(formula: string, rows: DbDefinitionRow[]) {
  const labels = Object.fromEntries(rows.map((row) => [String(row.TaxVatCode).toUpperCase(), row.TaxVatName]));
  return expressionToFormulaTokens(formula || "", labels);
}

function mapRows(rows: DbDefinitionRow[]) {
  assertSystemRows(rows);
  const byCode = new Map(rows.map((row) => [String(row.TaxVatCode).toUpperCase(), row]));
  const gross = byCode.get("SV")!;
  const grossParts = [{ id: "SV", label: gross.TaxVatName, detail: "Sales price × quantity", enabled: flag(gross.IsEnabled), sign: "+" as const }];
  const discountParts: PartInput[] = DISCOUNTS.map((definition) => {
    const row = byCode.get(definition.code)!;
    return { id: definition.id, label: row.TaxVatName || definition.fallbackName, detail: definition.detail, enabled: flag(row.IsEnabled), sign: "−" };
  });
  const rules = rows
    .filter((row) => row.RuleType === "TAX" || row.RuleType === "CHARGE")
    .sort((a, b) => Number(a.CalcOrder) - Number(b.CalcOrder) || Number(a.DisplayOrder) - Number(b.DisplayOrder) || a.TaxVatCode.localeCompare(b.TaxVatCode))
    .map((row) => ({
      id: row.TaxVatCode,
      name: row.TaxVatName,
      code: row.TaxVatCode,
      kind: row.RuleType === "TAX" ? "Tax" : "Charge",
      rateType: row.RateType === "PERCENT" ? "Percentage" : row.RateType === "INPUT" ? "Input" : "Fixed amount",
      rate: String(row.Amount),
      itemWiseCalculation: flag(row.IsItemWise),
      enabled: flag(row.IsEnabled),
      modes: MODE_CODES.filter((mode) => flag(row[MODE_COLUMN[mode]])) as UiMode[],
      formula: formulaTokensForDisplay(row.Formula, rows),
      order: Number(row.CalcOrder),
    }));
  const netTotal = byCode.get("NT")!;
  const netFormula = formulaTokensForDisplay(netTotal.Formula, rows);
  return { grossParts, discountParts, rules, netFormula };
}

async function readAll(pool: sql.ConnectionPool): Promise<DbDefinitionRow[]> {
  await ensureTable(pool);
  const result = await pool.request().query(`
    SELECT TaxVatCode, TaxVatName, RuleType, RateType, Amount, Formula, IsItemWise,
           ApplyDI, ApplyTA, ApplyDL, ApplyPU, CalcOrder, DisplayOrder, IsEnabled
    FROM dbo.Tbl_TaxVatDefinitions
    ORDER BY CASE RuleType WHEN 'BASE' THEN 0 WHEN 'DISCOUNT' THEN 1 WHEN 'TAX' THEN 2 WHEN 'CHARGE' THEN 2 ELSE 3 END,
             CalcOrder, DisplayOrder, TaxVatCode;
  `);
  return result.recordset as DbDefinitionRow[];
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req, "void-approval:VIEW");
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    const rows = await readAll(await getPool());
    return NextResponse.json({ settings: mapRows(rows) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load billing calculation settings.";
    console.error("Tax/VAT definition GET failed:", error);
    return NextResponse.json({ error: message, targetTable: "dbo.Tbl_TaxVatDefinitions" }, { status: message.startsWith("Run sql/") ? 503 : 500 });
  }
}

function formulaToDatabase(tokens: string[], rules: SaveRule[], systemNames: Array<{ name: string; code: string }> = []) {
  const codeByName = new Map(systemNames.map((item) => [normalizeLabel(item.name), item.code]));
  for (const rule of rules) codeByName.set(normalizeLabel(rule.name), rule.code);
  const normalizedTokens = tokens.map((token) => codeByName.get(normalizeLabel(token)) ?? token);
  const expression = formulaTokensToExpression(normalizedTokens);
  if (expression.length > 1000) throw new Error("A formula is too long (maximum 1,000 characters).");
  validateBillFormula(expression);
  return expression;
}

function buildSaveData(body: Record<string, unknown>) {
  const grossParts = Array.isArray(body.grossParts) ? body.grossParts as PartInput[] : [];
  const discountParts = Array.isArray(body.discountParts) ? body.discountParts as PartInput[] : [];
  const ruleInputs = Array.isArray(body.rules) ? body.rules as RuleInput[] : [];
  const netFormulaTokens = Array.isArray(body.netFormula) ? body.netFormula.map(String) : [];
  if (grossParts.length !== 1 || discountParts.length !== 3 || ruleInputs.length > 100 || !netFormulaTokens.length) {
    throw new Error("The Tax/VAT setup is incomplete or contains too many definitions.");
  }
  const gross = grossParts[0];
  if (String(gross.id).toUpperCase() !== "SV" || typeof gross.enabled !== "boolean") throw new Error("The Sum of sales value enable setting is missing.");
  const discountEnabled = new Map<string, boolean>();
  for (const definition of DISCOUNTS) {
    const part = discountParts.find((item) => String(item.id).toUpperCase() === definition.id);
    if (!part || typeof part.enabled !== "boolean") throw new Error(`The ${definition.fallbackName} enable setting is missing.`);
    discountEnabled.set(definition.code, part.enabled);
  }
  const systemNames = [
    { name: str(gross.label, 100) || "Sum of sales value", code: "SV" },
    ...DISCOUNTS.map((definition) => ({
      name: str(discountParts.find((part) => String(part.id).toUpperCase() === definition.id)?.label, 100) || definition.fallbackName,
      code: definition.code,
    })),
  ];

  const rules: SaveRule[] = [];
  const codeSet = new Set<string>(SYSTEM_CODES);
  for (let index = 0; index < ruleInputs.length; index += 1) {
    const input = ruleInputs[index];
    const code = safeCode(input.code);
    if (codeSet.has(code)) throw new Error(`Tax/VAT code ${code} is reserved or duplicated.`);
    codeSet.add(code);
    const name = str(input.name, 100);
    if (!name) throw new Error(`Enter a name for ${code}.`);
    const kind = String(input.kind ?? "").toUpperCase();
    if (kind !== "TAX" && kind !== "CHARGE") throw new Error(`Select Tax or Charge for ${code}.`);
    const uiRateType = String(input.rateType ?? "").toLowerCase();
    const rateType = uiRateType === "percentage" ? "PERCENT" : uiRateType === "input" ? "INPUT" : uiRateType === "fixed amount" ? "FIXED" : null;
    if (!rateType) throw new Error(`Select a valid rate type for ${code}.`);
    const amount = input.rate == null || input.rate === "" ? 0 : num(input.rate);
    if (amount < 0 || amount > 1000000000) throw new Error(`Invalid amount for ${code}.`);
    if (typeof input.itemWiseCalculation !== "boolean") throw new Error(`Calculation specification is required for ${code}.`);
    if (typeof input.enabled !== "boolean") throw new Error(`Enable setting is required for ${code}.`);
    const order = Math.floor(num(input.order, index + 1));
    if (order < 1 || order > 9998) throw new Error("Tax/charge order must be from 1 to 9998.");
    const sourceText = String(input.id ?? "").toUpperCase();
    const sourceCode = /^[A-Z][A-Z0-9_]*$/.test(sourceText) && !SYSTEM_CODES.has(sourceText) ? sourceText : null;
    rules.push({
      sourceCode,
      code,
      name,
      ruleType: kind as "TAX" | "CHARGE",
      rateType,
      amount,
      formula: "",
      isItemWise: input.itemWiseCalculation,
      applyDI: false,
      applyTA: false,
      applyDL: false,
      applyPU: false,
      order,
      enabled: input.enabled,
    });
  }

  const nameSeen = new Map<string, string>(systemNames.map((item) => [normalizeLabel(item.name), item.code]));
  for (const rule of rules) {
    const key = normalizeLabel(rule.name);
    if (nameSeen.has(key)) throw new Error(`The name “${rule.name}” is used by more than one definition.`);
    nameSeen.set(key, rule.code);
  }
  for (const input of ruleInputs) {
    const code = safeCode(input.code);
    const rule = rules.find((item) => item.code === code)!;
    if (!Array.isArray(input.formula) || !input.formula.length) throw new Error(`Formula for ${code} is required.`);
    rule.formula = formulaToDatabase(input.formula.map(String), rules, systemNames);
    const selected = Array.isArray(input.modes) ? input.modes.map((mode) => String(mode).toUpperCase()) : [];
    rule.applyDI = selected.includes("DI");
    rule.applyTA = selected.includes("TA");
    rule.applyDL = selected.includes("DL");
    rule.applyPU = selected.includes("PU");
  }

  const orderOwner = new Map<number, string>();
  for (const rule of rules) {
    const prior = orderOwner.get(rule.order);
    if (prior) throw new Error(`Order ${rule.order} is assigned to both ${prior} and ${rule.name}. Change one order before saving.`);
    orderOwner.set(rule.order, rule.name);
  }
  const netFormula = formulaToDatabase(netFormulaTokens, rules, systemNames);
  if (!rules.length && /\[(SC|TDL|OVAT|VAT|DELIVERY|PACK)\]/i.test(netFormula)) {
    // Formula references are still permitted for stored or future rules; don't reject an empty rule set.
  }
  return { grossEnabled: gross.enabled, discountEnabled, rules, netFormula };
}

async function updateSystemEnabled(tx: sql.Transaction, code: string, enabled: boolean, updatedBy: string) {
  const result = await new sql.Request(tx)
    .input("TaxVatCode", sql.VarChar(30), code)
    .input("IsEnabled", sql.Bit, enabled)
    .input("UpdatedBy", sql.VarChar(20), updatedBy)
    .query(`UPDATE dbo.Tbl_TaxVatDefinitions
            SET IsEnabled=@IsEnabled, UpdatedBy=@UpdatedBy, UpdatedAt=GETDATE()
            WHERE TaxVatCode=@TaxVatCode;`);
  if (!result.rowsAffected.some((count) => count === 1)) throw new Error(`Required system row ${code} is missing. Run sql/Tbl_TaxVatDefinitions.sql.`);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeAny(req, ["tax-charge-discount:SAVE", "void-approval:APPROVE"]);
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
    const saveData = buildSaveData(body);
    const pool = await getPool();
    await ensureTable(pool);
    const tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      const updatedBy = String(auth.session?.userId ?? "").slice(0, 20);
      await updateSystemEnabled(tx, "SV", saveData.grossEnabled, updatedBy);
      for (const definition of DISCOUNTS) await updateSystemEnabled(tx, definition.code, saveData.discountEnabled.get(definition.code)!, updatedBy);

      const netResult = await new sql.Request(tx)
        .input("Formula", sql.NVarChar(1000), saveData.netFormula)
        .input("UpdatedBy", sql.VarChar(20), updatedBy)
        .query(`UPDATE dbo.Tbl_TaxVatDefinitions
                SET Formula=@Formula, IsEnabled=1, UpdatedBy=@UpdatedBy, UpdatedAt=GETDATE()
                WHERE TaxVatCode='NT' AND RuleType='TOTAL';`);
      if (!netResult.rowsAffected.some((count) => count === 1)) throw new Error("Required Net Total row NT is missing. Run sql/Tbl_TaxVatDefinitions.sql.");

      for (const row of saveData.rules) {
        const updateRequest = new sql.Request(tx)
          .input("SourceCode", sql.VarChar(30), row.sourceCode)
          .input("TaxVatCode", sql.VarChar(30), row.code)
          .input("TaxVatName", sql.NVarChar(100), row.name)
          .input("RuleType", sql.VarChar(12), row.ruleType)
          .input("RateType", sql.VarChar(10), row.rateType)
          .input("Amount", sql.Decimal(18, 4), row.amount)
          .input("Formula", sql.NVarChar(1000), row.formula)
          .input("IsItemWise", sql.Bit, row.isItemWise)
          .input("ApplyDI", sql.Bit, row.applyDI)
          .input("ApplyTA", sql.Bit, row.applyTA)
          .input("ApplyDL", sql.Bit, row.applyDL)
          .input("ApplyPU", sql.Bit, row.applyPU)
          .input("CalcOrder", sql.Int, row.order)
          .input("DisplayOrder", sql.Int, row.order)
          .input("IsEnabled", sql.Bit, row.enabled)
          .input("UpdatedBy", sql.VarChar(20), updatedBy);
        const updated = await updateRequest.query(`
          UPDATE dbo.Tbl_TaxVatDefinitions
          SET TaxVatCode=@TaxVatCode, TaxVatName=@TaxVatName, RuleType=@RuleType, RateType=@RateType,
              Amount=@Amount, Formula=@Formula, IsItemWise=@IsItemWise,
              ApplyDI=@ApplyDI, ApplyTA=@ApplyTA, ApplyDL=@ApplyDL, ApplyPU=@ApplyPU,
              CalcOrder=@CalcOrder, DisplayOrder=@DisplayOrder, IsEnabled=@IsEnabled,
              UpdatedBy=@UpdatedBy, UpdatedAt=GETDATE()
          WHERE TaxVatCode=@SourceCode AND RuleType IN ('TAX','CHARGE');
        `);
        if (!updated.rowsAffected.some((count) => count > 0)) {
          await updateRequest.query(`
            INSERT INTO dbo.Tbl_TaxVatDefinitions
              (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,
               ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
            VALUES
              (@TaxVatCode,@TaxVatName,@RuleType,@RateType,@Amount,@Formula,@IsItemWise,
               @ApplyDI,@ApplyTA,@ApplyDL,@ApplyPU,@CalcOrder,@DisplayOrder,@IsEnabled,@UpdatedBy,GETDATE());
          `);
        }
      }
      await tx.commit();
    } catch (error) {
      await tx.rollback();
      throw error;
    }
    return NextResponse.json({ ok: true, savedCount: saveData.rules.length + 5, targetTable: "dbo.Tbl_TaxVatDefinitions" }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save billing calculation settings.";
    console.error("Tax/VAT definition POST failed:", error);
    const status = message.startsWith("Run sql/") ? 503 : /Formula|order|code|name|Required|rate|amount|setup|definition|specification|Type/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
