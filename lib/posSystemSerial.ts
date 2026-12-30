import sql from "mssql";

/** Allocate the next location-specific POS system serial inside the caller's transaction.
 * Uses SQL Server 2008-compatible statements; the held update lock protects the read/increment.
 */
export async function allocatePosSystemSerial(tx: sql.Transaction, locCode: string): Promise<number> {
  const currentResult = await tx.request()
    .input("loc", sql.Char(10), locCode)
    .query(`SELECT TOP (2) SerialNo
      FROM dbo.Tbl_TxnSerial WITH (UPDLOCK, HOLDLOCK)
      WHERE LTRIM(RTRIM(LocCode)) = LTRIM(RTRIM(@loc));`);
  if (currentResult.recordset.length !== 1) throw new Error("POS system serial row is missing or duplicated for this location.");
  const current = Number(currentResult.recordset[0]?.SerialNo);
  if (!Number.isSafeInteger(current) || current < 0 || current >= Number.MAX_SAFE_INTEGER) {
    throw new Error("POS system serial counter is invalid.");
  }
  const next = current + 1;
  const updated = await tx.request()
    .input("loc", sql.Char(10), locCode)
    .input("current", sql.Float, current)
    .input("next", sql.Float, next)
    .query(`UPDATE dbo.Tbl_TxnSerial SET SerialNo=@next
      WHERE LTRIM(RTRIM(LocCode)) = LTRIM(RTRIM(@loc)) AND SerialNo=@current;`);
  if (updated.rowsAffected[0] !== 1) throw new Error("POS system serial counter could not be updated.");
  return next;
}
