/*
  Unified forward-billing configuration table.
  SQL Server 2008 compatible. Run once before deploying the matching app.
  Existing rates/mode switches are copied from Tbl_VATRates and Tbl_TaxApplication
  only when this table has no configuration rows.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Tbl_BillCalcRule', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Tbl_BillCalcRule (
    RuleID INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Tbl_BillCalcRule PRIMARY KEY,
    RuleCode VARCHAR(30) NOT NULL,
    DisplayName NVARCHAR(100) NOT NULL,
    GroupCode VARCHAR(12) NOT NULL,
    RuleType VARCHAR(12) NOT NULL,
    RateType VARCHAR(10) NOT NULL,
    Amount DECIMAL(18,4) NOT NULL CONSTRAINT DF_BillCalc_Amount DEFAULT (0),
    Formula NVARCHAR(1000) NOT NULL,
    CalculationScope VARCHAR(8) NOT NULL CONSTRAINT DF_BillCalc_Scope DEFAULT ('BILL'),
    ApplyDI BIT NOT NULL CONSTRAINT DF_BillCalc_DI DEFAULT (0),
    ApplyTA BIT NOT NULL CONSTRAINT DF_BillCalc_TA DEFAULT (0),
    ApplyDL BIT NOT NULL CONSTRAINT DF_BillCalc_DL DEFAULT (0),
    ApplyPU BIT NOT NULL CONSTRAINT DF_BillCalc_PU DEFAULT (0),
    ItemFlag BIT NOT NULL CONSTRAINT DF_BillCalc_ItemFlag DEFAULT (0),
    CalculateFlaggedItems BIT NOT NULL CONSTRAINT DF_BillCalc_CalculateFlaggedItems DEFAULT (1),
    CalcOrder INT NOT NULL,
    DisplayOrder INT NOT NULL,
    IsEnabled BIT NOT NULL CONSTRAINT DF_BillCalc_Enabled DEFAULT (1),
    UpdatedBy VARCHAR(20) NOT NULL CONSTRAINT DF_BillCalc_UpdatedBy DEFAULT (''),
    UpdatedAt DATETIME NOT NULL CONSTRAINT DF_BillCalc_UpdatedAt DEFAULT (GETDATE()),
    CONSTRAINT UQ_Tbl_BillCalcRule_RuleCode UNIQUE (RuleCode),
    CONSTRAINT CK_Tbl_BillCalcRule_Group CHECK (GroupCode IN ('BASE','DISCOUNT','RULE','TOTAL')),
    CONSTRAINT CK_Tbl_BillCalcRule_Type CHECK (RuleType IN ('BASE','DISCOUNT','TAX','CHARGE','TOTAL')),
    CONSTRAINT CK_Tbl_BillCalcRule_RateType CHECK (RateType IN ('SOURCE','PERCENT','FIXED','INPUT','NONE')),
    CONSTRAINT CK_Tbl_BillCalcRule_Scope CHECK (CalculationScope IN ('LINE','BILL'))
  );
END;

/* Upgrade a prior draft schema without allowing NULL settings. */
IF EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.Tbl_BillCalcRule') AND name = N'ItemFlag' AND system_type_id <> 104
)
BEGIN
  IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Tbl_BillCalcRule_FlagMode')
    ALTER TABLE dbo.Tbl_BillCalcRule DROP CONSTRAINT CK_Tbl_BillCalcRule_FlagMode;
  EXEC sp_rename N'dbo.Tbl_BillCalcRule.ItemFlag', N'LegacyItemFlag', N'COLUMN';
  IF COL_LENGTH(N'dbo.Tbl_BillCalcRule', N'ItemFlagMode') IS NOT NULL
    EXEC sp_rename N'dbo.Tbl_BillCalcRule.ItemFlagMode', N'LegacyItemFlagMode', N'COLUMN';
END;

IF COL_LENGTH(N'dbo.Tbl_BillCalcRule', N'ItemFlag') IS NULL
  ALTER TABLE dbo.Tbl_BillCalcRule ADD ItemFlag BIT NOT NULL CONSTRAINT DF_BillCalc_ItemFlag DEFAULT (0) WITH VALUES;
IF COL_LENGTH(N'dbo.Tbl_BillCalcRule', N'CalculateFlaggedItems') IS NULL
  ALTER TABLE dbo.Tbl_BillCalcRule ADD CalculateFlaggedItems BIT NOT NULL CONSTRAINT DF_BillCalc_CalculateFlaggedItems DEFAULT (1) WITH VALUES;

IF COL_LENGTH(N'dbo.Tbl_BillCalcRule', N'LegacyItemFlag') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'dbo.Tbl_BillCalcRule', N'LegacyItemFlagMode') IS NOT NULL
    EXEC sp_executesql N'UPDATE dbo.Tbl_BillCalcRule SET ItemFlag = CASE WHEN NULLIF(LTRIM(RTRIM(ISNULL(LegacyItemFlag, ''''))), '''') IS NULL THEN 0 ELSE 1 END, CalculateFlaggedItems = CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(LegacyItemFlagMode, '''')))) = ''EXCLUDE'' THEN 0 ELSE 1 END;';
  ELSE
    EXEC sp_executesql N'UPDATE dbo.Tbl_BillCalcRule SET ItemFlag = CASE WHEN NULLIF(LTRIM(RTRIM(ISNULL(LegacyItemFlag, ''''))), '''') IS NULL THEN 0 ELSE 1 END;';
  IF COL_LENGTH(N'dbo.Tbl_BillCalcRule', N'LegacyItemFlagMode') IS NOT NULL
  BEGIN
    IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Tbl_BillCalcRule_FlagMode')
      ALTER TABLE dbo.Tbl_BillCalcRule DROP CONSTRAINT CK_Tbl_BillCalcRule_FlagMode;
    ALTER TABLE dbo.Tbl_BillCalcRule DROP COLUMN LegacyItemFlagMode;
  END;
  ALTER TABLE dbo.Tbl_BillCalcRule DROP COLUMN LegacyItemFlag;
END;

UPDATE dbo.Tbl_BillCalcRule SET Amount = 0 WHERE Amount IS NULL;
ALTER TABLE dbo.Tbl_BillCalcRule ALTER COLUMN Amount DECIMAL(18,4) NOT NULL;
UPDATE dbo.Tbl_BillCalcRule SET UpdatedBy = '' WHERE UpdatedBy IS NULL;
ALTER TABLE dbo.Tbl_BillCalcRule ALTER COLUMN UpdatedBy VARCHAR(20) NOT NULL;
IF NOT EXISTS (
  SELECT 1 FROM sys.default_constraints dc
  INNER JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
  WHERE dc.parent_object_id = OBJECT_ID(N'dbo.Tbl_BillCalcRule') AND c.name = N'Amount'
)
  ALTER TABLE dbo.Tbl_BillCalcRule ADD CONSTRAINT DF_BillCalc_Amount DEFAULT (0) FOR Amount;
IF NOT EXISTS (
  SELECT 1 FROM sys.default_constraints dc
  INNER JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
  WHERE dc.parent_object_id = OBJECT_ID(N'dbo.Tbl_BillCalcRule') AND c.name = N'UpdatedBy'
)
  ALTER TABLE dbo.Tbl_BillCalcRule ADD CONSTRAINT DF_BillCalc_UpdatedBy DEFAULT ('') FOR UpdatedBy;

COMMIT TRANSACTION;
GO
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM dbo.Tbl_BillCalcRule)
BEGIN
  DECLARE @SerChgRate DECIMAL(18,4), @TDLRate DECIMAL(18,4), @OVATRate DECIMAL(18,4), @VATRate DECIMAL(18,4);
  DECLARE @OthVatName NVARCHAR(100), @ItemWiseVAT BIT;
  DECLARE @DI_SC BIT, @TA_SC BIT, @DL_SC BIT, @PU_SC BIT;
  DECLARE @DI_TDL BIT, @TA_TDL BIT, @DL_TDL BIT, @PU_TDL BIT;
  DECLARE @DI_OVAT BIT, @TA_OVAT BIT, @DL_OVAT BIT, @PU_OVAT BIT;
  DECLARE @DI_VAT BIT, @TA_VAT BIT, @DL_VAT BIT, @PU_VAT BIT;

  SELECT TOP (1)
    @SerChgRate = ISNULL(SerChgRate, 0),
    @TDLRate = ISNULL(TDLRate, 0),
    @OVATRate = ISNULL(OVATRate, 0),
    @VATRate = ISNULL(VATRate, 0),
    @OthVatName = ISNULL(NULLIF(LTRIM(RTRIM(OthVatName)), ''), 'Other VAT'),
    @ItemWiseVAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), ItemWiseVATCalculation)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END
  FROM dbo.Tbl_VATRates;

  SELECT @DI_SC = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), ServiceChg)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END
  FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DI';
  SELECT @TA_SC = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), ServiceChg)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END
  FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='TA';
  SELECT @DL_SC = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), ServiceChg)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END
  FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DL';
  SELECT @PU_SC = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), ServiceChg)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END
  FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='PU';

  SELECT @DI_TDL = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), TDL)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DI';
  SELECT @TA_TDL = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), TDL)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='TA';
  SELECT @DL_TDL = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), TDL)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DL';
  SELECT @PU_TDL = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), TDL)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='PU';

  SELECT @DI_OVAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), OtherVAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DI';
  SELECT @TA_OVAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), OtherVAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='TA';
  SELECT @DL_OVAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), OtherVAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DL';
  SELECT @PU_OVAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), OtherVAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='PU';

  SELECT @DI_VAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), VAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DI';
  SELECT @TA_VAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), VAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='TA';
  SELECT @DL_VAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), VAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='DL';
  SELECT @PU_VAT = CASE WHEN UPPER(LTRIM(RTRIM(CONVERT(VARCHAR(10), VAT)))) IN ('1','Y','YES','TRUE','T') THEN 1 ELSE 0 END FROM dbo.Tbl_TaxApplication WHERE UPPER(LTRIM(RTRIM(ModeID)))='PU';

  INSERT INTO dbo.Tbl_BillCalcRule
    (RuleCode,DisplayName,GroupCode,RuleType,RateType,Amount,Formula,CalculationScope,ApplyDI,ApplyTA,ApplyDL,ApplyPU,ItemFlag,CalculateFlaggedItems,CalcOrder,DisplayOrder,IsEnabled)
  VALUES
    ('GROSS','Sum of sales value','BASE','BASE','SOURCE',0,'SUM_LINE_SALES_VALUE','BILL',1,1,1,1,0,1,1,1,1),
    ('LINE_ITEM_DISCOUNT','Line item discount','DISCOUNT','DISCOUNT','SOURCE',0,'SUM_ITEM_DISCOUNT','LINE',1,1,1,1,0,1,2,2,1),
    ('BILL_DISCOUNT','Bill-wise discount','DISCOUNT','DISCOUNT','INPUT',0,'BILL_DISCOUNT_INPUT','BILL',1,1,1,1,0,1,3,3,1),
    ('CUSTOMER_DISCOUNT','Customer discount','DISCOUNT','DISCOUNT','SOURCE',0,'CUSTOMER_DISCOUNT_FROM_MASTER','BILL',1,1,1,1,0,1,4,4,1),
    ('AFTER_DISCOUNT','Gross after discount','BASE','BASE','SOURCE',0,'[GROSS]-[LINE_ITEM_DISCOUNT]-[BILL_DISCOUNT]-[CUSTOMER_DISCOUNT]','BILL',1,1,1,1,0,1,5,5,1),
    ('SC','Service Charge','RULE','CHARGE','PERCENT',ISNULL(@SerChgRate,0),'[AFTER_DISCOUNT]*[RATE]/100','LINE',ISNULL(@DI_SC,0),ISNULL(@TA_SC,0),ISNULL(@DL_SC,0),ISNULL(@PU_SC,0),1,0,6,6,1),
    ('TDL','TDL','RULE','TAX','PERCENT',ISNULL(@TDLRate,0),'[AFTER_DISCOUNT]*[RATE]/100','LINE',ISNULL(@DI_TDL,0),ISNULL(@TA_TDL,0),ISNULL(@DL_TDL,0),ISNULL(@PU_TDL,0),0,1,7,7,1),
    ('OVAT',ISNULL(@OthVatName,'Other VAT'),'RULE','TAX','PERCENT',ISNULL(@OVATRate,0),'([AFTER_DISCOUNT]+[TDL])*[RATE]/100','LINE',ISNULL(@DI_OVAT,0),ISNULL(@TA_OVAT,0),ISNULL(@DL_OVAT,0),ISNULL(@PU_OVAT,0),1,1,8,8,1),
    ('VAT','VAT','RULE','TAX','PERCENT',ISNULL(@VATRate,0),'([AFTER_DISCOUNT]+[TDL]+[OVAT])*[RATE]/100',CASE WHEN ISNULL(@ItemWiseVAT,0)=1 THEN 'LINE' ELSE 'BILL' END,ISNULL(@DI_VAT,0),ISNULL(@TA_VAT,0),ISNULL(@DL_VAT,0),ISNULL(@PU_VAT,0),0,1,9,9,1),
    ('DELIVERY','Delivery charge','RULE','CHARGE','INPUT',0,'[DELIVERY_AMOUNT]','BILL',0,0,1,0,0,1,10,10,1),
    ('PACK','Packing charge','RULE','CHARGE','FIXED',0,'[RATE]','BILL',0,1,1,0,0,1,11,11,0),
    ('NET_COMPONENT_01','Gross After Discount','TOTAL','TOTAL','NONE',0,'+[AFTER_DISCOUNT]','BILL',1,1,1,1,0,1,12,12,1),
    ('NET_COMPONENT_02','Service Charge','TOTAL','TOTAL','NONE',0,'+[SC]','BILL',1,1,1,1,0,1,13,13,1),
    ('NET_COMPONENT_03','TDL','TOTAL','TOTAL','NONE',0,'+[TDL]','BILL',1,1,1,1,0,1,14,14,1),
    ('NET_COMPONENT_04','Other VAT','TOTAL','TOTAL','NONE',0,'+[OVAT]','BILL',1,1,1,1,0,1,15,15,1),
    ('NET_COMPONENT_05','VAT','TOTAL','TOTAL','NONE',0,'+[VAT]','BILL',1,1,1,1,0,1,16,16,1),
    ('NET_COMPONENT_06','Delivery charge','TOTAL','TOTAL','NONE',0,'+[DELIVERY]','BILL',1,1,1,1,0,1,17,17,1),
    ('NET_TOTAL','Net Total','TOTAL','TOTAL','NONE',0,'[AFTER_DISCOUNT]+[SC]+[TDL]+[OVAT]+[VAT]+[DELIVERY]','BILL',1,1,1,1,0,1,18,18,1);
END;

;WITH RankedRules AS (
  SELECT RuleID, ROW_NUMBER() OVER (ORDER BY DisplayOrder, CalcOrder, RuleID) AS CompactOrder
  FROM dbo.Tbl_BillCalcRule
)
UPDATE RuleRow
SET CalcOrder = RankedRules.CompactOrder,
    DisplayOrder = RankedRules.CompactOrder
FROM dbo.Tbl_BillCalcRule AS RuleRow
INNER JOIN RankedRules ON RankedRules.RuleID = RuleRow.RuleID;

COMMIT TRANSACTION;
