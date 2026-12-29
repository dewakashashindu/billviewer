# Tax / VAT percentage rate storage update

This update changes **saved storage only**. The existing form and formula builder UI are unchanged.

## Result

- The user continues to enter and see rates in percentage units (for example, `18`).
- On save, a `PERCENT` rate is stored in `dbo.Tbl_TaxVatDefinitions.Amount` as a fraction (`0.18`). Fixed and input amounts are not divided by 100.
- The settings GET response converts the stored fraction back to percentage units so the existing form still displays `18`.
- The POS dynamic calculation loader converts the fraction back to percentage units before evaluating the existing saved formula. Formula contents and formula-builder behavior remain unchanged.
- Existing percentage rows are normalized by the included one-time SQL migration.

## Install / migration

1. Back up the configured application database.
2. Review the current `PERCENT` `Amount` rows in `dbo.Tbl_TaxVatDefinitions`. The migration assumes these were previously saved as whole percentages (e.g. `18` for 18%).
3. Run `sql/Tbl_TaxVatDefinitions_PercentageFraction_Migration.sql` once in that database. It records a migration key and does not divide values again if re-run.
4. Deploy the two TypeScript files to their matching application paths.

## Included files

- `app/api/billing-control/tax-charge-discount/route.ts`
- `lib/posDynamicCalculationSettings.ts`
- `sql/Tbl_TaxVatDefinitions_PercentageFraction_Migration.sql`

## Verification

- TypeScript validation passed.
- ESLint passed for the changed API and calculation-loader files.
- `git diff --check` passed.
- No live database migration or tax calculation was executed in this workspace.
