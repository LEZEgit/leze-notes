import * as SQLite from 'expo-sqlite';
import type { Database, SqlValue } from './Database';

/** Opens the app database with expo-sqlite. */
export async function openExpoDatabase(name = 'leze.db'): Promise<Database> {
  const db = await SQLite.openDatabaseAsync(name);
  let queue: Promise<unknown> = Promise.resolve();

  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params: SqlValue[] = []) => {
      const r = await db.runAsync(sql, params);
      return { lastInsertRowId: r.lastInsertRowId, changes: r.changes };
    },
    get: <T>(sql: string, params: SqlValue[] = []) => db.getFirstAsync<T>(sql, params),
    all: <T>(sql: string, params: SqlValue[] = []) => db.getAllAsync<T>(sql, params),
    // Serialize transactions: SQLite allows one writer, and interleaved BEGINs would fail.
    transaction: <T>(fn: () => Promise<T>) => {
      const run = queue.then(async () => {
        await db.execAsync('BEGIN IMMEDIATE');
        try {
          const result = await fn();
          await db.execAsync('COMMIT');
          return result;
        } catch (e) {
          await db.execAsync('ROLLBACK');
          throw e;
        }
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
