import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ColumnMap = Map<string, string>;
const qid = (name: string) => "[" + name.replace(/]/g, "]]" ) + "]";
const pick = (columns: ColumnMap, choices: string[]) => {
  for (const choice of choices) {
    const found = columns.get(choice.toLowerCase());
    if (found) return found;
  }
  return null;
};

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await verifySessionValue(token) : null;
    if (!session) return NextResponse.json({ ok: false, error: "Please log in to load credit customers." }, { status: 401, headers });
    let access;
    try {
      access = await requireWebPermission(session, "pos:VIEW");
    } catch (error) {
      if (error instanceof AccessDeniedError) return NextResponse.json({ ok: false, error: "You do not have access to POS credit customers." }, { status: 403, headers });
      throw error;
    }
    if (!access.defaultLocation) return NextResponse.json({ ok: false, error: "No POS location is assigned to this user." }, { status: 403, headers });
    if (!isDbConfigured()) return NextResponse.json({ ok: false, error: "Credit customer data is temporarily unavailable." }, { status: 503, headers });

    const pool = await getPool();
    const meta = await pool.request().query(`
      SELECT TABLE_NAME AS TableName, COLUMN_NAME AS ColumnName
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME IN ('Tbl_CustomerMaster', 'Vw_CreditCustomer');
    `);
    const customerCols: ColumnMap = new Map();
    const creditCols: ColumnMap = new Map();
    for (const row of meta.recordset as Array<{ TableName: unknown; ColumnName: unknown }>) {
      const table = String(row.TableName ?? "").toLowerCase();
      (table === "tbl_customermaster" ? customerCols : creditCols).set(String(row.ColumnName ?? "").toLowerCase(), String(row.ColumnName ?? ""));
    }
    if (!customerCols.size) throw new Error("dbo.Tbl_CustomerMaster is unavailable");
    const code = pick(customerCols, ["CusCode"]);
    const name = pick(customerCols, ["CusName"]);
    const creditEnabled = pick(customerCols, ["CreditCustomer"]);
    if (!code || !name || !creditEnabled) throw new Error("Tbl_CustomerMaster must contain CusCode, CusName and CreditCustomer columns");
    const address = ["CusAdd1", "CusAdd2", "CusAdd3", "CusAdd4"].map((key) => pick(customerCols, [key])).filter((v): v is string => Boolean(v));
    const phone = pick(customerCols, ["RegTel"]);
    const email = pick(customerCols, ["CusEmail"]);
    const discount = pick(customerCols, ["DisPre"]);
    const loc = pick(customerCols, ["LocCode"]);
    const creditValue = pick(customerCols, ["Credit", "CreditLimit", "CreditAmount", "CreditValue"]);
    const creditCode = pick(creditCols, ["CusCode", "CustCode", "Custcode", "CustCI", "Code"]);
    const usedCredit = pick(creditCols, ["UsedCredit"]);
    const creditLoc = pick(creditCols, ["LocCode", "LOCCODE", "Loc"]);
    const viewJoin = creditCode && usedCredit
      ? `LEFT JOIN (
          SELECT LTRIM(RTRIM(v.${qid(creditCode)})) AS CusCode,
                 SUM(CASE WHEN ISNUMERIC(CONVERT(varchar(100), v.${qid(usedCredit)})) = 1 THEN CAST(v.${qid(usedCredit)} AS decimal(18,2)) ELSE CAST(0 AS decimal(18,2)) END) AS UsedCredit
          FROM dbo.Vw_CreditCustomer v WITH (NOLOCK)
          ${creditLoc ? `WHERE LTRIM(RTRIM(v.${qid(creditLoc)})) = LTRIM(RTRIM(@loc))` : ""}
          GROUP BY LTRIM(RTRIM(v.${qid(creditCode)}))
        ) cred ON cred.CusCode = LTRIM(RTRIM(c.${qid(code)}))`
      : "";
    const search = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
    const selectedCode = (request.nextUrl.searchParams.get("code") ?? "").trim().slice(0, 40);
    const requestSql = pool.request().input("loc", sql.VarChar(10), access.defaultLocation)
      .input("q", sql.NVarChar(202), `%${search.replace(/[\[%_]/g, (char) => `[${char}]`)}%`)
      .input("code", sql.NVarChar(40), selectedCode);
    const addressExpr = address.length
        ? `LTRIM(RTRIM(${address.map((column) => `ISNULL(CONVERT(nvarchar(250), c.${qid(column)}), '')`).join(" + ' ' + ")}))`
      : "CAST('' AS nvarchar(1000))";
    const result = await requestSql.query(`
      SELECT TOP (150)
        LTRIM(RTRIM(CONVERT(nvarchar(40), c.${qid(code)}))) AS CusCode,
        LTRIM(RTRIM(CONVERT(nvarchar(200), c.${qid(name)}))) AS CusName,
        ${addressExpr} AS CusAddress,
        ${phone ? `LTRIM(RTRIM(CONVERT(nvarchar(60), c.${qid(phone)})))` : "CAST('' AS nvarchar(60))"} AS RegTel,
        ${email ? `LTRIM(RTRIM(CONVERT(nvarchar(200), c.${qid(email)})))` : "CAST('' AS nvarchar(200))"} AS CusEmail,
        ${discount ? `CASE WHEN ISNUMERIC(CONVERT(varchar(100), c.${qid(discount)})) = 1 THEN CAST(c.${qid(discount)} AS decimal(9,2)) ELSE CAST(0 AS decimal(9,2)) END` : "CAST(0 AS decimal(9,2))"} AS DisPre,
        ${creditValue ? `CASE WHEN ISNUMERIC(CONVERT(varchar(100), c.${qid(creditValue)})) = 1 THEN CAST(c.${qid(creditValue)} AS decimal(18,2)) ELSE CAST(NULL AS decimal(18,2)) END` : "CAST(NULL AS decimal(18,2))"} AS CreditValue,
        ${creditCode && usedCredit ? "ISNULL(cred.UsedCredit, 0)" : "CAST(NULL AS decimal(18,2))"} AS UsedCredit
      FROM dbo.Tbl_CustomerMaster c WITH (NOLOCK)
      ${viewJoin}
      WHERE LOWER(LTRIM(RTRIM(CONVERT(varchar(10), c.${qid(creditEnabled)})))) IN ('1','y','yes','true')
        ${loc ? `AND (NULLIF(LTRIM(RTRIM(CONVERT(varchar(10), c.${qid(loc)}))), '') IS NULL OR LTRIM(RTRIM(CONVERT(varchar(10), c.${qid(loc)}))) = LTRIM(RTRIM(@loc)))` : ""}
        AND (@code <> '' AND LTRIM(RTRIM(CONVERT(nvarchar(40), c.${qid(code)}))) = @code OR
             @code = '' AND (@q = '%%' OR LTRIM(RTRIM(CONVERT(nvarchar(40), c.${qid(code)}))) LIKE @q OR LTRIM(RTRIM(CONVERT(nvarchar(200), c.${qid(name)}))) LIKE @q OR ${addressExpr} LIKE @q OR ${phone ? `CONVERT(nvarchar(60), c.${qid(phone)})` : "''"} LIKE @q))
      ORDER BY LTRIM(RTRIM(CONVERT(nvarchar(200), c.${qid(name)}))), LTRIM(RTRIM(CONVERT(nvarchar(40), c.${qid(code)})));
    `);
    const customers = (result.recordset as Array<Record<string, unknown>>).map((row) => ({
      cusCode: String(row.CusCode ?? "").trim(),
      cusName: String(row.CusName ?? "").trim(),
      address: String(row.CusAddress ?? "").trim(),
      phone: String(row.RegTel ?? "").trim(),
      email: String(row.CusEmail ?? "").trim(),
      disPre: Math.max(0, Math.min(100, Number(row.DisPre ?? 0) || 0)),
      creditValue: row.CreditValue == null ? null : Number(row.CreditValue) || 0,
      usedCredit: row.UsedCredit == null ? null : Number(row.UsedCredit) || 0,
    }));
    return NextResponse.json({ ok: true, customers }, { headers });
  } catch (error) {
    console.error("POS credit-customer read failed:", error);
    return NextResponse.json({ ok: false, error: "Unable to load credit customers. Please try again." }, { status: 503, headers });
  }
}
