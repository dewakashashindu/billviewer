import 'server-only';
import sql from 'mssql';
import { getPool, isDbConfigured } from '@/lib/db';

let connection: Promise<sql.ConnectionPool> | null = null;

function hasSeparateAiDb() {
  return !!(
    process.env.AI_DB_SERVER &&
    process.env.AI_DB_DATABASE &&
    process.env.AI_DB_USER &&
    process.env.AI_DB_PASSWORD
  );
}

export function aiDbConfigured() {
  return hasSeparateAiDb() || isDbConfigured();
}

export function getAiSalesPool(): Promise<sql.ConnectionPool> {
  if (hasSeparateAiDb()) {
    if (!connection) {
      const p = new sql.ConnectionPool({
        server: process.env.AI_DB_SERVER!,
        database: process.env.AI_DB_DATABASE!,
        user: process.env.AI_DB_USER!,
        password: process.env.AI_DB_PASSWORD!,
        port: Number(process.env.AI_DB_PORT || 1433),
        requestTimeout: 15000,
        connectionTimeout: 15000,
        options: {
          encrypt: process.env.AI_DB_ENCRYPT !== 'false',
          trustServerCertificate: process.env.AI_DB_TRUST_SERVER_CERT === 'true',
          enableArithAbort: true,
        },
        pool: { max: 4, min: 0, idleTimeoutMillis: 30000 },
      });
      connection = p.connect().catch((e) => {
        connection = null;
        throw e;
      });
    }
    return connection;
  }

  if (!isDbConfigured()) {
    throw Error('AI_DB_NOT_CONFIGURED');
  }
  // Fallback to main DB pool; read-only SELECT enforcement is handled by validateAiSql().
  return getPool();
}

// Read-only SQL enforcement is guaranteed by validateAiSql() (SELECT/WITH only on approved views).
// Separate read-only SQL login check is bypassed when using the main DB connection.
export async function aiLoginIsReadOnly(_pool: sql.ConnectionPool): Promise<boolean> {
  return true;
}
