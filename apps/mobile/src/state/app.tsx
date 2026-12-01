/**
 * App services: database, LocalStore and NoteService, shared through React context. UI state that
 * must refresh lists after writes uses a simple data version counter (Zustand).
 */
import { NoteService, type LocalStore } from '@leze/core';
import { getCalendars } from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import type { Database } from '../db/Database';
import { openExpoDatabase } from '../db/expoDatabase';
import { migrate } from '../db/migrate';
import { createSqliteLocalStore } from '../db/SqliteLocalStore';
import { useFocusEffect } from 'expo-router';

export interface AppServices {
  db: Database;
  store: LocalStore;
  notes: NoteService;
}

const AppContext = createContext<AppServices | null>(null);

/** Bumped after every write so screens reload their data. */
export const useDataVersion = create<{ version: number; bump: () => void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));

export const bumpData = () => useDataVersion.getState().bump();

async function openServices(): Promise<AppServices> {
  const db = await openExpoDatabase();
  await migrate(db);
  const store = createSqliteLocalStore(db);
  const timeZone = getCalendars()[0]?.timeZone ?? undefined;
  const notes = new NoteService(store, { timeZone });
  await notes.purgeExpiredTrash(); // FR-004: 30-day trash
  return { db, store, notes };
}

export function AppProvider({
  children,
  onReady,
  fallback,
}: {
  children: ReactNode;
  onReady?: () => void;
  fallback: (error: Error | null) => ReactNode;
}) {
  const [services, setServices] = useState<AppServices | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    openServices()
      .then((s) => {
        setServices(s);
        onReady?.();
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e : new Error(String(e)));
        onReady?.();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!services) return <>{fallback(error)}</>;
  return <AppContext.Provider value={services}>{children}</AppContext.Provider>;
}

export function useServices(): AppServices {
  const s = useContext(AppContext);
  if (!s) throw new Error('useServices outside AppProvider');
  return s;
}

/**
 * Loads data with `load` and reloads it when the screen regains focus or after any write.
 * Returns `undefined` until the first load finishes.
 */
export function useLiveQuery<T>(load: (s: AppServices) => Promise<T>, deps: unknown[] = []): T | undefined {
  const services = useServices();
  const version = useDataVersion((s) => s.version);
  const [value, setValue] = useState<T>();
  const loadRef = useRef(load);
  loadRef.current = load;
  const run = useCallback(() => {
    let alive = true;
    loadRef.current(services).then(
      (v) => alive && setValue(v),
      (e: unknown) => console.warn('query failed', e),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, version, ...deps]);
  useEffect(run, [run]);
  useFocusEffect(run);
  return value;
}
