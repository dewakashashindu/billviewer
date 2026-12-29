/*
  One-time normalization for dbo.Tbl_TaxVatDefinitions.
  Before: PERCENT Amount stored as whole percent (18 means 18%).
  After:  PERCENT Amount stored as a fraction (0.18 means 18%).

  Run in the application's configured database after taking a backup and
  reviewing the existing PERCENT values. This migration is ledger-protected
  and will not divide the rows again if re-run.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions', N'U') IS NULL
BEGIN
  RAISERROR('dbo.Tbl_TaxVatDefinitions was not found in the current database.', 16, 1);
  RETURN;
END;

IF OBJECT_ID(N'dbo.Tbl_TaxVatRateMigrations', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Tbl_TaxVatRateMigrations (
    MigrationKey VARCHAR(100) NOT NULL CONSTRAINT PK_Tbl_TaxVatRateMigrations PRIMARY KEY,
    RowsConverted INT NOT NULL,
    AppliedAt DATETIME NOT NULL CONSTRAINT DF_Tbl_TaxVatRateMigrations_AppliedAt DEFAULT (GETDATE())
  );
END;

BEGIN TRANSACTION;

IF NOT EXISTS (
  SELECT 1 FROM dbo.Tbl_TaxVatRateMigrations WITH (UPDLOCK, HOLDLOCK)
  WHERE MigrationKey = 'PERCENT_AMOUNT_TO_FRACTION_V1'
)
BEGIN
  UPDATE dbo.Tbl_TaxVatDefinitions
  SET Amount = Amount / 100.0
  WHERE UPPER(LTRIM(RTRIM(RateType))) = 'PERCENT'
    AND UPPER(LTRIM(RTRIM(RuleType))) IN ('TAX', 'CHARGE');

  DECLARE @RowsConverted INT = @@ROWCOUNT;
  INSERT INTO dbo.Tbl_TaxVatRateMigrations (MigrationKey, RowsConverted)
  VALUES ('PERCENT_AMOUNT_TO_FRACTION_V1', @RowsConverted);
END;

COMMIT TRANSACTION;

SELECT MigrationKey, RowsConverted, AppliedAt
FROM dbo.Tbl_TaxVatRateMigrations
WHERE MigrationKey = 'PERCENT_AMOUNT_TO_FRACTION_V1';

SELECT TaxVatCode, TaxVatName, RateType, Amount
FROM dbo.Tbl_TaxVatDefinitions
WHERE UPPER(LTRIM(RTRIM(RateType))) = 'PERCENT'
  AND UPPER(LTRIM(RTRIM(RuleType))) IN ('TAX', 'CHARGE')
ORDER BY CalcOrder, TaxVatCode;
