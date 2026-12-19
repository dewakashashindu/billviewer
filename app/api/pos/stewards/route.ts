import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function pictureDataUrl(value: unknown): string | null {
  if (value == null) return null;
  const bytes = Buffer.isBuffer(value)
    ? value
    : value instanceof Uint8Array
      ? Buffer.from(value)
      : null;
  if (!bytes || bytes.length === 0 || bytes.length > 4 * 1024 * 1024) return null;

  let mime = "";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = "image/jpeg";
  else if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = "image/png";
  else if (["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) mime = "image/gif";
  else if (bytes.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0]))) mime = "image/x-icon";
  if (!mime) return null;

  return `data:${mime};base64,${bytes.toString("base64")}`;
}

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) {
      return NextResponse.json({ ok: false, error: "Please log in to load POS stewards." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    let access;
    try {
      access = await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        return NextResponse.json({ ok: false, error: "You do not have access to POS stewards." }, { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      console.error("POS steward authorization unavailable:", error);
      return NextResponse.json({ ok: false, error: "Steward data is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    if (!isDbConfigured()) {
      return NextResponse.json({ ok: false, error: "Steward data is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    if (!access.defaultLocation) {
      return NextResponse.json({ ok: false, error: "No POS location is assigned to this user." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }

    const pool = await getPool();
    const result = await pool.request()
      .input("loc", sql.Char(10), access.defaultLocation)
      .query(`
        SELECT
          LTRIM(RTRIM(UserId)) AS UserId,
          LTRIM(RTRIM(UserName)) AS UserName,
          CONVERT(varbinary(max), Picture) AS Picture
        FROM MMRESTAURANT.dbo.Tbl_UserDetails WITH (NOLOCK)
        WHERE LTRIM(RTRIM(LOCCODE)) = LTRIM(RTRIM(@loc))
          AND ISNULL(Enable, 0) = 1
          AND LTRIM(RTRIM(ISNULL(GroupId, ''))) = '002'
          AND NULLIF(LTRIM(RTRIM(ISNULL(UserId, ''))), '') IS NOT NULL
          AND NULLIF(LTRIM(RTRIM(ISNULL(UserName, ''))), '') IS NOT NULL
        ORDER BY LTRIM(RTRIM(UserName)), LTRIM(RTRIM(UserId));
      `);

    const stewards = (result.recordset as Array<{ UserId?: unknown; UserName?: unknown; Picture?: unknown }>).map((row) => ({
      userId: String(row.UserId ?? "").trim(),
      userName: String(row.UserName ?? "").trim(),
      picture: pictureDataUrl(row.Picture),
    })).filter((person) => person.userId && person.userName);

    return NextResponse.json({ ok: true, stewards }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POS steward read failed:", error);
    return NextResponse.json({ ok: false, error: "Unable to load stewards. Please try again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
