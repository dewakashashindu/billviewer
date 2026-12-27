import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { loadPosDynamicCalculationSettings } from "@/lib/posDynamicCalculationSettings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MODES: Record<string, string> = {
  DI: "Dine-in",
  TA: "Takeaway",
  DL: "Delivery",
  PU: "Pickup",
};

const asFlag = (value: unknown) => {
  if (value === true) return true;
  if (typeof value === "number") return value !== 0;
  return ["1", "Y", "YES", "TRUE", "T"].includes(String(value ?? "").trim().toUpperCase());
};

const asRate = (value: unknown, field: string) => {
  const parsed = value == null || value === "" ? 0 : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Invalid rate in ${field}.`);
  return parsed;
};

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) return NextResponse.json({ error: "Please log in to load POS tax settings." }, { status: 401 });

    try {
      await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json({ error: "You do not have access to POS tax settings." }, { status: 403 });
      }
      console.error("POS forward calculation authorization failed:", error);
      return NextResponse.json({ error: "POS settings are temporarily unavailable." }, { status: 503 });
    }

    if (!isDbConfigured()) {
      return NextResponse.json({ error: "Database is not configured; current POS tax settings cannot be read." }, { status: 503 });
    }

    const mode = String(request.nextUrl.searchParams.get("mode") ?? "").trim().toUpperCase();
    if (!Object.hasOwn(MODES, mode)) {
      return NextResponse.json({ error: "A valid POS order mode is required." }, { status: 400 });
    }

    const pool = await getPool();
    const modeResult = await pool.request()
      .input("modeId", sql.VarChar(2), mode)
      .query(`
        SELECT TOP (2) ModeCode, ModeID, ServiceChg, TDL, VAT, OtherVAT
        FROM dbo.Tbl_TaxApplication
        WHERE UPPER(LTRIM(RTRIM(ModeID))) = @modeId;
      `);
    if (modeResult.recordset.length !== 1) {
      return NextResponse.json({ error: `Tax application settings for ${MODES[mode]} are missing or duplicated.` }, { status: 503 });
    }

    const rateResult = await pool.request().query(`
      SELECT TOP (2)
        SerChgRate, VATRate, TDLRate, OVATRate,
        ItemWiseVATCalculation, OthVatName
      FROM dbo.Tbl_VATRates;
    `);
    if (rateResult.recordset.length !== 1) {
      return NextResponse.json({ error: "Tbl_VATRates must contain exactly one active rate row." }, { status: 503 });
    }

    const modeRow = modeResult.recordset[0] as Record<string, unknown>;
    const rateRow = rateResult.recordset[0] as Record<string, unknown>;
    const dynamicSettings = await loadPosDynamicCalculationSettings(pool);
    const config = {
      mode,
      serviceChargeEnabled: asFlag(modeRow.ServiceChg),
      tdlEnabled: asFlag(modeRow.TDL),
      vatEnabled: asFlag(modeRow.VAT),
      otherVatEnabled: asFlag(modeRow.OtherVAT),
      serviceChargeRate: asRate(rateRow.SerChgRate, "SerChgRate"),
      tdlRate: asRate(rateRow.TDLRate, "TDLRate"),
      vatRate: asRate(rateRow.VATRate, "VATRate"),
      otherVatRate: asRate(rateRow.OVATRate, "OVATRate"),
      otherVatName: String(rateRow.OthVatName ?? "Other VAT").trim() || "Other VAT",
      itemWiseVatCalculation: asFlag(rateRow.ItemWiseVATCalculation),
      ...(dynamicSettings ?? {}),
    };

    return NextResponse.json({ config }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("POS forward calculation settings failed:", error);
    return NextResponse.json({ error: "Unable to read current POS tax settings from the database." }, { status: 503 });
  }
}
