import "server-only";
import { getPool, isDbConfigured } from "@/lib/db";
import type { PosComboType } from "@/lib/menuTypes";

const clean = (value: unknown): string => (value == null ? "" : String(value).trim());

function safeCssColor(value: unknown, index: number): string {
  const raw = clean(value);
  if (/^#[\da-f]{3}(?:[\da-f])?$|^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(raw)) return raw;
  if (/^[a-z]{3,20}$/i.test(raw)) return raw;
  const rgb = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i);
  if (rgb && rgb.slice(1, 4).every((part) => Number(part) <= 255)) return raw;
  return ["#A95B3D", "#4E7890", "#71834F", "#906A9E", "#B07A35"][index % 5];
}

const ENABLED_SQL = `UPPER(LTRIM(RTRIM(CONVERT(nvarchar(20), ISNULL([Enable], 0)))))
  IN ('1', 'Y', 'YES', 'TRUE', 'T', 'ON', 'ENABLE', 'ENABLED')`;

/** Uses the confirmed dbo.Tbl_ComboTypes schema supplied for this POS. */
export async function getPosComboTypes(): Promise<PosComboType[]> {
  if (!isDbConfigured()) throw new Error("POS_COMBO_TYPES_DB_UNAVAILABLE");
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      LTRIM(RTRIM(CONVERT(nvarchar(100), [ComboTypeCode]))) AS ComboTypeCode,
      LTRIM(RTRIM(CONVERT(nvarchar(150), [ComboType]))) AS ComboType,
      CONVERT(nvarchar(50), [Color]) AS Color
    FROM dbo.Tbl_ComboTypes WITH (NOLOCK)
    WHERE ${ENABLED_SQL}
    ORDER BY [ComboType], [ComboTypeCode];
  `);

  const seen = new Set<string>();
  return result.recordset.flatMap((row, index) => {
    const code = clean(row.ComboTypeCode);
    if (!code || seen.has(code.toLocaleUpperCase())) return [];
    seen.add(code.toLocaleUpperCase());
    return [{
      code,
      name: clean(row.ComboType) || code,
      color: safeCssColor(row.Color, index),
    }];
  });
}

async function loadOrderDescriptionSuggestions(comboOnly: boolean | null): Promise<string[]> {
  const pool = await getPool();
  const request = pool.request();
  if (comboOnly !== null) request.input("comboOnly", comboOnly ? 1 : 0);
  const comboOnlySql = `CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(20), ISNULL([ComboOnly], 0)))))
    IN ('1', 'Y', 'YES', 'TRUE', 'T', 'ON', 'ENABLE', 'ENABLED') THEN 1 ELSE 0 END`;
  const comboFilter = comboOnly === null ? "" : `AND ${comboOnlySql} = @comboOnly`;
  const result = await request.query(`
    SELECT TOP (100)
      LTRIM(RTRIM(CONVERT(nvarchar(500), [DESCRIPTIONS]))) AS Description
    FROM [MMRESTAURANTNEW].[dbo].[Tbl_OrderDescriptions] WITH (NOLOCK)
    WHERE ${ENABLED_SQL}
      ${comboFilter}
      AND NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(500), [DESCRIPTIONS]))), '') IS NOT NULL
    ORDER BY [OrderDesID];
  `);
  const seen = new Set<string>();
  return result.recordset.flatMap((row) => {
    const description = clean(row.Description);
    const key = description.toLocaleLowerCase();
    if (!description || seen.has(key)) return [];
    seen.add(key);
    return [description];
  });
}

/** Reads all enabled presets for general item remarks; ComboOnly=1 presets
 * are also supplied separately for per-plate combo notes. */
export async function getPosOrderDescriptionSuggestions(): Promise<{ openItem: string[]; combo: string[] }> {
  if (!isDbConfigured()) throw new Error("ORDER_DESCRIPTIONS_DB_UNAVAILABLE");
  const [openItem, combo] = await Promise.all([
    loadOrderDescriptionSuggestions(null),
    loadOrderDescriptionSuggestions(true),
  ]);
  return { openItem, combo };
}
