/*
  Active destination for Tax / Charge / Discount settings.
  Run this script before deploying the matching application.
  It creates dbo.Tbl_TaxVatDefinitions and adds safe defaults only.
  It does not insert sample/system tax, charge, discount, or total records.
  SQL Server 2008 compatible.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Tbl_TaxVatDefinitions (
    TaxVatCode VARCHAR(30) NOT NULL,
    TaxVatName NVARCHAR(100) NOT NULL,
    RuleType VARCHAR(12) NOT NULL,
    RateType VARCHAR(10) NOT NULL CONSTRAINT DF_TaxVatDefinitions_RateType DEFAULT ('NONE'),
    Amount DECIMAL(18,4) NOT NULL CONSTRAINT DF_TaxVatDefinitions_Amount DEFAULT (0),
    Formula NVARCHAR(1000) NOT NULL CONSTRAINT DF_TaxVatDefinitions_Formula DEFAULT (N''),
    IsItemWise BIT NOT NULL CONSTRAINT DF_TaxVatDefinitions_IsItemWise DEFAULT (1),
    ApplyDI BIT NOT NULL CONSTRAINT DF_TaxVatDefinitions_ApplyDI DEFAULT (0),
    ApplyTA BIT NOT NULL CONSTRAINT DF_TaxVatDefinitions_ApplyTA DEFAULT (0),
    ApplyDL BIT NOT NULL CONSTRAINT DF_TaxVatDefinitions_ApplyDL DEFAULT (0),
    ApplyPU BIT NOT NULL CONSTRAINT DF_TaxVatDefinitions_ApplyPU DEFAULT (0),
    CalcOrder INT NOT NULL CONSTRAINT DF_TaxVatDefinitions_CalcOrder DEFAULT (0),
    DisplayOrder INT NOT NULL CONSTRAINT DF_TaxVatDefinitions_DisplayOrder DEFAULT (0),
    IsEnabled BIT NOT NULL CONSTRAINT DF_TaxVatDefinitions_IsEnabled DEFAULT (1),
    UpdatedBy VARCHAR(20) NOT NULL CONSTRAINT DF_TaxVatDefinitions_UpdatedBy DEFAULT (''),
    UpdatedAt DATETIME NOT NULL CONSTRAINT DF_TaxVatDefinitions_UpdatedAt DEFAULT (GETDATE()),
    CONSTRAINT UQ_Tbl_TaxVatDefinitions_TaxVatCode UNIQUE NONCLUSTERED (TaxVatCode)
  );
END;
GO

/* Add safe defaults when the table was created earlier from the supplied DDL. */
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'RateType')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_RateType DEFAULT ('NONE') FOR RateType;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'Amount')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_Amount DEFAULT (0) FOR Amount;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'Formula')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_Formula DEFAULT (N'') FOR Formula;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'IsItemWise')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_IsItemWise DEFAULT (1) FOR IsItemWise;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'ApplyDI')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_ApplyDI DEFAULT (0) FOR ApplyDI;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'ApplyTA')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_ApplyTA DEFAULT (0) FOR ApplyTA;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'ApplyDL')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_ApplyDL DEFAULT (0) FOR ApplyDL;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'ApplyPU')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_ApplyPU DEFAULT (0) FOR ApplyPU;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'CalcOrder')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_CalcOrder DEFAULT (0) FOR CalcOrder;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'DisplayOrder')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_DisplayOrder DEFAULT (0) FOR DisplayOrder;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'IsEnabled')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_IsEnabled DEFAULT (1) FOR IsEnabled;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'UpdatedBy')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_UpdatedBy DEFAULT ('') FOR UpdatedBy;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints dc INNER JOIN sys.columns c ON c.object_id=dc.parent_object_id AND c.column_id=dc.parent_column_id WHERE dc.parent_object_id=OBJECT_ID(N'dbo.Tbl_TaxVatDefinitions') AND c.name=N'UpdatedAt')
  ALTER TABLE dbo.Tbl_TaxVatDefinitions ADD CONSTRAINT DF_TaxVatDefinitions_UpdatedAt DEFAULT (GETDATE()) FOR UpdatedAt;

COMMIT TRANSACTION;
GO

