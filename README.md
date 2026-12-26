# Tax/VAT definition storage patch

This patch updates the Tax, Charges and Discount screen to use **`dbo.Tbl_TaxVatDefinitions`** as its active storage destination. The screen and API do not write to `dbo.Tbl_BillCalcRule`.

## What is included

- Fixed system records: `SV` (Sum of sales value), `LID` (Line item discount), `BWD` (Bill-wise discount), `CUD` (Customer discount), and `NT` (Net Total).
- Gross and discount rows expose only their enabled switches. Their names/codes and other configuration remain database-managed.
- Tax/charge rows support name, unique code, type, rate type/value, formula, item-wise setting, mode switches, order and enabled state. New tax/charge rows default to `IsItemWise = 1` and enabled.
- Net Total has a fixed code/name/enabled state; only its formula is editable in the screen.
- Save-time validation rejects duplicate tax/charge orders and duplicate/reserved codes before writing. It reports which rules share the order.
- Saves use a transaction and update only fields owned by the screen. They do not truncate or recreate the table.
- The SQL script creates the supplied table if needed, adds safe defaults for `NOT NULL` fields, seeds the fixed rows, copies existing legacy settings into the new table when available, and seeds missing standard tax/charge defaults. It only reads the legacy table; it does not write to it.
- Formula data uses `SV`, `LID`, `BWD`, and `CUD` references; `AFTER_DISCOUNT` remains a computed formula component, not an extra stored system row. Formula-builder rate labels remain rule-specific while the stored rate token stays `[RATE]`.

## Files

- `components/TaxChargeDiscountSetup.tsx`
- `app/api/billing-control/tax-charge-discount/route.ts`
- `app/(main)/billing-control/tax-charge-discount/tax-charge-discount.css`
- `lib/billCalculationRules.ts`
- `sql/Tbl_TaxVatDefinitions.sql`

## Apply

1. Back up the database and the matching project files.
2. Copy the files in this archive into the existing project root, retaining the relative paths.
3. Run **`sql/Tbl_TaxVatDefinitions.sql`** in a test/backed-up SQL Server database before deploying the app. This is the script for the new active destination. It seeds fixed rows only when missing and will preserve existing rows/manual settings in the target table.
4. Deploy/restart the Next.js application. Confirm GET loads definitions from `Tbl_TaxVatDefinitions`, change enabled/formula/rule values, save, and verify the target rows.

## Verification / limitations

- `npx tsc --noEmit` passed after the application changes.
- Static checks confirmed all explicit SQL seed `VALUES` rows match the 16-column target shape and the active API contains no inserts/deletes against `Tbl_BillCalcRule`.
- The SQL script has not been executed against a live SQL Server from this workspace. Validate the migration and legacy copy behavior in a test database first.
