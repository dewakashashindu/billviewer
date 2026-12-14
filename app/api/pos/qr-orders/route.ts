import { NextRequest, NextResponse } from "next/server";
import { getLiveWebOrders } from "@/lib/orderService";
import { isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) {
      return NextResponse.json(
        { ok: false, error: "Please log in to view QR orders." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    try {
      await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json(
          { ok: false, error: "You do not have access to POS QR orders." },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }
      console.error("POS QR-order authorization unavailable:", error);
      return NextResponse.json(
        { ok: false, error: "QR order data is temporarily unavailable." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!isDbConfigured()) {
      return NextResponse.json(
        { ok: false, error: "QR order data is temporarily unavailable." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await getLiveWebOrders(100);
    if (result.source !== "database") {
      return NextResponse.json(
        { ok: false, error: "Live QR orders are unavailable." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { ok: true, data: { orders: result.orders } },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return NextResponse.json(
        { ok: false, error: "You do not have access to POS QR orders." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("POS QR-order read failed:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to load waiting QR orders. Please try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
