// node:sqlite implementation of the Database interface, for tests.
import { DatabaseSync } from 'node:sqlite';
import type { Database, SqlValue } from '../src/db/Database';

export function openNodeDatabase(): Database {
  const db = new DatabaseSync(':memory:');
  let queue: Promise<unknown> = Promise.resolve();
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    run: async (sql, params: SqlValue[] = []) => {
      const r = db.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    get: async <T>(sql: string, params: SqlValue[] = []) =>
      ((db.prepare(sql).get(...params) as T | undefined) ?? null),
    all: async <T>(sql: string, params: SqlValue[] = []) => db.prepare(sql).all(...params) as T[],
    transaction: <T>(fn: () => Promise<T>) => {
      const run = queue.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const r = await fn();
          db.exec('COMMIT');
          return r;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
