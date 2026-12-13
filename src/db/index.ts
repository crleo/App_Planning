import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

const dataDir = path.resolve(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "training.db");

const globalForDb = globalThis as unknown as {
  sqliteInstance: Database.Database | undefined;
};

const sqlite =
  globalForDb.sqliteInstance ??
  new Database(dbPath, {
    fileMustExist: false,
  });

sqlite.pragma("journal_mode = WAL");
sqlite.pragma("busy_timeout = 5000");
sqlite.pragma("foreign_keys = ON");
sqlite.pragma("synchronous = NORMAL");

if (process.env.NODE_ENV !== "production") {
  globalForDb.sqliteInstance = sqlite;
}

export { sqlite, dbPath };
export const db = drizzle(sqlite, { schema });