"use server";

import { getPool, isDbConfigured } from "@/lib/db";
import { requireSession } from "@/lib/actionAuth";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";

export interface PosPaymentModeOption {
  code: string;
  label: string;
  isCash: boolean;
  defLoad: boolean;
  oneOff: boolean;
  complimentary: boolean;
  remarksNeed: boolean;
}

export interface PosPaymentModesActionResult {
  success: boolean;
  data?: PosPaymentModeOption[];
  error?: string;
}

/** Read enabled payment modes and settlement behavior flags for POS. */
export async function getPosPaymentModesAction(): Promise<PosPaymentModesActionResult> {
  try {
    const session = await requireSession();
    await requireWebPermission(session, "pos:VIEW");

    if (!isDbConfigured()) {
      return { success: false, error: "POS database is not configured." };
    }

    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT
        LTRIM(RTRIM(PayCode)) AS PayCode,
        ISNULL(NULLIF(LTRIM(RTRIM(PayDes)), ''), LTRIM(RTRIM(PayCode))) AS PayDes,
        CASE
          WHEN UPPER(LTRIM(RTRIM(ISNULL(Cash, '0')))) IN ('1', 'Y', 'T') THEN CAST(1 AS bit)
          ELSE CAST(0 AS bit)
        END AS IsCash,
        CASE WHEN ISNULL([DefLoad], 0) = 1 THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS DefLoad,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL([OneOff], '0')))) IN ('1', 'Y', 'T') THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS OneOff,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL([COMPLEMENTRY], '0')))) IN ('1', 'Y', 'T') THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS Complimentary,
        CASE WHEN UPPER(LTRIM(RTRIM(ISNULL([RmksNeed], '0')))) IN ('1', 'Y', 'T') THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS RemarksNeed
      FROM dbo.Tbl_PaymentModes WITH (NOLOCK)
      WHERE ISNULL(Enable, 0) = 1
        AND UPPER(LTRIM(RTRIM(ISNULL(DoNotShowInSales, '0')))) NOT IN ('1', 'Y', 'T')
      ORDER BY PayCode;
    `);

    const data = (result.recordset as Array<{ PayCode?: unknown; PayDes?: unknown; IsCash?: unknown; DefLoad?: unknown; OneOff?: unknown; Complimentary?: unknown; RemarksNeed?: unknown }>)
      .map((row) => ({
        code: String(row.PayCode ?? "").trim(),
        label: String(row.PayDes ?? "").trim(),
        isCash: Boolean(row.IsCash),
        defLoad: Boolean(row.DefLoad),
        oneOff: Boolean(row.OneOff),
        complimentary: Boolean(row.Complimentary),
        remarksNeed: Boolean(row.RemarksNeed),
      }))
      .filter((mode) => mode.code && mode.label);

    return { success: true, data };
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return { success: false, error: "You do not have access to POS payment modes." };
    }
    console.error("POS payment modes read failed:", error);
    return { success: false, error: "Unable to load payment modes." };
  }
}
