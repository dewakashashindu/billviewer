import type sql from "mssql";
import type { DynamicForwardRule } from "@/lib/forwardCalculation";

const asFlag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());

type DynamicSettings = { dynamicRules: DynamicForwardRule[]; dynamicNetTotalFormula: string };

/** Reads administrator-configured post-discount rules. Returns null until at least one rule/total is saved. */
export async function loadPosDynamicCalculationSettings(pool: sql.ConnectionPool): Promise<DynamicSettings | null> {
  const exists = await pool.request().query("SELECT OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions', N'U') AS TableId");
  if (!exists.recordset[0]?.TableId) return null;
  const result = await pool.request().query(`
    SELECT TaxVatCode, TaxVatName, RuleType, RateType, Amount, Formula, IsItemWise,
           ApplyDI, ApplyTA, ApplyDL, ApplyPU, CalcOrder, IsEnabled
    FROM dbo.Tbl_TaxVatDefinitions
    WHERE RuleType IN ('TAX','CHARGE','TOTAL')
    ORDER BY CASE RuleType WHEN 'TAX' THEN 0 WHEN 'CHARGE' THEN 1 ELSE 2 END, CalcOrder, TaxVatCode;
  `);
  const rows = result.recordset as Array<Record<string, unknown>>;
  const relevant = rows.filter((row) => ["TAX", "CHARGE", "TOTAL"].includes(String(row.RuleType ?? "").toUpperCase()));
  if (!relevant.length) return null;
  const total = relevant.find((row) => String(row.RuleType ?? "").toUpperCase() === "TOTAL");
  const modeColumn: Record<string, string> = { DI: "ApplyDI", TA: "ApplyTA", DL: "ApplyDL", PU: "ApplyPU" };
  const dynamicRules = relevant
    .filter((row) => ["TAX", "CHARGE"].includes(String(row.RuleType ?? "").toUpperCase()))
    .map((row) => {
      const code = String(row.TaxVatCode ?? "").trim().toUpperCase();
      const rateType = String(row.RateType ?? "").trim().toUpperCase();
      const amount = Number(row.Amount ?? 0);
      if (!code || !Number.isFinite(amount) || !["PERCENT", "FIXED", "INPUT"].includes(rateType)) throw new Error(`Invalid saved tax/charge definition: ${code || "(blank code)"}.`);
      return {
        code,
        name: String(row.TaxVatName ?? "").trim(),
        kind: String(row.RuleType).toUpperCase() as "TAX" | "CHARGE",
        rateType: rateType as DynamicForwardRule["rateType"],
        amount,
        formula: String(row.Formula ?? "").trim().replace(/\[SV\]/gi, "[SALES_VALUE]").replace(/\[AFTER_DISCOUNT\]/gi, "[GROSS_AFTER_DISCOUNT]"),
        enabled: asFlag(row.IsEnabled),
        modes: Object.entries(modeColumn).filter(([, column]) => asFlag(row[column])).map(([modeCode]) => modeCode),
        order: Number(row.CalcOrder ?? 0),
        itemWiseCalculation: asFlag(row.IsItemWise),
      } satisfies DynamicForwardRule;
    });
  const dynamicNetTotalFormula = String(total?.Formula ?? "").trim().replace(/\[SV\]/gi, "[SALES_VALUE]").replace(/\[AFTER_DISCOUNT\]/gi, "[GROSS_AFTER_DISCOUNT]");
  return { dynamicRules, dynamicNetTotalFormula };
}
