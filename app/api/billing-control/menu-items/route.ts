import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getPool, isDbConfigured } from "@/lib/db";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Permission = "void-approval:VIEW" | "items:SAVE";
async function authorize(req: NextRequest, permission: Permission) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionValue(token) : null;
  if (!session) return { session: null, locCode: "", error: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }) };
  try {
    const access = await requireWebPermission(session, permission);
    return { session, locCode: access.defaultLocation, error: null };
  } catch (error) {
    if (error instanceof AccessDeniedError) return { session: null, locCode: "", error: NextResponse.json({ error: "You do not have permission to perform this action." }, { status: 403 }) };
    throw error;
  }
}

const itemSelect = `
  RTRIM(MenuItmId) AS MenuItmId, MenuItmDes, SalesPrice, SepecialSellingPrice,
  CostPrice, AskForPrice, RTRIM(Category) AS Category, PrintDes, RTRIM(KOTBOT) AS KOTBOT,
  TransferItem, ListingOrder, Enable, SetMenu, Defined, TaxRate, KOTBOTDES, PromoPrice,
  PromoItem, hasfreeitems, ComboItem, FastMoving, NofCallories, RTRIM(ComboTypeCode) AS ComboTypeCode,
  CocktailItem, DisplayInFront, CostMarkup, RowCost, KOTBOTEnable, FOCPromoItem,
  RTRIM(ProdPrinter1) AS ProdPrinter1, RTRIM(ProdPrinter2) AS ProdPrinter2, PrintKOTBOT,
  SalesMargin, RevisedPrice, REvisedpriceApply, RTRIM(SalesDeptCode) AS SalesDeptCode,
  DiscountedItem, PrepDuration, OtherVATCalItem, ItemNotAvailable,
  DisplayItemDes, DisplayItemBriefDes, ItemDiscountPercentage,
  RTRIM(EditedBy) AS EditedBy, LastEditDate
`;

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req, "void-approval:VIEW");
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Menu items are temporarily unavailable. Please try again later." }, { status: 503 });

    const params = req.nextUrl.searchParams;
    const q = (params.get("q") ?? "").trim().slice(0, 100);
    const id = (params.get("id") ?? "").trim().slice(0, 10);
    if (id && !auth.locCode) return NextResponse.json({ error: "A default location is not available for this account." }, { status: 403 });
    const pool = await getPool();
    const itemsResult = await pool.request()
      .input("q", sql.VarChar(100), q)
      .input("id", sql.Char(10), id || "          ")
      .query(`
        SELECT TOP (100) ${itemSelect}
        FROM dbo.Tbl_MenuItems
        WHERE (@id = '          ' AND (@q = '' OR MenuItmId LIKE '%' + @q + '%' OR MenuItmDes LIKE '%' + @q + '%'))
           OR (@id <> '          ' AND RTRIM(MenuItmId) = RTRIM(@id))
        ORDER BY ListingOrder, MenuItmId;
      `);

    if (id && itemsResult.recordset.length !== 1) {
      return NextResponse.json({ error: "That item could not be uniquely identified." }, { status: 409 });
    }

    const comboResult = await pool.request().query(`
      SELECT RTRIM(ComboTypeCode) AS ComboTypeCode, RTRIM(ComboType) AS ComboType, Color
      FROM dbo.Tbl_ComboTypes WHERE Enable = 1 ORDER BY ComboType;
    `);
    const taxResult = await pool.request().query(`
      SELECT RTRIM(TaxVatCode) AS TaxVatCode, TaxVatName, RuleType, RateType, Amount,
             IsItemWise, IsEnabled, DisplayOrder
      FROM dbo.Tbl_TaxVatDefinitions
      WHERE RuleType IN ('TAX', 'CHARGE') AND IsEnabled = 1
      ORDER BY DisplayOrder, TaxVatCode;
    `);

    let itemTaxSettings: Array<{ TaxVatCode: string; TaxVatEnable: boolean }> = [];
    if (id) {
      const settings = await pool.request()
        .input("loc", sql.Char(10), auth.locCode)
        .input("item", sql.Char(10), id)
        .query(`
          SELECT RTRIM(TaxVatCode) AS TaxVatCode, TaxVatEnable
          FROM dbo.Tbl_MenuItemsTax
          WHERE RTRIM(LocCode)=RTRIM(@loc) AND RTRIM(ItemCode)=RTRIM(@item);
        `);
      itemTaxSettings = settings.recordset;
    }

    return NextResponse.json({
      items: itemsResult.recordset,
      comboTypes: comboResult.recordset,
      taxDefinitions: taxResult.recordset,
      itemTaxSettings,
      taxDefinitionsWarning: "",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Menu item setup GET failed:", error);
    return NextResponse.json({ error: "Unable to load menu items. Please try again later." }, { status: 500 });
  }
}

class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function POST(req: NextRequest) {
  let transaction: sql.Transaction | null = null;
  try {
    const auth = await authorize(req, "items:SAVE");
    if (auth.error) return auth.error;
    if (!isDbConfigured()) return NextResponse.json({ error: "Unable to save these selections right now." }, { status: 503 });
    if (!auth.locCode) return NextResponse.json({ error: "A default location is not available for this account." }, { status: 403 });

    const body = await req.json() as { itemCode?: unknown; taxSelections?: unknown };
    const itemCode = String(body.itemCode ?? "").trim();
    const selections = Array.isArray(body.taxSelections) ? body.taxSelections as Array<{ code?: unknown; enabled?: unknown }> : null;
    if (!itemCode || itemCode.length > 10 || !selections || selections.length > 200) {
      return NextResponse.json({ error: "Check the selected item and tax options." }, { status: 400 });
    }
    const normalized = selections.map((entry) => ({ code: String(entry?.code ?? "").trim(), enabled: entry?.enabled }));
    if (normalized.some((entry) => !entry.code || entry.code.length > 10 || typeof entry.enabled !== "boolean") || new Set(normalized.map((entry) => entry.code.toUpperCase())).size !== normalized.length) {
      return NextResponse.json({ error: "One or more tax selections are invalid." }, { status: 400 });
    }

    const pool = await getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const itemCheck = await new sql.Request(transaction)
      .input("item", sql.Char(10), itemCode)
      .query("SELECT COUNT_BIG(*) AS n FROM dbo.Tbl_MenuItems WITH (UPDLOCK, HOLDLOCK) WHERE RTRIM(MenuItmId)=RTRIM(@item)");
    if (Number(itemCheck.recordset[0]?.n) !== 1) throw new RequestError("That item could not be uniquely identified.", 409);

    const allowedResult = await new sql.Request(transaction).query(`
      SELECT RTRIM(TaxVatCode) AS TaxVatCode
      FROM dbo.Tbl_TaxVatDefinitions WITH (HOLDLOCK)
      WHERE RuleType IN ('TAX','CHARGE') AND IsEnabled=1;
    `);
    const allowedCodes = new Set<string>(allowedResult.recordset.map((row: { TaxVatCode: string }) => String(row.TaxVatCode).trim().toUpperCase()));
    if (normalized.some((entry) => !allowedCodes.has(entry.code.toUpperCase()))) throw new RequestError("A selected tax is no longer available.", 409);

    for (const selection of normalized) {
      const request = new sql.Request(transaction)
        .input("loc", sql.Char(10), auth.locCode)
        .input("item", sql.Char(10), itemCode)
        .input("code", sql.Char(10), selection.code)
        .input("enabled", sql.Bit, selection.enabled);
      const existing = await request.query(`
        SELECT COUNT_BIG(*) AS n FROM dbo.Tbl_MenuItemsTax WITH (UPDLOCK, HOLDLOCK)
        WHERE RTRIM(LocCode)=RTRIM(@loc) AND RTRIM(ItemCode)=RTRIM(@item) AND RTRIM(TaxVatCode)=RTRIM(@code);
      `);
      const count = Number(existing.recordset[0]?.n);
      if (count > 1) throw new RequestError("Duplicate tax selections were found for this item. No changes were saved.", 409);
      if (count === 1) {
        await new sql.Request(transaction)
          .input("loc", sql.Char(10), auth.locCode)
          .input("item", sql.Char(10), itemCode)
          .input("code", sql.Char(10), selection.code)
          .input("enabled", sql.Bit, selection.enabled)
          .query(`UPDATE dbo.Tbl_MenuItemsTax SET TaxVatEnable=@enabled WHERE RTRIM(LocCode)=RTRIM(@loc) AND RTRIM(ItemCode)=RTRIM(@item) AND RTRIM(TaxVatCode)=RTRIM(@code);`);
      } else {
        await new sql.Request(transaction)
          .input("loc", sql.Char(10), auth.locCode)
          .input("item", sql.Char(10), itemCode)
          .input("code", sql.Char(10), selection.code)
          .input("enabled", sql.Bit, selection.enabled)
          .query(`INSERT INTO dbo.Tbl_MenuItemsTax (LocCode, ItemCode, TaxVatCode, TaxVatEnable) VALUES (@loc, @item, @code, @enabled);`);
      }
    }

    await transaction.commit(); transaction = null;
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (transaction) try { await transaction.rollback(); } catch { /* rollback best effort */ }
    console.error("Menu item tax selection save failed:", error);
    const status = error instanceof RequestError ? error.status : 500;
    const message = error instanceof RequestError ? error.message : "Unable to save these selections. Please try again.";
    return NextResponse.json({ error: message }, { status });
  }
}
