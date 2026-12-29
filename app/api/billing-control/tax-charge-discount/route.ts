import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { expressionToFormulaTokens, formulaTokensToExpression, validateBillFormula } from "@/lib/billCalculationRules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MODE_CODES = ["DI", "TA", "DL", "PU"] as const;
type UiMode = typeof MODE_CODES[number];
const MODE_COLUMN: Record<UiMode, "ApplyDI" | "ApplyTA" | "ApplyDL" | "ApplyPU"> = { DI: "ApplyDI", TA: "ApplyTA", DL: "ApplyDL", PU: "ApplyPU" };
type RuleInput = { id?: unknown; name?: unknown; code?: unknown; kind?: unknown; rateType?: unknown; rate?: unknown; enabled?: unknown; modes?: unknown; formula?: unknown[]; order?: unknown; itemWiseCalculation?: unknown };
type DbDefinitionRow = { TaxVatCode: string; TaxVatName: string; RuleType: string; RateType: string; Amount: number; Formula: string; IsItemWise: unknown; ApplyDI: unknown; ApplyTA: unknown; ApplyDL: unknown; ApplyPU: unknown; CalcOrder: number; DisplayOrder: number; IsEnabled: unknown };
type SaveRule = { sourceCode: string | null; code: string; name: string; ruleType: "TAX" | "CHARGE"; rateType: "PERCENT" | "FIXED" | "INPUT"; amount: number; formula: string; isItemWise: boolean; applyDI: boolean; applyTA: boolean; applyDL: boolean; applyPU: boolean; order: number; enabled: boolean };
type SaveData = { rules: SaveRule[]; hasNetTotal: boolean; netTotalCode: string; netTotalName: string; netFormula: string };

const RETIRED_CODES = new Set(["SV", "LID", "BWD", "CUD"]);
const BUILTIN_CODES = new Set(["SALES_VALUE", "GROSS_AFTER_DISCOUNT", "DELIVERY_AMOUNT", "RATE", "AMOUNT"]);
const str = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const flag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());
const num = (value: unknown, fallback = 0) => { if (value == null || value === "") return fallback; const parsed = Number(value); if (!Number.isFinite(parsed)) throw new Error("A rate or calculation order is not a valid number."); return parsed; };
const safeCode = (value: unknown) => { const code = str(value, 30).toUpperCase(); if (!/^[A-Z][A-Z0-9_]*$/.test(code)) throw new Error("Codes must start with a letter and contain only A–Z, 0–9 or underscores."); return code; };
const normalizeLabel = (value: string) => value.trim().toLocaleLowerCase();

async function authorize(req: NextRequest, permission: string) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionValue(token) : null;
  if (!session) return { session: null, error: NextResponse.json({ error: "Please log in to manage billing calculation settings." }, { status: 401 }) };
  try { await requireWebPermission(session, permission); return { session, error: null }; }
  catch (error) {
    if (error instanceof AccessDeniedError) return { session: null, error: NextResponse.json({ error: "You do not have permission to manage billing calculation settings." }, { status: 403 }) };
    throw error;
  }
}

async function authorizeAny(req: NextRequest, permissions: string[]) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionValue(token) : null;
  if (!session) return { session: null, error: NextResponse.json({ error: "Please log in to manage billing calculation settings." }, { status: 401 }) };
  for (const permission of permissions) {
    try { await requireWebPermission(session, permission); return { session, error: null }; }
    catch (error) { if (!(error instanceof AccessDeniedError)) throw error; }
  }
  return { session: null, error: NextResponse.json({ error: "You do not have permission to save settings." }, { status: 403 }) };
}

async function ensureTable(pool: sql.ConnectionPool) {
  const result = await pool.request().query("SELECT OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions', N'U') AS TableId");
  if (!result.recordset[0]?.TableId) throw new Error("Tax and charge settings are unavailable.");
}

function normalizeLegacyFormula(formula: string) {
  return String(formula ?? "")
    .replace(/\[SV\]/gi, "[SALES_VALUE]")
    .replace(/\[AFTER_DISCOUNT\]/gi, "[GROSS_AFTER_DISCOUNT]");
}
function hasRatePerHundred(formula: string) {
  return /\[RATE\]\s*\/\s*\(?\s*100\s*\)?(?![\d.])/i.test(formula);
}
function formulaTokensForDisplay(formula: string, rows: DbDefinitionRow[]) {
  const labels = Object.fromEntries(rows.map((row) => [String(row.TaxVatCode).toUpperCase(), row.TaxVatName]));
  labels.SALES_VALUE = "Sales amount";
  labels.GROSS_AFTER_DISCOUNT = "Gross After Discount";
  return expressionToFormulaTokens(normalizeLegacyFormula(formula || ""), labels);
}
function formulaForRuleDisplay(row: DbDefinitionRow, rows: DbDefinitionRow[]) {
  let formula = normalizeLegacyFormula(row.Formula || "");
  const isPercent = String(row.RateType ?? "").trim().toUpperCase() === "PERCENT";
  const amount = Number(row.Amount);
  // Older rows store percent rates as fractions and still contain RATE / 100.
  // New rows store the entered rate and have the fraction embedded in Formula.
  if (isPercent && !hasRatePerHundred(formula) && Number.isFinite(amount)) {
    const factor = amount / 100;
    formula = formula.replace(/(^|[^\w.])(\d+(?:\.\d*)?|\.\d+)(?=$|[^\w.])/g, (match, prefix: string, numeric: string) =>
      Math.abs(Number(numeric) - factor) < 1e-12 ? `${prefix}[RATE] / 100` : match,
    );
  }
  return formulaTokensForDisplay(formula, rows);
}
function mapRows(rows: DbDefinitionRow[]) {
  const totals = rows.filter((row) => String(row.RuleType).toUpperCase() === "TOTAL");
  if (totals.length > 1) throw new Error("Only one Net Total definition is allowed.");
  const rules = rows
    .filter((row) => row.RuleType === "TAX" || row.RuleType === "CHARGE")
    .sort((a, b) => Number(a.CalcOrder) - Number(b.CalcOrder) || Number(a.DisplayOrder) - Number(b.DisplayOrder) || a.TaxVatCode.localeCompare(b.TaxVatCode))
    .map((row) => ({
      id: row.TaxVatCode, name: row.TaxVatName, code: row.TaxVatCode,
      kind: row.RuleType === "TAX" ? "Tax" : "Charge",
      rateType: row.RateType === "PERCENT" ? "Percentage" : row.RateType === "INPUT" ? "Input" : "Fixed amount",
      // Legacy rows pair a fractional Amount with RATE / 100; new rows keep entered percentage units.
      rate: String(String(row.RateType ?? "").trim().toUpperCase() === "PERCENT" && hasRatePerHundred(String(row.Formula ?? "")) ? Number(row.Amount) * 100 : row.Amount), enabled: flag(row.IsEnabled),
      modes: MODE_CODES.filter((mode) => flag(row[MODE_COLUMN[mode]])) as UiMode[],
      formula: formulaForRuleDisplay(row, rows), order: Number(row.CalcOrder), itemWiseCalculation: flag(row.IsItemWise),
    }));
  const total = totals[0];
  return {
    rules,
    netTotal: total
      ? { code: total.TaxVatCode, name: total.TaxVatName, enabled: true, formula: formulaTokensForDisplay(total.Formula, rows) }
      : { code: "", name: "", enabled: true, formula: [] },
  };
}

async function readAll(pool: sql.ConnectionPool): Promise<DbDefinitionRow[]> {
  await ensureTable(pool);
  const result = await pool.request().query(`
    SELECT TaxVatCode, TaxVatName, RuleType, RateType, Amount, Formula, IsItemWise,
           ApplyDI, ApplyTA, ApplyDL, ApplyPU, CalcOrder, DisplayOrder, IsEnabled
    FROM dbo.Tbl_TaxVatDefinitions
    ORDER BY CASE RuleType WHEN 'TAX' THEN 0 WHEN 'CHARGE' THEN 1 WHEN 'TOTAL' THEN 2 ELSE 3 END,
             CalcOrder, DisplayOrder, TaxVatCode;
  `);
  return result.recordset as DbDefinitionRow[];
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req, "void-approval:VIEW");
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Settings are temporarily unavailable." }, { status: 503 });
    return NextResponse.json({ settings: mapRows(await readAll(await getPool())) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Tax and charge settings GET failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load settings." }, { status: 500 });
  }
}

function formulaWithEnteredPercentage(formula: string, rate: number) {
  const factor = Number((rate / 100).toPrecision(15)).toString();
  return formula.replace(/\[RATE\]\s*\/\s*\(?\s*100\s*\)?(?![\d.])/gi, factor);
}

function formulaToDatabase(tokens: string[], rules: SaveRule[], baseNames: Array<{ name: string; code: string }>) {
  const codeByName = new Map(baseNames.map((item) => [normalizeLabel(item.name), item.code]));
  for (const rule of rules) codeByName.set(normalizeLabel(rule.name), rule.code);
  const expression = formulaTokensToExpression(tokens.map((token) => codeByName.get(normalizeLabel(token)) ?? token));
  if (expression.length > 1000) throw new Error("A formula is too long (maximum 1,000 characters).");
  if (/\[(?:SV|LID|BWD|CUD)\]/i.test(expression)) throw new Error("Rebuild formulas that use a removed calculation component.");
  const allowed = new Set([...baseNames.map((item) => item.code.toUpperCase()), ...rules.map((rule) => rule.code.toUpperCase())]);
  const references = [...expression.matchAll(/\[([A-Za-z][A-Za-z0-9_]*)\]/g)].map((match) => match[1].toUpperCase());
  const unknown = references.find((code) => !allowed.has(code));
  if (unknown) throw new Error(`Formula component ${unknown} is not configured.`);
  validateBillFormula(expression);
  return expression;
}

function buildSaveData(body: Record<string, unknown>): SaveData {
  const ruleInputs = Array.isArray(body.rules) ? body.rules as RuleInput[] : [];
  const totalInput = body.netTotal && typeof body.netTotal === "object" ? body.netTotal as Record<string, unknown> : {};
  const netTotalCodeInput = str(totalInput.code, 30);
  const netTotalName = str(totalInput.name, 100);
  const netFormulaTokens = Array.isArray(totalInput.formula) ? totalInput.formula.map(String) : [];
  const hasAnyNetTotalValue = Boolean(netTotalCodeInput || netTotalName || netFormulaTokens.length);
  const hasNetTotal = Boolean(netTotalCodeInput && netTotalName && netFormulaTokens.length);
  if (ruleInputs.length > 100) throw new Error("Check the tax/charge definitions.");
  if (hasAnyNetTotalValue && !hasNetTotal) throw new Error("Complete the Net Total name, code, and formula, or leave all three blank.");
  const netTotalCode = hasNetTotal ? safeCode(netTotalCodeInput) : "";
  if (hasNetTotal && (BUILTIN_CODES.has(netTotalCode) || RETIRED_CODES.has(netTotalCode))) throw new Error("That code is reserved.");
  const baseNames = [
    { name: "Sales amount", code: "SALES_VALUE" },
    { name: "Gross After Discount", code: "GROSS_AFTER_DISCOUNT" },
    { name: "Delivery amount", code: "DELIVERY_AMOUNT" },
    { name: "Rate", code: "RATE" },
    { name: "Fixed amount", code: "AMOUNT" },
  ];
  const rules: SaveRule[] = [];
  const codes = new Set<string>([...RETIRED_CODES, ...BUILTIN_CODES, ...(hasNetTotal ? [netTotalCode] : [])]);
  const names = new Set<string>([...(hasNetTotal ? [normalizeLabel(netTotalName)] : []), ...baseNames.map((item) => normalizeLabel(item.name))]);

  for (let index = 0; index < ruleInputs.length; index += 1) {
    const input = ruleInputs[index];
    const code = safeCode(input.code);
    if (codes.has(code)) throw new Error(`Code ${code} is reserved or duplicated.`);
    codes.add(code);
    const name = str(input.name, 100);
    if (!name) throw new Error(`Enter a name for ${code}.`);
    const normalizedName = normalizeLabel(name);
    if (names.has(normalizedName)) throw new Error(`The name “${name}” is used more than once.`);
    names.add(normalizedName);
    const kind = String(input.kind ?? "").toUpperCase();
    if (kind !== "TAX" && kind !== "CHARGE") throw new Error(`Select Tax or Charge for ${code}.`);
    const rateTypeText = String(input.rateType ?? "").toLowerCase();
    const rateType = rateTypeText === "percentage" ? "PERCENT" : rateTypeText === "input" ? "INPUT" : rateTypeText === "fixed amount" ? "FIXED" : null;
    if (!rateType) throw new Error(`Select a valid rate type for ${code}.`);
    const amount = input.rate == null || input.rate === "" ? 0 : num(input.rate);
    if (amount < 0 || amount > 1000000000) throw new Error(`Invalid amount for ${code}.`);
    if (typeof input.itemWiseCalculation !== "boolean" || typeof input.enabled !== "boolean") throw new Error(`Complete the calculation options for ${code}.`);
    const order = Math.floor(num(input.order, index + 1));
    if (order < 1 || order > 9998) throw new Error("Tax/charge order must be from 1 to 9998.");
    const sourceText = String(input.id ?? "").toUpperCase();
    const sourceCode = /^[A-Z][A-Z0-9_]*$/.test(sourceText) && !RETIRED_CODES.has(sourceText) ? sourceText : null;
    rules.push({ sourceCode, code, name, ruleType: kind as "TAX" | "CHARGE", rateType, amount, formula: "", isItemWise: input.itemWiseCalculation, applyDI: false, applyTA: false, applyDL: false, applyPU: false, order, enabled: input.enabled });
  }

  for (const input of ruleInputs) {
    const code = safeCode(input.code);
    const rule = rules.find((item) => item.code === code)!;
    if (!Array.isArray(input.formula) || !input.formula.length) throw new Error(`Formula for ${code} is required.`);
    const formulaTemplate = formulaToDatabase(input.formula.map(String), rules, baseNames);
    rule.formula = rule.rateType === "PERCENT"
      ? formulaWithEnteredPercentage(formulaTemplate, rule.amount)
      : formulaTemplate;
    const formulaReferences = [...rule.formula.matchAll(/\[([A-Za-z][A-Za-z0-9_]*)\]/g)].map((match) => match[1].toUpperCase());
    const unavailableReference = formulaReferences.find((reference) =>
      !baseNames.some((base) => base.code === reference) && !rules.some((candidate) => candidate.code === reference && candidate.order < rule.order),
    );
    if (unavailableReference) throw new Error(`Formula for ${code} can only use base values and earlier tax/charge definitions; ${unavailableReference} is not earlier in the calculation order.`);
    const selected = Array.isArray(input.modes) ? input.modes.map((mode) => String(mode).toUpperCase()) : [];
    rule.applyDI = selected.includes("DI"); rule.applyTA = selected.includes("TA"); rule.applyDL = selected.includes("DL"); rule.applyPU = selected.includes("PU");
  }

  const orders = new Set<number>();
  for (const rule of rules) {
    if (orders.has(rule.order)) throw new Error(`Order ${rule.order} is assigned more than once.`);
    orders.add(rule.order);
  }
  const netFormula = hasNetTotal ? formulaToDatabase(netFormulaTokens, rules, baseNames) : "";
  return { rules, hasNetTotal, netTotalCode, netTotalName, netFormula };
}

export async function POST(req: NextRequest) {
  let tx: sql.Transaction | null = null;
  try {
    const auth = await authorizeAny(req, ["tax-charge-discount:SAVE", "void-approval:APPROVE"]);
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Unable to save settings right now." }, { status: 503 });
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
    const data = buildSaveData(body);
    const pool = await getPool();
    await ensureTable(pool);
    tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

    const totalRows = await new sql.Request(tx).query("SELECT TaxVatCode FROM dbo.Tbl_TaxVatDefinitions WITH (UPDLOCK,HOLDLOCK) WHERE RuleType='TOTAL'");
    if (totalRows.recordset.length > 1) throw new Error("Only one Net Total definition is allowed.");
    if (!data.hasNetTotal && totalRows.recordset.length === 1) {
      const existingTotalCode = String(totalRows.recordset[0]?.TaxVatCode ?? "").trim().toUpperCase();
      if (data.rules.some((rule) => rule.code === existingTotalCode)) throw new Error("A tax/charge code cannot reuse the existing Net Total code.");
    }
    if (data.hasNetTotal) {
      const collision = await new sql.Request(tx)
        .input("code", sql.VarChar(30), data.netTotalCode)
        .query("SELECT COUNT_BIG(*) AS n FROM dbo.Tbl_TaxVatDefinitions WITH (UPDLOCK,HOLDLOCK) WHERE TaxVatCode=@code AND RuleType<>'TOTAL'");
      if (Number(collision.recordset[0]?.n) > 0) throw new Error("The Net Total code is already used by another definition.");
    }

    const updatedBy = String(auth.session?.userId ?? "").slice(0, 20);
    if (data.hasNetTotal && totalRows.recordset.length === 1) {
      const netUpdate = await new sql.Request(tx)
        .input("Code", sql.VarChar(30), data.netTotalCode)
        .input("Name", sql.NVarChar(100), data.netTotalName)
        .input("Formula", sql.NVarChar(1000), data.netFormula)
        .input("UpdatedBy", sql.VarChar(20), updatedBy)
        .query(`UPDATE dbo.Tbl_TaxVatDefinitions
                SET TaxVatCode=@Code, TaxVatName=@Name, Formula=@Formula, IsEnabled=1, UpdatedBy=@UpdatedBy, UpdatedAt=GETDATE()
                WHERE RuleType='TOTAL';`);
      if (!netUpdate.rowsAffected.some((count) => count === 1)) throw new Error("Net Total could not be saved.");
    } else if (data.hasNetTotal) {
      await new sql.Request(tx)
        .input("Code", sql.VarChar(30), data.netTotalCode)
        .input("Name", sql.NVarChar(100), data.netTotalName)
        .input("Formula", sql.NVarChar(1000), data.netFormula)
        .input("UpdatedBy", sql.VarChar(20), updatedBy)
        .query(`INSERT INTO dbo.Tbl_TaxVatDefinitions
          (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
          VALUES (@Code,@Name,'TOTAL','NONE',0,@Formula,1,1,1,1,1,9999,9999,1,@UpdatedBy,GETDATE());`);
    }

    for (const row of data.rules) {
      const update = await new sql.Request(tx)
        .input("SourceCode", sql.VarChar(30), row.sourceCode)
        .input("TaxVatCode", sql.VarChar(30), row.code)
        .input("TaxVatName", sql.NVarChar(100), row.name)
        .input("RuleType", sql.VarChar(12), row.ruleType)
        .input("RateType", sql.VarChar(10), row.rateType)
        .input("Amount", sql.Decimal(18, 4), row.amount)
        .input("Formula", sql.NVarChar(1000), row.formula)
        .input("IsItemWise", sql.Bit, row.isItemWise)
        .input("ApplyDI", sql.Bit, row.applyDI).input("ApplyTA", sql.Bit, row.applyTA)
        .input("ApplyDL", sql.Bit, row.applyDL).input("ApplyPU", sql.Bit, row.applyPU)
        .input("CalcOrder", sql.Int, row.order).input("DisplayOrder", sql.Int, row.order)
        .input("IsEnabled", sql.Bit, row.enabled).input("UpdatedBy", sql.VarChar(20), updatedBy)
        .query(`UPDATE dbo.Tbl_TaxVatDefinitions
                SET TaxVatCode=@TaxVatCode, TaxVatName=@TaxVatName, RuleType=@RuleType, RateType=@RateType,
                    Amount=@Amount, Formula=@Formula, IsItemWise=@IsItemWise,
                    ApplyDI=@ApplyDI, ApplyTA=@ApplyTA, ApplyDL=@ApplyDL, ApplyPU=@ApplyPU,
                    CalcOrder=@CalcOrder, DisplayOrder=@DisplayOrder, IsEnabled=@IsEnabled,
                    UpdatedBy=@UpdatedBy, UpdatedAt=GETDATE()
                WHERE TaxVatCode=@SourceCode AND RuleType IN ('TAX','CHARGE');`);
      if (!update.rowsAffected.some((count) => count > 0)) {
        await new sql.Request(tx)
          .input("TaxVatCode", sql.VarChar(30), row.code).input("TaxVatName", sql.NVarChar(100), row.name)
          .input("RuleType", sql.VarChar(12), row.ruleType).input("RateType", sql.VarChar(10), row.rateType)
          .input("Amount", sql.Decimal(18, 4), row.amount).input("Formula", sql.NVarChar(1000), row.formula)
          .input("IsItemWise", sql.Bit, row.isItemWise).input("ApplyDI", sql.Bit, row.applyDI)
          .input("ApplyTA", sql.Bit, row.applyTA).input("ApplyDL", sql.Bit, row.applyDL).input("ApplyPU", sql.Bit, row.applyPU)
          .input("CalcOrder", sql.Int, row.order).input("DisplayOrder", sql.Int, row.order)
          .input("IsEnabled", sql.Bit, row.enabled).input("UpdatedBy", sql.VarChar(20), updatedBy)
          .query(`INSERT INTO dbo.Tbl_TaxVatDefinitions
            (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
            VALUES (@TaxVatCode,@TaxVatName,@RuleType,@RateType,@Amount,@Formula,@IsItemWise,@ApplyDI,@ApplyTA,@ApplyDL,@ApplyPU,@CalcOrder,@DisplayOrder,@IsEnabled,@UpdatedBy,GETDATE());`);
      }
    }

    await new sql.Request(tx).query("DELETE FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode IN ('SV','LID','BWD','CUD');");
    await tx.commit(); tx = null;
    return NextResponse.json({ ok: true, savedCount: data.rules.length + (data.hasNetTotal ? 1 : 0) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    if (tx) try { await tx.rollback(); } catch { /* rollback best effort */ }
    const message = error instanceof Error ? error.message : "Unable to save settings.";
    console.error("Tax and charge settings POST failed:", error);
    const status = /Formula|order|code|name|Required|rate|amount|settings|definition|specification|component|Net Total|more than once|Select/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
