/**
 * The minimal async SQLite surface the store needs. Implemented over expo-sqlite in the app
 * (`expoDatabase.ts`) and over node:sqlite in tests, so the store's SQL is tested in Node.
 */
export type SqlValue = string | number | null;

export interface Database {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<{ lastInsertRowId: number; changes: number }>;
  get<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs `fn` inside BEGIN/COMMIT, rolling back if it throws. Calls are serialized. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}
