/* POS settlement persistence extension.
   Apply once before deploying the matching application update. Safe to rerun. */

IF OBJECT_ID(N'dbo.Tbl_BillPayTaxVat', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Tbl_BillPayTaxVat](
        [LocCode] [char](10) NOT NULL,
        [BillNo] [char](10) NOT NULL,
        [TaxVatCode] [char](10) NOT NULL,
        [TaxVatRate] [float] NOT NULL,
        [TaxVatAmount] [float] NOT NULL,
        [TxnDate] [datetime] NOT NULL
    ) ON [PRIMARY];
END;
GO

IF COL_LENGTH(N'dbo.Tbl_BillDetails', N'LineItemDisPer') IS NULL
BEGIN
    ALTER TABLE [dbo].[Tbl_BillDetails]
      ADD [LineItemDisPer] [float] NOT NULL
          CONSTRAINT [DF_Tbl_BillDetails_LineItemDisPer] DEFAULT (0) WITH VALUES;
END;
GO

IF COL_LENGTH(N'dbo.Tbl_BillDetails', N'LineItemDisAmt') IS NULL
BEGIN
    ALTER TABLE [dbo].[Tbl_BillDetails]
      ADD [LineItemDisAmt] [float] NOT NULL
          CONSTRAINT [DF_Tbl_BillDetails_LineItemDisAmt] DEFAULT (0) WITH VALUES;
END;
GO

IF COL_LENGTH(N'dbo.Tbl_BillDetails', N'DiscountRmk') IS NULL
BEGIN
    ALTER TABLE [dbo].[Tbl_BillDetails]
      ADD [DiscountRmk] [varchar](50) NOT NULL
          CONSTRAINT [DF_Tbl_BillDetails_DiscountRmk] DEFAULT (' ') WITH VALUES;
END;
GO
