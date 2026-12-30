POS settlement: tax/charge rows + line-item discount fields + remove Input rate type

DEPLOY ORDER
1. Back up the database.
2. Run sql/Tbl_BillPayTaxVat_and_BillDetailsDiscount.sql against the target DB.
3. Copy the included files into their matching relative paths.
4. Build/deploy the application.

Changes:
- Every enabled/applicable non-zero dynamic Tax or Charge rule is written as a
  separate dbo.Tbl_BillPayTaxVat row inside the existing settlement transaction.
  TaxVatRate stores the configured rate/amount; TaxVatAmount stores the bill's
  calculated amount; TxnDate is copied from that bill's Tbl_BillHeader Txndate.
- Bill Details stores LineItemDisPer, LineItemDisAmt, DiscountRmk. Item discount
  amount is separate from any bill-level discount; default values for old/new
  rows are 0, 0, and one space as requested.
- Tax & Charges Setup exposes Percentage and Amount only. Existing legacy INPUT
  settings are displayed as Amount; saving them writes the FIXED rate type.
- Any database failure in the additional inserts still rolls back the complete
  bill settlement and HoldUps deletion.

Validation: `npx tsc --noEmit` passed; `git diff --check` passed. ESLint did not
finish within the available timeout. No live SQL Server test was performed.

Schema limit note: Tbl_BillPayTaxVat uses BillNo CHAR(10) and TaxVatCode CHAR(10)
as specified. The server returns a clear error and rolls back if an applicable
bill number or tax/charge code exceeds those lengths.
