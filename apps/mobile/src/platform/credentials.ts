/**
 * R2 keys live only in the iOS Keychain (FR-040), readable only while the phone is unlocked and
 * never backed up to other devices. Non-secret settings (account ID, bucket) go in SQLite.
 */
import * as SecureStore from 'expo-secure-store';

const KEY_ID = 'r2.accessKeyId';
const SECRET = 'r2.secretAccessKey';
const opts: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export interface R2Keys {
  accessKeyId: string;
  secretAccessKey: string;
}

export async function saveKeys(k: R2Keys): Promise<void> {
  await SecureStore.setItemAsync(KEY_ID, k.accessKeyId, opts);
  await SecureStore.setItemAsync(SECRET, k.secretAccessKey, opts);
}

export async function loadKeys(): Promise<R2Keys | null> {
  const [accessKeyId, secretAccessKey] = await Promise.all([
    SecureStore.getItemAsync(KEY_ID, opts),
    SecureStore.getItemAsync(SECRET, opts),
  ]);
  return accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : null;
}

export async function clearKeys(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_ID, opts);
  await SecureStore.deleteItemAsync(SECRET, opts);
}
