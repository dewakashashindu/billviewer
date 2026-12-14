import { NextRequest, NextResponse } from "next/server";
import { getPosMenuItems } from "@/lib/menuService";
import { isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) {
      return NextResponse.json({ error: "Please log in to view the POS menu." }, { status: 401 });
    }
    if (!isDbConfigured()) {
      return NextResponse.json({ error: "Menu data is temporarily unavailable." }, { status: 503 });
    }

    try {
      await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json({ error: "You do not have access to the POS menu." }, { status: 403 });
      }
      console.error("POS menu authorization unavailable:", error);
      return NextResponse.json({ error: "Menu data is temporarily unavailable." }, { status: 503 });
    }

    const items = await getPosMenuItems();
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POS menu read failed:", error);
    return NextResponse.json({ error: "Unable to load menu items. Please try again." }, { status: 503 });
  }
}
