"use server";

import sql from "mssql";
import { actionError, requireSession } from "@/lib/actionAuth";
import { getPool, isDbConfigured } from "@/lib/db";
import { requireWebPermission, requireWebLocation } from "@/lib/webAuthorization";

export type PosReprintBillRow = {
  refNo: string;
  birthNo: string;
  billNo: string;
  locationCode: string;
  itemCode: string;
  itemDescription: string;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
  userName: string;
  tableNo: string;
  gross: number | null;
  discountValue: number | null;
  discountPercent: number | null;
  grossAfterDiscount: number | null;
  serviceCharge: number | null;
  otherServiceCharge: number | null;
  packCharge: number | null;
  tdl: number | null;
  vat: number | null;
  otherVat: number | null;
  deliveryCharge: number | null;
  netTotal: number | null;
  txnDate: string;
  billType: string;
};

export type PosReprintBillData = { billNo: string; locationCode: string; rows: PosReprintBillRow[] };

export type PosReprintBillResult = {
  success: boolean;
  data?: PosReprintBillData;
  error?: string;
};

/** Read a bill's existing detail rows for the POS Reprint screen. No write/print operation. */
export async function getPosReprintBillAction(inputBillNo: string): Promise<PosReprintBillResult> {
  try {
    const session = await requireSession();
    const access = await requireWebPermission(session, "pos:VIEW");
    if (!isDbConfigured()) return { success: false, error: "POS database is not configured." };

    const billNo = String(inputBillNo ?? "").trim();
    if (!billNo || billNo.length > 100 || /[\x00-\x1f]/.test(billNo)) {
      return { success: false, error: "Enter a valid bill number." };
    }
    const locationCode = requireWebLocation(access, access.defaultLocation);
    const viewName = process.env.SLIP_TRACE_VIEW || "Vw_SlipPrintDetails";
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(viewName)) {
      console.error("Configured POS slip detail view name is invalid.");
      return { success: false, error: "Bill details are not available. Please contact your administrator." };
    }

    const pool = await getPool();
    const result = await pool.request()
      .input("bill", sql.VarChar(100), billNo)
      .input("loc", sql.VarChar(20), locationCode)
      .query(`
        SELECT RefNo, BIRTHNO, BillNo, LocCode, ItemCode, MenuItmDes, Qty, UnitPrice, Amount,
          UserName, TableNo, Gross, DisVal, DisPre, GRossAFDis, SerChg, OtherServChg, PackChg,
          TDL, VAT, OtherVAT, DeleveryChg, NetTotal,
          CONVERT(varchar(10), TxnDate, 23) AS TxnDate, BillType
        FROM dbo.[${viewName}] WITH (NOLOCK)
        WHERE LTRIM(RTRIM(BillNo)) = @bill AND LTRIM(RTRIM(LocCode)) = @loc
        ORDER BY BIRTHNO, RefNo, ItemCode;
      `);

    const numberOrNull = (value: unknown): number | null => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
    const text = (value: unknown) => String(value ?? "").trim();
    const rows: PosReprintBillRow[] = result.recordset.map((row) => ({
      refNo: text(row.RefNo),
      birthNo: text(row.BIRTHNO),
      billNo: text(row.BillNo),
      locationCode: text(row.LocCode),
      itemCode: text(row.ItemCode),
      itemDescription: text(row.MenuItmDes),
      quantity: numberOrNull(row.Qty),
      unitPrice: numberOrNull(row.UnitPrice),
      amount: numberOrNull(row.Amount),
      userName: text(row.UserName),
      tableNo: text(row.TableNo),
      gross: numberOrNull(row.Gross),
      discountValue: numberOrNull(row.DisVal),
      discountPercent: numberOrNull(row.DisPre),
      grossAfterDiscount: numberOrNull(row.GRossAFDis),
      serviceCharge: numberOrNull(row.SerChg),
      otherServiceCharge: numberOrNull(row.OtherServChg),
      packCharge: numberOrNull(row.PackChg),
      tdl: numberOrNull(row.TDL),
      vat: numberOrNull(row.VAT),
      otherVat: numberOrNull(row.OtherVAT),
      deliveryCharge: numberOrNull(row.DeleveryChg),
      netTotal: numberOrNull(row.NetTotal),
      txnDate: text(row.TxnDate),
      billType: text(row.BillType),
    }));
    return { success: true, data: { billNo, locationCode, rows } };
  } catch (error) {
    console.error("POS Reprint bill lookup failed:", error);
    const safe = actionError(error, "Unable to retrieve this bill.");
    return { success: false, error: safe.error || "Unable to retrieve this bill." };
  }
}
