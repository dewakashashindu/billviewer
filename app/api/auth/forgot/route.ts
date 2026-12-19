// ============================================================
// LOCATION: app/api/auth/forgot/route.ts
// POST { loginName } → OTP generate → SMS eken ContNo ta →
// stateless OTP token httpOnly cookie ekata (10 min)
// Lookup strictly uses Tbl_UserDetails.LoginName (never LogName).
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { createOtpToken, generateOtp, OTP_COOKIE, sessionCookieSecure } from "@/lib/auth";
import { sendSms, isSmsConfigured } from "@/lib/sms";
import { clientIp } from "@/lib/rateLimit";
import {authLimit,createResetToken} from "@/lib/sqlAuthSecurity";
import {logActivity} from "@/lib/activityLog";

const HOUR_MS = 60 * 60_000;
const IP_LIMIT = 12; // per IP, per hour
const USER_LIMIT = 6; // per login name, per hour

/** The ONE response shape — identical for every outcome. */
const uniformResponse = () =>
  NextResponse.json({
    success: true,
    smsSent: isSmsConfigured(),
    message:
      "If an active account exists for that username, a verification code has been sent by SMS. It is valid for 10 minutes.",
  });

export async function POST(req: NextRequest) {
  try {
  const ip = clientIp(req.headers);

  const ipLimit = await authLimit(`forgot-ip:${ip}`, IP_LIMIT, HOUR_MS / 1000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many requests. Please try again later.",
      },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } }
    );
  }

  const body = await req.json().catch(() => null);
  const loginName = String(body?.loginName ?? body?.username ?? "").trim();
  if (!loginName || loginName.length > 50) {
    return NextResponse.json(
      { success: false, error: "Username is required" },
      { status: 400 }
    );
  }

  const userLimit = await authLimit(
    `forgot-user:${loginName.toLowerCase()}`,
    USER_LIMIT,
    HOUR_MS / 1000
  );
  if (!userLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many requests for this username. Please try again later.",
      },
      { status: 429, headers: { "Retry-After": String(userLimit.retryAfterSeconds) } }
    );
  }

    if (!isDbConfigured()) {
      console.warn("Forgot password: DB_* env vars missing — nothing to look up");
      return uniformResponse();
    }

    const pool = await getPool();
    const request = pool.request();
    request.input("loginName", sql.VarChar(50), loginName);
    const res = await request.query(`
      SELECT TOP 2
        LTRIM(RTRIM(LoginNameWeb)) AS LoginName,
        LTRIM(RTRIM(LOCCODE)) AS LocCode,
        LTRIM(RTRIM(UserId)) AS UserId,
        Enable,
        LTRIM(RTRIM(ContNo))    AS ContNo
      FROM Tbl_UserDetails
      WHERE NULLIF(LTRIM(RTRIM(LoginNameWeb)), '') IS NOT NULL
        AND LTRIM(RTRIM(LoginNameWeb)) = @loginName
    `);

    const user = res.recordset[0];
    if (!user || res.recordset.length !== 1 || !user.Enable) {
      console.warn(`Forgot password: no active account "${loginName}" — uniform 200`);
      return uniformResponse();
    }
    if (!user.ContNo) {
      console.warn(`Forgot password: "${loginName}" has no ContNo — uniform 200`);
      return uniformResponse();
    }

    const code = generateOtp();
    const otpToken = createOtpToken(`${String(user.LoginName).toLowerCase()}|${String(user.LocCode).toLowerCase()}|${String(user.UserId).toLowerCase()}`, code);
    await createResetToken(otpToken, String(user.UserId));
    const sent = await sendSms(
      String(user.ContNo),
      `Mila Mirissa password reset code: ${code} (valid 10 minutes)`
    );
    if (!sent) {
      console.error(`Forgot password: SMS send FAILED for "${loginName}"`);
      return uniformResponse();
    }

    await logActivity({actor:{userId:String(user.UserId),loginName:String(user.LoginName),userName:''},category:'SECURITY',action:'OTP_REQUESTED',targetType:'auth',targetId:String(user.UserId),locationCode:String(user.LocCode),details:`Password reset code requested for account "${String(user.LoginName)}"; SMS sent.`});
    const out = uniformResponse();
    out.cookies.set(OTP_COOKIE, otpToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: sessionCookieSecure(),
      path: "/",
      maxAge: 10 * 60,
    });
    return out;
  } catch (e) {
    console.error("Forgot password error:", e);
    return uniformResponse();
  }
}
