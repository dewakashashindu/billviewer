import sql from "mssql";
import type { DynamicForwardRule } from "@/lib/forwardCalculation";

const asFlag = (value: unknown) => value === true || value === 1 || ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());

type DynamicSettings = {
  dynamicRules: DynamicForwardRule[];
  dynamicNetTotalFormula: string;
  itemTaxCodesByItem: Record<string, string[]>;
};

/** Reads active definitions plus the current location's per-item tax selections. */
export async function loadPosDynamicCalculationSettings(pool: sql.ConnectionPool, locCode: string): Promise<DynamicSettings | null> {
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
  if (!locCode.trim()) throw new Error("A POS location is required to load item tax selections.");

  const selectionResult = await pool.request()
    .input("loc", sql.Char(10), locCode.trim().slice(0, 10))
    .query(`
      SELECT DISTINCT RTRIM(mt.ItemCode) AS ItemCode, RTRIM(mt.TaxVatCode) AS TaxVatCode
      FROM dbo.Tbl_MenuItemsTax mt
      INNER JOIN dbo.Tbl_TaxVatDefinitions d
        ON RTRIM(d.TaxVatCode) = RTRIM(mt.TaxVatCode)
      WHERE RTRIM(mt.LocCode) = RTRIM(@loc)
        AND mt.TaxVatEnable = 1
        AND d.IsEnabled = 1
        AND d.RuleType IN ('TAX','CHARGE');
    `);
  const itemTaxCodesByItem: Record<string, string[]> = {};
  for (const row of selectionResult.recordset) {
    const itemCode = String(row.ItemCode ?? "").trim().toUpperCase();
    const taxCode = String(row.TaxVatCode ?? "").trim().toUpperCase();
    if (!itemCode || !taxCode) continue;
    const values = itemTaxCodesByItem[itemCode] ?? (itemTaxCodesByItem[itemCode] = []);
    if (!values.includes(taxCode)) values.push(taxCode);
  }

  const total = relevant.find((row) => String(row.RuleType ?? "").toUpperCase() === "TOTAL");
  const modeColumn: Record<string, string> = { DI: "ApplyDI", TA: "ApplyTA", DL: "ApplyDL", PU: "ApplyPU" };
  const dynamicRules = relevant
    .filter((row) => ["TAX", "CHARGE"].includes(String(row.RuleType ?? "").toUpperCase()))
    .map((row) => {
      const code = String(row.TaxVatCode ?? "").trim().toUpperCase();
      const rateType = String(row.RateType ?? "").trim().toUpperCase();
      const storedAmount = Number(row.Amount ?? 0);
      if (!code || !Number.isFinite(storedAmount) || !["PERCENT", "FIXED", "INPUT"].includes(rateType)) throw new Error(`Invalid saved tax/charge definition: ${code || "(blank code)"}.`);
      const formula = String(row.Formula ?? "").trim().replace(/\[SV\]/gi, "[SALES_VALUE]").replace(/\[AFTER_DISCOUNT\]/gi, "[GROSS_AFTER_DISCOUNT]");
      // Legacy rows store a fraction and still calculate RATE / 100. New rows store
      // the entered Amount and embed its decimal factor directly in Formula.
      const isLegacyPercentFormula = /\[RATE\]\s*\/\s*\(?\s*100\s*\)?(?![\d.])/i.test(formula);
      const amount = rateType === "PERCENT" && isLegacyPercentFormula ? storedAmount * 100 : storedAmount;
      return {
        code,
        name: String(row.TaxVatName ?? "").trim(),
        kind: String(row.RuleType).toUpperCase() as "TAX" | "CHARGE",
        rateType: rateType as DynamicForwardRule["rateType"],
        amount,
        formula,
        enabled: asFlag(row.IsEnabled),
        modes: Object.entries(modeColumn).filter(([, column]) => asFlag(row[column])).map(([modeCode]) => modeCode),
        order: Number(row.CalcOrder ?? 0),
        itemWiseCalculation: asFlag(row.IsItemWise),
      } satisfies DynamicForwardRule;
    });
  const dynamicNetTotalFormula = String(total?.Formula ?? "").trim().replace(/\[SV\]/gi, "[SALES_VALUE]").replace(/\[AFTER_DISCOUNT\]/gi, "[GROSS_AFTER_DISCOUNT]");
  return { dynamicRules, dynamicNetTotalFormula, itemTaxCodesByItem };
}
