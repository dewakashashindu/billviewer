// ============================================================
// LOCATION: lib/auth.ts
// Auth helpers (SERVER ONLY — node:crypto):
//   • Login verification — Tbl_UserDetails.LoginName + Password
//   • Password hashing   — scrypt + random salt (DB Password column)
//     format: "scrypt$<salthex>$<hashhex>"
//   • Session cookie     — HMAC-SHA256 signed
//     format: base64url(payload).hmac
// POS eke legacy "LogName" / "PSW" columns KEWAT TOUCH KARANNE NAHA —
// web auth eka "LoginName" saha "Password" columns witharak use karanawa.
// ============================================================
import crypto from "crypto";

export const SESSION_COOKIE = "mcf_session";
export const OTP_COOKIE = "mcf_otp";

/**
 * Secure flag for auth cookies.
 *   https APP_ORIGIN (public hosting) → Secure, same as before.
 *   http APP_ORIGIN (localhost / private LAN POS)  → NOT Secure, otherwise
 *   the browser drops the cookie over plain http and login loops forever.
 *   No APP_ORIGIN configured → legacy behaviour (Secure in production).
 */
export function sessionCookieSecure(): boolean {
  const configured = (process.env.APP_ORIGIN ?? "").trim();
  if (!configured) return process.env.NODE_ENV === "production";
  const entries = configured.split(",").map((entry) => entry.trim()).filter(Boolean);
  if (!entries.length) return process.env.NODE_ENV === "production";
  try {
    return entries.every((entry) => new URL(entry).protocol === "https:");
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

/** Stable per-session reference: SHA-256 of the raw sessionId. Matches the
    value stored in Tbl_WebSession.SessionHash exactly, so login audit rows,
    activity rows and live-session checks can all be linked by this key. */
export function sessionRefFromSessionId(sessionId: string | undefined | null): string {
  return sessionId ? crypto.createHash("sha256").update(sessionId, "utf8").digest("hex") : "";
}

export const UNAUTHORIZED_ERROR = "UNAUTHORIZED";
const SESSION_SECONDS = 24 * 60 * 60;
const OTP_MINUTES = 10;

/** Dedicated signing keys, generated as 32 random bytes encoded in hex. */
function signingSecret(name: "SESSION_SECRET" | "OTP_SECRET"): string {
  const value = process.env[name] ?? "";
  if (!/^[0-9a-f]{64}$/i.test(value)) {
    throw new Error(`${name} must be configured as 32 random bytes in hexadecimal.`);
  }
  return value;
}
const SESSION_SECRET = () => signingSecret("SESSION_SECRET");
const OTP_SECRET = () => signingSecret("OTP_SECRET");

const b64url = (buf: Buffer | string) =>
  Buffer.from(buf).toString("base64url");

const hmac = (data: string, secret: string) =>
  crypto.createHmac("sha256", secret).update(data).digest("base64url");

// ── Password hashing & verification ──
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = String(stored ?? "").trim().split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const salt = Buffer.from(parts[1], "hex");
    const expected = Buffer.from(parts[2], "hex");
    const actual = crypto.scryptSync(password, salt, 64);
    return (
      actual.length === expected.length &&
      crypto.timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}

// ── Session cookie (signed) ──
export interface SessionUser {
  userId: string;
  loginName: string;
  userName: string;
  groupId?: string;
  sessionId: string;
  exp: number; // epoch seconds
}

/** Check whether a session user has Admin privileges. */
export function isAdminSession(
  u:
    | Pick<SessionUser, "userId" | "loginName" | "groupId">
    | null
    | undefined
): boolean {
  if (!u) return false;
  const grp = String(u.groupId ?? "").trim().toUpperCase();
  const uid = String(u.userId ?? "").trim().toUpperCase();
  const login = String(u.loginName ?? "").trim().toLowerCase();
  return (
    grp === "ADMIN" ||
    grp === "ADMINISTRATOR" ||
    uid === "UADMIN" ||
    login === "admin"
  );
}

export function createSessionValue(u: Omit<SessionUser, "exp">): string {
  const payload: SessionUser = {
    ...u,
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${hmac(body, SESSION_SECRET())}`;
}

export function verifySignedSessionValue(value: string): SessionUser | null {
  const [body, sig] = String(value || "").split(".");
  if (!body || !sig) return null;
  const expected = hmac(body, SESSION_SECRET());
  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    ) as SessionUser;
    if (!payload.userId || typeof payload.userId !== "string" || payload.userId.length > 10 || typeof payload.sessionId !== "string" || !/^[0-9a-f]{64}$/.test(payload.sessionId) || !Number.isSafeInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000))
      return null;
    return payload;
  } catch {
    return null;
  }
}

/** Verify both the signed cookie and its live, enabled database session. */
export async function verifySessionValue(value: string): Promise<SessionUser | null> {
  const user = verifySignedSessionValue(value);
  if (!user) return null;
  const { checkWebSession } = await import("./webSession");
  return await checkWebSession(user) ? user : null;
}

// ── OTP token (stateless — cookie eke HMAC witharai) ──
export function createOtpToken(loginName: string, code: string): string {
  const exp = Math.floor(Date.now() / 1000) + OTP_MINUTES * 60;
  const sig = hmac(`otp|${loginName}|${code}|${exp}`, OTP_SECRET());
  return `${exp}.${sig}`;
}

export function verifyOtpToken(
  token: string,
  loginName: string,
  code: string
): boolean {
  const [expStr, sig] = String(token || "").split(".");
  const exp = Number(expStr);
  if (!exp || exp < Math.floor(Date.now() / 1000) || !sig) return false;
  const expected = hmac(`otp|${loginName}|${code}|${exp}`, OTP_SECRET());
  return (
    sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  );
}

// ── generate 6-digit OTP ──
export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}
