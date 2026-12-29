import { NextRequest, NextResponse } from "next/server";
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

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) return NextResponse.json({ error: "Please log in to load POS tax settings." }, { status: 401 });

    let access: Awaited<ReturnType<typeof requireWebPermission>>;
    try {
      access = await requireWebPermission(session, "pos:VIEW");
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
    const locCode = String(access.defaultLocation ?? "").trim();
    if (!locCode) return NextResponse.json({ error: "A default location is required for item-wise tax calculations." }, { status: 403 });

    const mode = String(request.nextUrl.searchParams.get("mode") ?? "").trim().toUpperCase();
    if (!Object.hasOwn(MODES, mode)) {
      return NextResponse.json({ error: "A valid POS order mode is required." }, { status: 400 });
    }

    const dynamicSettings = await loadPosDynamicCalculationSettings(await getPool(), locCode);
    if (!dynamicSettings || !dynamicSettings.dynamicNetTotalFormula) {
      return NextResponse.json({ error: "Tax definitions and a Net Total formula must be configured in the database." }, { status: 503 });
    }

    const config = {
      mode,
      // Dynamic database formulas are now the only calculation source.
      serviceChargeEnabled: false,
      tdlEnabled: false,
      vatEnabled: false,
      otherVatEnabled: false,
      serviceChargeRate: 0,
      tdlRate: 0,
      vatRate: 0,
      otherVatRate: 0,
      otherVatName: "Other VAT",
      itemWiseVatCalculation: false,
      ...dynamicSettings,
    };
    return NextResponse.json({ config }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("POS forward calculation settings failed:", error);
    return NextResponse.json({ error: "Unable to read current POS tax settings from the database." }, { status: 503 });
  }
}
