import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

if (!config.databaseUrl) {
  throw new Error("DATABASE_URL is required. Configure a PostgreSQL connection string in the environment.");
}

function databaseSsl() {
  if (["require", "true", "1"].includes(config.databaseSsl)) return { rejectUnauthorized: false };
  if (["verify", "verify-full"].includes(config.databaseSsl)) return { rejectUnauthorized: true };
  return undefined;
}

const ssl = databaseSsl();

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ...(ssl ? { ssl } : {}),
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 60000),
  connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 30000),
  keepAlive: true,
  application_name: "19xbet365-api"
});

pool.on("error", (error) => {
  console.error("[pg] idle client error", error.message);
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

export async function withTransaction(handler) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await handler(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function health() {
  const started = Date.now();
  const result = await pool.query("SELECT now() AS now, current_database() AS db");
  return { latencyMs: Date.now() - started, db: result.rows[0].db, serverTime: result.rows[0].now };
}
