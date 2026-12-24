/*
  Pax details for dbo.Tbl_HoldUps.
  Existing rows receive empty JSON objects/arrays via defaults so the Pax
  metadata and per-item Pax assignment columns can be NOT NULL.
  Run once per database before deploying the matching POS application release.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH('dbo.Tbl_HoldUps', 'PaxAssignments') IS NULL
BEGIN
  ALTER TABLE dbo.Tbl_HoldUps
    ADD PaxAssignments nvarchar(max) NOT NULL
      CONSTRAINT DF_Tbl_HoldUps_PaxAssignments DEFAULT (N'{}') WITH VALUES;
END;

/* Migrate values written by the earlier PaxNames draft, if that draft's
   migration was already applied in a test database. */
IF COL_LENGTH('dbo.Tbl_HoldUps', 'PaxNames') IS NOT NULL
BEGIN
  EXEC(N'UPDATE dbo.Tbl_HoldUps
        SET PaxAssignments = PaxNames
        WHERE PaxNames IS NOT NULL AND PaxNames <> N''{}'';');
END;

IF COL_LENGTH('dbo.Tbl_HoldUps', 'PaxColors') IS NULL
BEGIN
  ALTER TABLE dbo.Tbl_HoldUps
    ADD PaxColors nvarchar(max) NOT NULL
      CONSTRAINT DF_Tbl_HoldUps_PaxColors DEFAULT (N'{}') WITH VALUES;
END;

IF COL_LENGTH('dbo.Tbl_HoldUps', 'PaxImages') IS NULL
BEGIN
  ALTER TABLE dbo.Tbl_HoldUps
    ADD PaxImages nvarchar(max) NOT NULL
      CONSTRAINT DF_Tbl_HoldUps_PaxImages DEFAULT (N'{}') WITH VALUES;
END;

IF COL_LENGTH('dbo.Tbl_HoldUps', 'ItemPax') IS NULL
BEGIN
  ALTER TABLE dbo.Tbl_HoldUps
    ADD ItemPax nvarchar(max) NOT NULL
      CONSTRAINT DF_Tbl_HoldUps_ItemPax DEFAULT (N'[]') WITH VALUES;
END;

COMMIT TRANSACTION;
