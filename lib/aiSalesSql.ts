// Guarded execution path for AI-generated sales + inventory SQL.
//
// This is deliberately fail-closed and is only used when the route has
// verified (against SQL Server itself) that the AI_DB login is read-only
// on the approved views. The validator below is defence-in-depth on top of
// that database-enforced boundary — it is NOT a substitute for it.
//
// Rules enforced here:
//  - exactly one statement, starting with SELECT or WITH
//  - no write/DDL/admin/dynamic-SQL constructs, variables or temp tables
//  - FROM/JOIN may reference only the approved views (or CTEs)
//  - every referenced dated view must be filtered on its date column
//    (snapshot views such as the item master are exempt; TOP still applies)
//  - no UNION/INTERSECT/EXCEPT (keeps row-limit enforcement simple)
//  - an outer TOP (<= 200) is required; TOP (50) is injected when missing
export const AI_SQL_VIEWS=['VW_SalesSummery','Vw_SalesDetail','Vw_Sales_PaymentCategories','Vw_VoidBeforeSettlement','Vw_CashInOut','Vw_CatSales','Vw_CreditHistory','Vw_Credit_SettelementHistory','Vw_DailyPerformance','Vw_FastSlowItemMovement','Vw_HourlySales','Vw_OpenTables','Vw_RowItemMaster','Vw_StockMovement','Vw_GRNDetails','Vw_PODetails','Vw_SRNDetails','Vw_DamageDetails','Vw_Reconcilliation','Vw_Recipies','Vw_RecipiesSemiFinishedprod','Vw_TransferNoteDetail','Vw_IssueNoteDetail','Vw_UnitConversion'] as const;
// Date column that must appear in the query when the view is referenced.
// Views not listed here are snapshots (item master, recipes, conversions, hourly/fast-slow summaries)
// and need no date filter; the outer TOP still bounds the result.
const viewDates:Record<string,string[]>={vw_salessummery:['txndate'],vw_salesdetail:['txndate'],vw_sales_paymentcategories:['txndate'],vw_voidbeforesettlement:['txndate'],vw_cashinout:['txndate'],vw_catsales:['txndate'],vw_credithistory:['txndate'],vw_credit_settelementhistory:['txndate'],vw_dailyperformance:['txndate'],vw_opentables:['txndate'],vw_stockmovement:['txndate'],vw_grndetails:['grndate'],vw_podetails:['podate'],vw_srndetails:['srndate'],vw_damagedetails:['txndate'],vw_reconcilliation:['recdate'],vw_transfernotedetail:['tradate'],vw_issuenotedetail:['indate']};
const allowed=new Set(AI_SQL_VIEWS.map(v=>v.toLowerCase()));
const banned=new Set(['insert','update','delete','merge','drop','alter','create','truncate','exec','execute','grant','revoke','deny','into','openrowset','opendatasource','bulk','dbcc','shutdown','backup','restore','waitfor','declare','cursor','use','set','print','raiserror','throw','begin','commit','rollback','transaction','save','kill','updlock','tablock','tablockx','union','intersect','except']);
type Tok={kind:'word'|'ident'|'string'|'number'|'punct';lower:string;start:number;end:number;depth:number};
function tokenize(sql:string):Tok[]|null{
 const toks:Tok[]=[];let depth=0;let i=0;
 const push=(kind:Tok['kind'],lower:string,start:number,end:number)=>{const t:Tok={kind,lower,start,end,depth};if(lower===')')t.depth=--depth;else if(lower==='(')depth++;toks.push(t)};
 while(i<sql.length){
  const c=sql[i];
  if(/\s/.test(c)){i++;continue}
  if(c==='-'&&sql[i+1]==='-')return null;
  if(c==='/'&&sql[i+1]==='*')return null;
  if(c==="'"){let j=i+1;while(j<sql.length){if(sql[j]==="'"){if(sql[j+1]==="'"){j+=2;continue}break}j++}if(j>=sql.length)return null;push('string','',i,j+1);i=j+1;continue}
  if(c==='['){let j=i+1;while(j<sql.length&&sql[j]!==']')j++;if(j>=sql.length)return null;push('ident',sql.slice(i+1,j).toLowerCase(),i,j+1);i=j+1;continue}
  if(c==='"'){let j=i+1;while(j<sql.length&&sql[j]!=='"')j++;if(j>=sql.length)return null;push('ident',sql.slice(i+1,j).toLowerCase(),i,j+1);i=j+1;continue}
  if(/[A-Za-z_]/.test(c)){let j=i;while(j<sql.length&&/[A-Za-z0-9_]/.test(sql[j]))j++;push('word',sql.slice(i,j).toLowerCase(),i,j);i=j;continue}
  if(/[0-9]/.test(c)){let j=i;while(j<sql.length&&/[0-9.]/.test(sql[j]))j++;push('number',sql.slice(i,j),i,j);i=j;continue}
  push('punct',c,i,i+1);i++;
 }
 return toks;
}
export function validateAiSql(input:unknown):string|null{
 if(typeof input!=='string')return null;
 let text=input.trim();
 if(text.startsWith('```'))text=text.replace(/^```[a-zA-Z]*\s*/,'').replace(/```\s*$/,'').trim();
 if(text.length<10||text.length>4000)return null;
 const toks=tokenize(text);if(!toks||!toks.length)return null;
 // One statement only; a single trailing semicolon is stripped.
 const semis=toks.filter(t=>t.lower===';');
 if(semis.length>1||(semis.length===1&&semis[0]!==toks[toks.length-1]))return null;
 const body=semis.length?text.slice(0,semis[0].start).trimEnd():text;
 const bt=semis.length?toks.slice(0,-1):toks;
 if(!bt.length)return null;
 if(bt[0].lower!=='select'&&bt[0].lower!=='with')return null;
 for(const t of bt){
  if(t.kind==='word'&&(banned.has(t.lower)||t.lower.startsWith('xp_')||t.lower.startsWith('sp_')))return null;
  if(t.lower==='@'||t.lower==='#')return null;
 }
 // CTE names defined before the main (last depth-0) SELECT.
 const selectIdxs=bt.map((t,i)=>({t,i})).filter(x=>x.t.kind==='word'&&x.t.lower==='select'&&x.t.depth===0);
 if(!selectIdxs.length)return null;
 const mainIdx=selectIdxs[selectIdxs.length-1].i;
 const ctes=new Set<string>();
 if(bt[0].lower==='with'){
  for(let i=1;i<mainIdx;i++){
   const t=bt[i];if(t.kind!=='word'&&t.kind!=='ident')continue;
   if(bt[i+1]?.lower==='as'&&bt[i+2]?.lower==='(')ctes.add(t.lower);
   else if(bt[i+1]?.lower==='('){let d=0,j=i+1;for(;j<bt.length;j++){if(bt[j].lower==='(')d++;else if(bt[j].lower===')'){d--;if(!d)break}}if(bt[j+1]?.lower==='as'&&bt[j+2]?.lower==='(')ctes.add(t.lower)}
  }
 }
 // Every FROM/JOIN target must be an approved view or a CTE.
 let viewRefs=0;const refs:string[]=[];
 for(let i=0;i<bt.length;i++){
  if(bt[i].kind!=='word'||(bt[i].lower!=='from'&&bt[i].lower!=='join'))continue;
  const n=bt[i+1];if(!n||n.lower==='(')continue;
  if(n.kind!=='word'&&n.kind!=='ident')return null;
  const parts=[n.lower];let j=i+1;
  while(bt[j+1]?.lower==='.'&&(bt[j+2]?.kind==='word'||bt[j+2]?.kind==='ident')){parts.push(bt[j+2].lower);j+=2}
  const name=parts[parts.length-1];
  if(ctes.has(name))continue;
  if(!allowed.has(name))return null;
  viewRefs++;refs.push(name);
 }
 // Each referenced dated view must actually be filtered on its date column.
 for(const name of refs){const dates=viewDates[name];if(dates&&!dates.some(d=>bt.some(t=>t.kind==='word'&&t.lower===d)))return null;}
 if(!viewRefs)return null;
 // Outer TOP: validate when present, inject TOP (50) when missing.
 let j=mainIdx+1;
 if(bt[j]?.lower==='distinct'||bt[j]?.lower==='all')j++;
 if(bt[j]?.lower==='top'){
  let n:number|null=null;const a=bt[j+1];
  if(a?.lower==='('&&bt[j+2]?.kind==='number'&&bt[j+3]?.lower===')')n=Number(bt[j+2].lower);
  else if(a?.kind==='number')n=Number(a.lower);
  if(n===null||!Number.isInteger(n)||n<1||n>200)return null;
  const after=bt[j+1]?.lower==='('?bt[j+4]:bt[j+2];
  if(after?.lower==='percent')return null;
  return body;
 }
 const insertAt=bt[j-1].end;
 return body.slice(0,insertAt)+' TOP (50)'+body.slice(insertAt);
}
const SCHEMA_PACKS = {
  sales: `SALES & PERFORMANCE VIEWS (dbo.<name>):
- dbo.Vw_DailyPerformance (FAST daily KPIs): LocCode, LocDes, TxnDate, SalesVolume, TaxVolume, SalesWOT, TAVolume, DIVolume, DLVolume, PUVolume, LocalPax, ForPax, DiscountVolume, VoidBefTenderring, BillCount, SpendingPerBill, SpendingPerPax, AvgPaxPerBill, MGFoodSales, MGBeverageSales, MGSigarSAles, MGOtherSales.
- dbo.VW_SalesSummery (bill-level): LocCode, LocDes, BillNo, Txndate, TxnTime, Gross, DisPre, DisVal, GrossAfterDis, SerChg, OtherSerChg, VAT, OtherVAT, TDL, PackChg, DelChg, NetTotal, SalesWOTAX, NOPax, BillType, OrderMode, CasherID, UserName, StewID, Steward, TableNo, DoNotShowInSales.
- dbo.Vw_SalesDetail (item-level; do NOT sum bill NetTotal here): LocCode, LocDes, BillNo, SubItmId, MenuItmDes, Qty, SalesPrice, TotalItmPrice, CostPrice, Txndate, TxnTime, BillType, OrderMode, UserName, Steward, Category, NOPax, DoNotShowInSales.
- dbo.Vw_CatSales (category-level item sales): LocCode, LocDes, SubItmId, MenuItmDes, Qty, SalesPrice, TotalItmPrice, NetTotal, L1DES, L2DES, L3DES, BillNo, Txndate, OrderMode, BillType, Steward, UserName, DoNotShowInSales.
- dbo.Vw_HourlySales (snapshot, no date): ListingOrder, Range, NOSales, SalesAmt, LocCode, LocDes.
- dbo.Vw_FastSlowItemMovement (snapshot, no date): LocCode, LocDes, ItemCode, MenuItmDes, Qty.
- dbo.Vw_OpenTables (live open tables): TableNo, UserName, ItemDes, Qty, SalesPrice, OrderMode, TxnDate, TxnTime, NOPax, CANCEL.
- dbo.Vw_VoidBeforeSettlement: LOCCODE, TxnDate, TxnTime, ItemDes, Qty, SalesPrice, VOIDTYPE, VOIDREMARKS, CASHERNAME, AuthorizedUserName, OrderMode, BillNo.`,

  finance: `PAYMENTS, CASH & CREDIT VIEWS (dbo.<name>):
- dbo.Vw_Sales_PaymentCategories: LocCode, LocDes, PayCode, PayDes, Cash, CreditCard, CREDIT, Voucher, ActAmt, TenderedAmt, CasherID, UserName, Txndate.
- dbo.Vw_CashInOut: locCode, LocDes, TxnID, UserName, TxnAmount, TxnTYpe, TxnDate, TxnTime, TxnRmks.
- dbo.Vw_CreditHistory: LocCode, LocDes, CusID, CusName, BillNo, TxnType, TxnDate, PrevAmt, TxnAmt, FinalAmt, PaidAmount, ToBePaid, solddate, RegTel.
- dbo.Vw_Credit_SettelementHistory: LOCCODE, CUSID, BILLNO, TXNTYPE, TXNDATE, PREVAMT, TXNAMT, FINALAMT, USERID.`,

  inventory: `INVENTORY & PURCHASING VIEWS (dbo.<name>):
- dbo.Vw_RowItemMaster (snapshot, no date): LocCode, LocDes, RowItemCode, RowItmDes, UnitDes, RowCost, ROL, ROQ, MinQty, MaxQty, StkBal, CatDes, SupName, Enable.
- dbo.Vw_StockMovement: LocCode, LocDes, RowItemCode, RowItmDes, TxnType (GRN/DM/SR/RC), TxnDate, PreQty, TxnQty, LastQty, UserName, Remarks, AddDeduct.
- dbo.Vw_GRNDetails: LocCode, LocDes, GRNNO, GRNDate, SupID, SupName, ItemCode, RowItmDes, UnitDes, GRNQty, FreeQty, CostPrice, ItemValue, Confirmed (never SUM NetTotal; use ItemValue).
- dbo.Vw_PODetails: LocCode, LocDes, PONO, PODate, SupID, SupName, ItemCode, RowItmDes, UnitDes, POQty, GRNedQTY, CostPrice, ItemValue, Confirmed.
- dbo.Vw_SRNDetails: LocCode, LocDes, SRNNo, SRNDate, SupID, SupName, ItemCode, RowItmDes, SRNQty, ItemValue, Confirmed.
- dbo.Vw_DamageDetails: LocCode, LocDes, DamNo, TxnDate, ItemCode, RowItmDes, DmgQty, CostPrice, ItemValue, UserName, Confirmed.
- dbo.Vw_Reconcilliation: LocCode, LocDes, RecNo, RecDate, ItemCode, RowItmDes, SysQty, RecQty, CostPrice, Confirmed.
- dbo.Vw_TransferNoteDetail: FromLocCode, LocDes, ToLoc, ToLocDes, TranNo, TraDate, ItemCode, RowItmDes, TRQTy, TranQty, ItemValue, Confirmed.
- dbo.Vw_IssueNoteDetail: FromLocCode, LocDes, ToLoc, ToLocDes, INNO, INDate, ItemCode, RowItmDes, UnitDes, IRQty, INQty, CostPrice, ItemValue, Confirmed.`,

  recipes: `RECIPES & UNITS VIEWS (dbo.<name>, snapshots):
- dbo.Vw_Recipies: LocCode, LocDes, MenuItmID, MenuItmDes, RowItemCode, RowItmDes, Qty (sub-unit), UnitID, MasterUnitID, Units (master qty = Qty/Units), SalesPrice, CostPrice, RowCost.
- dbo.Vw_RecipiesSemiFinishedprod: LocCode, MenuItmID, MenuItmDes, RowItemCode, RowItmDes, SubUnitID, Qty, MasterUnitID, Units.
- dbo.Vw_UnitConversion: MasterUnitID, UnitDes, SubUnitID, SubUnitDes, Units, Enable.`,
};

function selectSchemaPacks(question?: string): string {
  if (!question) {
    return [SCHEMA_PACKS.sales, SCHEMA_PACKS.finance, SCHEMA_PACKS.inventory, SCHEMA_PACKS.recipes].join('\n');
  }
  const q = question.toLowerCase();
  const wantsSales = /sale|bill|revenue|pax|steward|cashier|table|void|discount|tax|vat|hour|fast|slow|category|menu|performance|food|beverage|dine|takeaway|delivery|compare|trend|month|week|today|yesterday/.test(q);
  const wantsFinance = /pay|cash|card|credit|settlement|voucher|in\s*out|tender|balance|due|receivable/.test(q);
  const wantsInv = /stock|inventory|grn|po\b|purchase|supplier|srn|return|damage|wastage|recon|transfer|issue|movement|rol|roq|raw|cost/.test(q);
  const wantsRecipe = /recipe|ingredient|semi|unit|conversion|food\s*cost|margin|profit/.test(q);

  const packs: string[] = [];
  if (wantsSales) packs.push(SCHEMA_PACKS.sales);
  if (wantsFinance) packs.push(SCHEMA_PACKS.finance);
  if (wantsInv) packs.push(SCHEMA_PACKS.inventory);
  if (wantsRecipe) packs.push(SCHEMA_PACKS.recipes);

  // Fallback: if nothing matched, include sales + finance + inventory
  if (!packs.length) {
    return [SCHEMA_PACKS.sales, SCHEMA_PACKS.finance, SCHEMA_PACKS.inventory].join('\n');
  }
  return packs.join('\n');
}

export function aiSqlSystemPrompt(today:string, question?:string){
 const schemaText = selectSchemaPacks(question);
 return `You write ONE read-only Microsoft SQL Server SELECT query for a restaurant sales, finance, or inventory question. Return only a JSON object: {"sql":"..."} or {"unsupported":true} when no part of the question maps to the views below. Today is ${today} (Asia/Colombo).
${schemaText}
RULES:
- Single SELECT statement (CTEs allowed). Never reference tables, only the listed dbo.<view> names.
- Prefer dbo.Vw_DailyPerformance for daily sales/pax/discount/void/channel comparisons (much faster & compact).
- For VW_SalesSummery, Vw_SalesDetail, and Vw_CatSales always add: ISNULL(LTRIM(RTRIM(DoNotShowInSales)),'0')<>'1' AND ISNULL(LTRIM(RTRIM(BillType)),'')<>'CM'.
- Always filter every dated view on its date column (Txndate, TxnDate, GRNDate, PODate, SRNDate, RecDate, TraDate, INDate). Use style-23 date literals like '2026-11-01' and < DATEADD(day,1,'YYYY-MM-DD') for inclusive end dates.
- DATE RULE: If the user specifies a year (e.g. "November 2026"), ALWAYS use that exact year. If no year is specified, use the most recent occurrence of that month on or before ${today}.
- PARTIAL DATA RULE: NEVER return {"unsupported":true} if related sales, category, finance, or inventory data exists in the approved views. If a single requested metric (e.g. Profit or Cost) is not in one view, query another approved view (like Vw_SalesDetail or Vw_Recipies) or still return the available metrics and explain what is missing in a note.
- Document views (GRN, PO, SRN, Damage, Reconcilliation, Transfer, Issue): filter confirmed documents with UPPER(RTRIM(Confirmed))='Y'.
- RTRIM location and item codes. Main location '01' includes sub-locations: LocCode='01' OR LocCode LIKE '01[_]%'.
- Use TOP (at most 200) on the outer SELECT and clear English column aliases. Aggregate in SQL (SUM/COUNT/GROUP BY) instead of returning raw bill rows.
- Put raw SQL in the sql field only; no markdown fences. If previousSql and problem are provided, fix the query.`;
}
