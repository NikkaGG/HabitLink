import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
export type Query = <T = Record<string, string>>(sql: string, params?: unknown[]) => Promise<T[]>;
const shared = globalThis as typeof globalThis & { database?: Promise<Pool | PGlite> };
export const demo = () =>
  process.env.NODE_ENV !== "production" && !process.env.BOT_TOKEN && !process.env.DATABASE_URL;
const schema = () =>
  ["001", "002", "003"].map((id) => readFileSync(`migrations/${id}.sql`, "utf8")).join("\n");
async function connect() {
  if (process.env.DATABASE_URL) return new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  if (process.env.NODE_ENV === "production") throw Error("Missing DATABASE_URL");
  const db = new PGlite(
    process.env.NODE_ENV === "test" ? "memory://" : process.env.E2E ? ".data-e2e" : ".data",
  );
  await db.exec(schema());
  return db;
}
export async function migrate() {
  shared.database ??= connect();
  const db = await shared.database;
  if (db instanceof Pool) {
    const client = await db.connect();
    try {
      await client.query(`BEGIN;${schema()}COMMIT;`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
export async function transaction<T>(run: (q: Query) => Promise<T>) {
  shared.database ??= connect();
  const db = await shared.database;
  if (!(db instanceof Pool))
    return db.transaction((tx) =>
      run(async <T>(sql: string, p?: unknown[]) => (await tx.query<T>(sql, p)).rows),
    );
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await run(async (sql, p) => (await client.query(sql, p)).rows);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function close() {
  const db = await shared.database;
  if (db instanceof Pool) await db.end();
  else await db?.close();
  shared.database = undefined;
}

export async function localListener(onMessage: (uid: string) => void) {
  shared.database ??= connect();
  const db = await shared.database;
  if (db instanceof Pool) throw new Error("Local listener requires PGlite");
  return db.listen("habitlink_progress", onMessage);
}
