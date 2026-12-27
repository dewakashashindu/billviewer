# Billing Control → Reference → Menu Item Setup

## Install
Copy the files into the same relative paths in the Next.js project. Apply `AppShell.integration.patch` to add the navigation link and route permission. The screen is guarded by the same `void-approval:VIEW` permission already used by the Billing Control reference screen, The navigation link is not filtered by an extra path permission; the page and API still enforce `void-approval:VIEW`.

## Runtime behavior
- Read-only screen. It queries SQL Server through the existing server-side `mssql` pool and does not write menu data.
- No SQL DDL, migrations, schema changes, inserts, updates, or deletes are included.
- Menu rows: `dbo.Tbl_MenuItems`; combo lookup: `dbo.Tbl_ComboTypes`; taxes/charges: `dbo.Tbl_TaxVatDefinitions`.
- The query uses only the supplied column spellings (including `SepecialSellingPrice` and `REvisedpriceApply`).
- Per-item tax/charge checkboxes are deliberately disabled: no item-to-tax-definition relationship table/key was supplied, so assigning/persisting them would be unsafe.
- The `ExclSerChg` field is intentionally not displayed.

## Not verified
No live SQL Server credentials were provided, so actual table availability/permissions and live result values have not been verified. The project TypeScript check and lint on the new route/page/component passed. `npm run build` is blocked by an existing unrelated dependency resolution error for `@react-pdf/renderer` → nested `pdfkit.browser.js` in `app/bill/page.tsx`.
