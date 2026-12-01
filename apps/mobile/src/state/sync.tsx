/**
 * Sync wiring (T053): builds the R2 adapter and SyncEngine from the saved storage target and
 * Keychain keys, and runs sync on launch, on returning to the app, 3 s after the last edit, every
 * 30 s while the app is open, and on pull-to-refresh. iOS gives no reliable background time in
 * Expo Go, so a background flush waits for the dev build (research R7).
 */
import {
  S3StorageAdapter,
  SyncEngine,
  type StorageTarget,
  type SyncReason,
  type SyncStatus,
} from '@leze/core';
import { getCalendars } from 'expo-localization';
import { fetch as expoFetch } from 'expo/fetch';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { attachmentFiles } from '../platform/attachmentFiles';
import { loadKeys, type R2Keys } from '../platform/credentials';
import { bumpData, useServices } from './app';

const EDIT_DELAY_MS = 3_000;
const POLL_MS = 30_000;

export type SyncState = SyncStatus | { state: 'off' };

interface SyncApi {
  status: SyncState;
  lastSyncAt: number | null;
  /** Runs a sync now and waits for it. No-op when storage is not connected. */
  syncNow: (reason?: SyncReason) => Promise<void>;
  /** Schedules a sync shortly after the user stops editing. */
  syncSoon: () => void;
  /** Re-reads the storage settings (after connecting or disconnecting). */
  reload: () => Promise<void>;
}

const SyncContext = createContext<SyncApi | null>(null);

export function makeAdapter(target: Pick<StorageTarget, 'endpoint' | 'bucket'>, keys: R2Keys) {
  return new S3StorageAdapter({
    endpoint: target.endpoint,
    bucket: target.bucket,
    credentials: keys,
    // expo/fetch handles binary request bodies and arrayBuffer() responses reliably.
    fetch: (url, init) => expoFetch(url, init as never) as never,
  });
}

export function SyncProvider({ children }: { children: ReactNode }) {
  const { store } = useServices();
  const engine = useRef<SyncEngine | null>(null);
  const [status, setStatus] = useState<SyncState>({ state: 'off' });
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const editTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncNow = useCallback<SyncApi['syncNow']>(
    async (reason = 'manual') => {
      const e = engine.current;
      if (!e) return;
      const r = await e.sync(reason);
      if (r.pulled || r.deleted || r.conflicts.length) bumpData();
      setLastSyncAt((await store.getSettings()).lastSyncAt);
    },
    [store],
  );

  const reload = useCallback(async () => {
    const target = await store.getStorageTarget();
    const keys = target ? await loadKeys() : null;
    if (!target || !keys) {
      engine.current = null;
      setStatus({ state: 'off' });
      return;
    }
    const e = new SyncEngine(store, makeAdapter(target, keys), {
      deviceName: 'iPhone',
      files: attachmentFiles,
      timeZone: getCalendars()[0]?.timeZone ?? undefined,
    });
    e.onStatusChange(setStatus);
    engine.current = e;
    setStatus(e.status());
    await syncNow('launch');
  }, [store, syncNow]);

  const syncSoon = useCallback(() => {
    if (!engine.current) return;
    if (editTimer.current) clearTimeout(editTimer.current);
    editTimer.current = setTimeout(() => void syncNow('edit'), EDIT_DELAY_MS);
  }, [syncNow]);

  // Launch.
  useEffect(() => {
    void reload();
  }, [reload]);

  // Foreground + polling while the app is open.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer) timer = setInterval(() => void syncNow('poll'), POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void syncNow('foreground');
        start();
      } else {
        stop();
        // Last chance to push edits before iOS suspends the app.
        if (s === 'background') void syncNow('background');
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [syncNow]);

  const api = useMemo(
    () => ({ status, lastSyncAt, syncNow, syncSoon, reload }),
    [status, lastSyncAt, syncNow, syncSoon, reload],
  );
  return <SyncContext.Provider value={api}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncApi {
  const s = useContext(SyncContext);
  if (!s) throw new Error('useSync outside SyncProvider');
  return s;
}

/** Pull-to-refresh props for a list: runs a sync (or just reloads when storage is off). */
export function usePullToSync() {
  const { status, syncNow } = useSync();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    const done = () => setRefreshing(false);
    if (status.state === 'off') {
      bumpData();
      setTimeout(done, 300);
    } else void syncNow('manual').finally(done);
  }, [status.state, syncNow]);
  return { refreshing, onRefresh };
}
