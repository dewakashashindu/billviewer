/*
  Active destination for Tax / Charge / Discount settings.
  Run this script before deploying the matching application.
  It creates dbo.Tbl_TaxVatDefinitions, adds non-invasive column defaults,
  seeds the fixed system rows, copies legacy definitions forward when present,
  and seeds any missing standard tax/charge rows. It never writes to the legacy table.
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

SET XACT_ABORT ON;
BEGIN TRANSACTION;

/* Transfer legacy values into the new destination only when each target code is absent. */
IF OBJECT_ID(N'dbo.Tbl_BillCalcRule', N'U') IS NOT NULL
BEGIN
  EXEC sp_executesql N'
    INSERT INTO dbo.Tbl_TaxVatDefinitions
      (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
    SELECT CASE s.RuleCode WHEN ''GROSS'' THEN ''SV'' WHEN ''LINE_ITEM_DISCOUNT'' THEN ''LID'' WHEN ''BILL_DISCOUNT'' THEN ''BWD'' WHEN ''CUSTOMER_DISCOUNT'' THEN ''CUD'' WHEN ''NET_TOTAL'' THEN ''NT'' ELSE s.RuleCode END,
           CASE s.RuleCode WHEN ''GROSS'' THEN ''Sum of sales value'' WHEN ''LINE_ITEM_DISCOUNT'' THEN ''Line item discount'' WHEN ''BILL_DISCOUNT'' THEN ''Bill-wise discount'' WHEN ''CUSTOMER_DISCOUNT'' THEN ''Customer discount'' WHEN ''NET_TOTAL'' THEN ''Net Total'' ELSE s.DisplayName END,
           CASE WHEN s.RuleCode IN (''GROSS'',''AFTER_DISCOUNT'') THEN ''BASE'' WHEN s.RuleCode IN (''LINE_ITEM_DISCOUNT'',''BILL_DISCOUNT'',''CUSTOMER_DISCOUNT'') THEN ''DISCOUNT'' WHEN s.RuleCode=''NET_TOTAL'' THEN ''TOTAL'' ELSE s.RuleType END,
           CASE WHEN s.RuleCode IN (''GROSS'',''AFTER_DISCOUNT'',''LINE_ITEM_DISCOUNT'',''BILL_DISCOUNT'',''CUSTOMER_DISCOUNT'',''NET_TOTAL'') THEN ''NONE'' ELSE s.RateType END,
           CASE WHEN s.RuleCode IN (''GROSS'',''AFTER_DISCOUNT'',''LINE_ITEM_DISCOUNT'',''BILL_DISCOUNT'',''CUSTOMER_DISCOUNT'',''NET_TOTAL'') THEN 0 ELSE s.Amount END,
           CASE WHEN s.RuleCode=''NET_TOTAL'' THEN REPLACE(REPLACE(REPLACE(REPLACE(ISNULL(NULLIF(s.Formula,N''''),N''[AFTER_DISCOUNT]+[SC]+[TDL]+[OVAT]+[VAT]+[DELIVERY]''),''[GROSS]'',''[SV]''),''[LINE_ITEM_DISCOUNT]'',''[LID]''),''[BILL_DISCOUNT]'',''[BWD]''),''[CUSTOMER_DISCOUNT]'',''[CUD]'') ELSE N'''' END,
           1,1,1,1,1,
           CASE WHEN s.RuleCode=''NET_TOTAL'' THEN 9999 WHEN s.RuleCode IN (''GROSS'',''AFTER_DISCOUNT'',''LINE_ITEM_DISCOUNT'',''BILL_DISCOUNT'',''CUSTOMER_DISCOUNT'') THEN 0 ELSE s.CalcOrder END,
           CASE WHEN s.RuleCode=''NET_TOTAL'' THEN 9999 WHEN s.RuleCode IN (''GROSS'',''AFTER_DISCOUNT'',''LINE_ITEM_DISCOUNT'',''BILL_DISCOUNT'',''CUSTOMER_DISCOUNT'') THEN 0 ELSE s.DisplayOrder END,
           CASE WHEN s.RuleCode=''NET_TOTAL'' THEN 1 ELSE s.IsEnabled END,
           '''',GETDATE()
    FROM dbo.Tbl_BillCalcRule s
    WHERE s.RuleCode IN (''GROSS'',''LINE_ITEM_DISCOUNT'',''BILL_DISCOUNT'',''CUSTOMER_DISCOUNT'',''NET_TOTAL'')
      AND NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions t WHERE t.TaxVatCode=CASE s.RuleCode WHEN ''GROSS'' THEN ''SV'' WHEN ''LINE_ITEM_DISCOUNT'' THEN ''LID'' WHEN ''BILL_DISCOUNT'' THEN ''BWD'' WHEN ''CUSTOMER_DISCOUNT'' THEN ''CUD'' WHEN ''NET_TOTAL'' THEN ''NT'' END);

    ;WITH OldRules AS (
      SELECT s.RuleCode,s.DisplayName,s.RuleType,s.RateType,s.Amount,s.Formula,s.ApplyDI,s.ApplyTA,s.ApplyDL,s.ApplyPU,s.IsEnabled,
             ROW_NUMBER() OVER (ORDER BY s.CalcOrder,s.DisplayOrder,s.RuleID) AS NewOrder
      FROM dbo.Tbl_BillCalcRule s WHERE s.GroupCode=''RULE'' AND s.RuleType IN (''TAX'',''CHARGE'')
    )
    INSERT INTO dbo.Tbl_TaxVatDefinitions
      (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
    SELECT s.RuleCode,s.DisplayName,s.RuleType,s.RateType,s.Amount,
           REPLACE(REPLACE(REPLACE(REPLACE(ISNULL(s.Formula,N''''),''[GROSS]'',''[SV]''),''[LINE_ITEM_DISCOUNT]'',''[LID]''),''[BILL_DISCOUNT]'',''[BWD]''),''[CUSTOMER_DISCOUNT]'',''[CUD]''),
           1,s.ApplyDI,s.ApplyTA,s.ApplyDL,s.ApplyPU,s.NewOrder,s.NewOrder,s.IsEnabled,'''',GETDATE()
    FROM OldRules s
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions t WHERE t.TaxVatCode=s.RuleCode);
  ';
END;

/* Fixed default rows. Existing rows, including manual edits, are never overwritten. */
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='SV')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  VALUES ('SV','Sum of sales value','BASE','NONE',0,N'',1,1,1,1,1,0,0,1,'',GETDATE());
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='LID')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  VALUES ('LID','Line item discount','DISCOUNT','NONE',0,N'',1,1,1,1,1,0,0,1,'',GETDATE());
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='BWD')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  VALUES ('BWD','Bill-wise discount','DISCOUNT','NONE',0,N'',1,1,1,1,1,0,0,1,'',GETDATE());
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='CUD')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  VALUES ('CUD','Customer discount','DISCOUNT','NONE',0,N'',1,1,1,1,1,0,0,1,'',GETDATE());

IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='SC')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'SC','Service charge','CHARGE','PERCENT',10,N'[AFTER_DISCOUNT]*[RATE]/100',1,1,0,0,0,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND CalcOrder<9999 THEN CalcOrder END),0)+1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND DisplayOrder<9999 THEN DisplayOrder END),0)+1,1,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='TDL')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'TDL','TDL','TAX','PERCENT',1,N'[AFTER_DISCOUNT]*[RATE]/100',1,1,1,1,1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND CalcOrder<9999 THEN CalcOrder END),0)+1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND DisplayOrder<9999 THEN DisplayOrder END),0)+1,1,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='OVAT')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'OVAT','Other VAT','TAX','PERCENT',0,N'([AFTER_DISCOUNT]+[TDL])*[RATE]/100',1,1,1,0,0,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND CalcOrder<9999 THEN CalcOrder END),0)+1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND DisplayOrder<9999 THEN DisplayOrder END),0)+1,1,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='VAT')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'VAT','VAT','TAX','PERCENT',18,N'([AFTER_DISCOUNT]+[TDL]+[OVAT])*[RATE]/100',1,1,1,1,1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND CalcOrder<9999 THEN CalcOrder END),0)+1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND DisplayOrder<9999 THEN DisplayOrder END),0)+1,1,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='DELIVERY')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'DELIVERY','Delivery charge','CHARGE','INPUT',0,N'[DELIVERY_AMOUNT]',1,0,0,1,0,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND CalcOrder<9999 THEN CalcOrder END),0)+1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND DisplayOrder<9999 THEN DisplayOrder END),0)+1,1,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;
IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='PACK')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'PACK','Packing charge','CHARGE','FIXED',0,N'[RATE]',1,0,1,1,0,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND CalcOrder<9999 THEN CalcOrder END),0)+1,ISNULL(MAX(CASE WHEN RuleType IN ('TAX','CHARGE') AND DisplayOrder<9999 THEN DisplayOrder END),0)+1,0,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;

IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_TaxVatDefinitions WHERE TaxVatCode='NT')
  INSERT dbo.Tbl_TaxVatDefinitions (TaxVatCode,TaxVatName,RuleType,RateType,Amount,Formula,IsItemWise,ApplyDI,ApplyTA,ApplyDL,ApplyPU,CalcOrder,DisplayOrder,IsEnabled,UpdatedBy,UpdatedAt)
  SELECT 'NT','Net Total','TOTAL','NONE',0,N'[AFTER_DISCOUNT]+[SC]+[TDL]+[OVAT]+[VAT]+[DELIVERY]',1,1,1,1,1,9999,9999,1,'',GETDATE() FROM dbo.Tbl_TaxVatDefinitions;

COMMIT TRANSACTION;
GO
