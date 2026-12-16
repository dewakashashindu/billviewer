"use server";

import { getPool, isDbConfigured } from "@/lib/db";
import { actionError, requireSession } from "@/lib/actionAuth";
import { AccessDeniedError, requireWebPermission } from "@/lib/webAuthorization";

export interface PosTableConfigurationRecord {
  tableNo: string;
  /** The raw Tbl_Tables.TableGroup value. */
  tableGroup: string;
  /** Resolved Tbl_TableGroup.GroupID, when a matching enabled group exists. */
  groupId: string;
  /** Resolved Tbl_TableGroup.GroupName, when a matching enabled group exists. */
  groupName: string;
  /** null means this POS table record has no SeatingCapacity value set. */
  seatingCapacity: number | null;
  listingOrder: number;
}

export interface PosTableConfigurationGroup {
  groupId: string;
  groupName: string;
  tableCount: number;
}

export interface PosTableConfigurationData {
  groups: PosTableConfigurationGroup[];
  tables: PosTableConfigurationRecord[];
  source: "database";
}

export interface PosTableConfigurationActionResult {
  success: boolean;
  data?: PosTableConfigurationData;
  error?: string;
}

/**
 * Read the enabled POS table master for the configuration editor.
 * Unlike the Table QR action, this is authorized by the POS screen permission
 * and deliberately does not fall back to illustrative/mock table records.
 */
export async function getPosTableConfigurationDataAction(): Promise<PosTableConfigurationActionResult> {
  try {
    const session = await requireSession();
    await requireWebPermission(session, "pos:VIEW");

    if (!isDbConfigured()) {
      return {
        success: false,
        error: "POS database is not configured.",
      };
    }

    const pool = await getPool();
    const [groupResult, tableResult] = await Promise.all([
      pool.request().query(`
        SELECT
          LTRIM(RTRIM(g.GroupID)) AS GroupID,
          LTRIM(RTRIM(g.GroupName)) AS GroupName,
          (SELECT COUNT(*)
             FROM [MMRESTAURANTNEW].[dbo].[Tbl_Tables] t WITH (NOLOCK)
            WHERE t.Enable = 1
              AND (LTRIM(RTRIM(t.TableGroup)) = LTRIM(RTRIM(g.GroupID))
                   OR LTRIM(RTRIM(t.TableGroup)) = LTRIM(RTRIM(g.GroupName)))) AS TableCount
        FROM [MMRESTAURANT].[dbo].[Tbl_TableGroup] g WITH (NOLOCK)
        WHERE g.Enable = 1
        ORDER BY LTRIM(RTRIM(g.GroupName));
      `),
      pool.request().query(`
        SELECT
          LTRIM(RTRIM(t.TableNo)) AS TableNo,
          LTRIM(RTRIM(ISNULL(t.TableGroup, ''))) AS TableGroup,
          t.SeatingCapacity AS SeatingCapacity,
          LTRIM(RTRIM(ISNULL(g.GroupID, ''))) AS GroupID,
          LTRIM(RTRIM(ISNULL(g.GroupName, ''))) AS GroupName,
          ISNULL(t.ListingOrder, 0) AS ListingOrder
        FROM [MMRESTAURANTNEW].[dbo].[Tbl_Tables] t WITH (NOLOCK)
        OUTER APPLY (
          SELECT TOP (1)
            LTRIM(RTRIM(tg.GroupID)) AS GroupID,
            LTRIM(RTRIM(tg.GroupName)) AS GroupName
          FROM [MMRESTAURANT].[dbo].[Tbl_TableGroup] tg WITH (NOLOCK)
          WHERE tg.Enable = 1
            AND (LTRIM(RTRIM(tg.GroupID)) = LTRIM(RTRIM(ISNULL(t.TableGroup, '')))
                 OR LTRIM(RTRIM(tg.GroupName)) = LTRIM(RTRIM(ISNULL(t.TableGroup, ''))))
          ORDER BY CASE
            WHEN LTRIM(RTRIM(tg.GroupID)) = LTRIM(RTRIM(ISNULL(t.TableGroup, ''))) THEN 0
            ELSE 1
          END, LTRIM(RTRIM(tg.GroupName))
        ) g
        WHERE t.Enable = 1
        ORDER BY
          CASE WHEN ISNULL(g.GroupName, '') = '' THEN 1 ELSE 0 END,
          LTRIM(RTRIM(ISNULL(g.GroupName, ''))),
          t.ListingOrder,
          LTRIM(RTRIM(t.TableNo));
      `),
    ]);

    const groups: PosTableConfigurationGroup[] = groupResult.recordset.map((row) => ({
      groupId: String(row.GroupID ?? "").trim(),
      groupName: String(row.GroupName ?? "").trim(),
      tableCount: Number(row.TableCount ?? 0),
    }));

    const tables: PosTableConfigurationRecord[] = tableResult.recordset.map((row) => {
      const rawCapacity = row.SeatingCapacity;
      const numericCapacity = rawCapacity == null || String(rawCapacity).trim() === "" ? null : Number(rawCapacity);
      return {
        tableNo: String(row.TableNo ?? "").trim(),
        tableGroup: String(row.TableGroup ?? "").trim(),
        groupId: String(row.GroupID ?? "").trim(),
        groupName: String(row.GroupName ?? "").trim(),
        seatingCapacity: numericCapacity !== null && Number.isFinite(numericCapacity) && numericCapacity >= 0
          ? numericCapacity
          : null,
        listingOrder: Number(row.ListingOrder ?? 0),
      };
    }).filter((row) => row.tableNo);

    return { success: true, data: { groups, tables, source: "database" } };
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return { success: false, error: "You do not have permission to view POS table records." };
    }
    console.error("POS table configuration data load error:", error);
    return actionError(error, "Unable to load live POS table records. Please try again.") as PosTableConfigurationActionResult;
  }
}
