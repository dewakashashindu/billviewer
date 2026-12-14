import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { isDbConfigured } from "@/lib/db";
import { getPosOrderDescriptionSuggestions } from "@/lib/posEditorService";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) {
      return NextResponse.json({ ok: false, error: "Please log in to view order-description suggestions." }, { status: 401, headers });
    }
    if (!isDbConfigured()) {
      return NextResponse.json({ ok: false, error: "Order-description suggestions are temporarily unavailable." }, { status: 503, headers });
    }
    try {
      await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json({ ok: false, error: "You do not have access to order-description suggestions." }, { status: 403, headers });
      }
      throw error;
    }
    const suggestions = await getPosOrderDescriptionSuggestions();
    return NextResponse.json({ ok: true, suggestions }, { headers });
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return NextResponse.json({ ok: false, error: "You do not have access to order-description suggestions." }, { status: 403, headers });
    }
    console.error("Order-description suggestion read failed:", error);
    return NextResponse.json({ ok: false, error: "Unable to load order-description suggestions. Please try again." }, { status: 503, headers });
  }
}
