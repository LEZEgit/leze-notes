/**
 * Storage settings (T052, FR-040): connect a Cloudflare R2 bucket. The keys are typed here and go
 * straight to the iOS Keychain; the account ID and bucket name are stored in SQLite. "Test &
 * Connect" lists the bucket and writes and deletes a probe object before anything is saved.
 */
import { AuthError, parseR2Account, TransientError, type StorageTarget } from '@leze/core';
import { Stack } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { clearKeys, loadKeys, saveKeys } from '../../src/platform/credentials';
import { bumpData, useServices } from '../../src/state/app';
import { makeAdapter, useSync } from '../../src/state/sync';
import { Section, Separator } from '../../src/ui/components';
import { spacing, useTheme } from '../../src/ui/theme';

type Phase = { kind: 'loading' } | { kind: 'form' } | { kind: 'connected'; target: StorageTarget };

export default function StorageScreen() {
  const { colors, type } = useTheme();
  const { store } = useServices();
  const sync = useSync();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [account, setAccount] = useState('');
  const [bucket, setBucket] = useState('');
  const [keyId, setKeyId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const target = await store.getStorageTarget();
      const keys = target ? await loadKeys() : null;
      if (target && keys) setPhase({ kind: 'connected', target });
      else {
        // Disconnected earlier: keep the non-secret fields filled in.
        if (target) {
          setAccount(target.accountId);
          setBucket(target.bucket);
        }
        setPhase({ kind: 'form' });
      }
    })();
  }, [store]);

  const parsed = parseR2Account(account);
  const bucketName = bucket.trim() || parsed?.bucket || '';
  const canConnect =
    !!parsed && bucketName !== '' && keyId.trim() !== '' && secret.trim() !== '' && !busy;

  const connect = async () => {
    if (!parsed || !canConnect) return;
    setBusy(true);
    setError(null);
    const target: StorageTarget = {
      kind: 'r2',
      endpoint: parsed.endpoint,
      bucket: bucketName,
      accountId: parsed.accountId,
    };
    const keys = { accessKeyId: keyId.trim(), secretAccessKey: secret.trim() };
    try {
      await makeAdapter(target, keys).probe();
    } catch (e) {
      setBusy(false);
      setError(describe(e, bucketName));
      return;
    }
    const previous = await store.getStorageTarget();
    if (previous && (previous.endpoint !== target.endpoint || previous.bucket !== target.bucket)) {
      // A different bucket: what we knew about the old one does not apply. With no sync record,
      // the first sync uploads every note and keeps both copies only where texts differ.
      await store.transaction(async (tx) => {
        for (const b of await tx.listBases()) await tx.deleteBase(b.path);
      });
    }
    await saveKeys(keys);
    await store.setStorageTarget(target);
    bumpData();
    setSecret('');
    setKeyId('');
    setBusy(false);
    setPhase({ kind: 'connected', target });
    await sync.reload();
  };

  const disconnect = () => {
    Alert.alert(
      'Disconnect storage?',
      'Your notes stay on this iPhone and in the bucket. The keys are removed from this iPhone, and syncing stops until you connect again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () =>
            void (async () => {
              await clearKeys();
              const t = phase.kind === 'connected' ? phase.target : null;
              if (t) {
                setAccount(t.accountId);
                setBucket(t.bucket);
              }
              setPhase({ kind: 'form' });
              await sync.reload();
            })(),
        },
      ],
    );
  };

  if (phase.kind === 'loading') return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  const Label = ({ children }: { children: ReactNode }) => (
    <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>{children}</Text>
  );
  const Hint = ({ children, danger }: { children: ReactNode; danger?: boolean }) => (
    <Text
      style={[type.footnote, styles.hint, { color: danger ? colors.danger : colors.secondary }]}
    >
      {children}
    </Text>
  );
  const InfoRow = ({ label, value }: { label: string; value: string }) => (
    <View style={styles.row}>
      <Text style={[type.body, { color: colors.text }]}>{label}</Text>
      <Text
        style={[type.body, { color: colors.secondary, flex: 1, textAlign: 'right' }]}
        numberOfLines={1}
        ellipsizeMode="middle"
      >
        {value}
      </Text>
    </View>
  );

  if (phase.kind === 'connected') {
    const { status, lastSyncAt } = sync;
    const statusText =
      status.state === 'pending'
        ? 'Syncing…'
        : status.state === 'synced'
          ? 'Synced'
          : status.state === 'offline'
            ? 'Offline, will retry'
            : status.state === 'error'
              ? 'Error'
              : 'Off';
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.bg }}>
        <Label>CLOUDFLARE R2</Label>
        <Section>
          <InfoRow label="Bucket" value={phase.target.bucket} />
          <Separator />
          <InfoRow label="Account" value={phase.target.accountId} />
          <Separator />
          <InfoRow label="Status" value={statusText} />
          <Separator />
          <InfoRow
            label="Last sync"
            value={lastSyncAt ? new Date(lastSyncAt).toLocaleString() : 'Never'}
          />
        </Section>
        {status.state === 'error' ? <Hint danger>{status.reason}</Hint> : null}
        <Section style={{ marginTop: spacing.xl }}>
          <Pressable
            onPress={() => void sync.syncNow('manual')}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}
          >
            <Text style={[type.body, { color: colors.tint }]}>Sync Now</Text>
          </Pressable>
          <Separator />
          <Pressable
            onPress={disconnect}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}
          >
            <Text style={[type.body, { color: colors.danger }]}>Disconnect</Text>
          </Pressable>
        </Section>
        <Hint>
          Notes sync as plain .md files in real folders, so you can open the same bucket from
          Obsidian or VS Code on a computer. Your keys are stored only in this iPhone&apos;s
          Keychain.
        </Hint>
      </ScrollView>
    );
  }

  const field = (
    value: string,
    onChange: (s: string) => void,
    placeholder: string,
    opts: { secure?: boolean; last?: boolean } = {},
  ) => (
    <TextInput
      value={value}
      onChangeText={(s) => {
        onChange(s);
        setError(null);
      }}
      placeholder={placeholder}
      placeholderTextColor={colors.tertiary}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      secureTextEntry={opts.secure}
      textContentType={opts.secure ? 'password' : 'none'}
      autoComplete="off"
      importantForAutofill="no"
      returnKeyType={opts.last ? 'go' : 'next'}
      onSubmitEditing={opts.last ? () => void connect() : undefined}
      clearButtonMode="while-editing"
      style={[type.body, styles.input, { color: colors.text }]}
    />
  );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      style={{ backgroundColor: colors.bg }}
    >
      <Stack.Screen
        options={{
          headerRight: () =>
            busy ? (
              <ActivityIndicator color={colors.secondary} />
            ) : (
              <Pressable disabled={!canConnect} hitSlop={10} onPress={() => void connect()}>
                <Text
                  style={[type.headline, { color: canConnect ? colors.tint : colors.tertiary }]}
                >
                  Connect
                </Text>
              </Pressable>
            ),
        }}
      />
      <Label>BUCKET</Label>
      <Section>
        {field(account, setAccount, 'Account ID or S3 API URL')}
        <Separator />
        {field(
          bucket,
          setBucket,
          parsed?.bucket ? `Bucket name (${parsed.bucket})` : 'Bucket name',
        )}
      </Section>
      {account.trim() && !parsed ? (
        <Hint danger>
          That doesn&apos;t look like an account ID. It is 32 letters and digits, shown on the R2
          overview page.
        </Hint>
      ) : (
        <Hint>
          On the bucket&apos;s Settings page in Cloudflare, copy the S3 API URL and paste it here.
          It contains both the account ID and the bucket name.
        </Hint>
      )}

      <Label>R2 API TOKEN</Label>
      <Section>
        {field(keyId, setKeyId, 'Access Key ID')}
        <Separator />
        {field(secret, setSecret, 'Secret Access Key', { secure: true, last: true })}
      </Section>
      <Hint>
        Copy these from Cloudflare (R2, Manage API tokens) and paste them here. They are saved only
        in this iPhone&apos;s Keychain and are never sent anywhere except to Cloudflare. Don&apos;t
        paste them into a chat or email.
      </Hint>
      {error ? <Hint danger>{error}</Hint> : null}

      <Section style={{ marginTop: spacing.xl }}>
        <Pressable
          disabled={!canConnect}
          onPress={() => void connect()}
          style={({ pressed }) => [
            styles.row,
            styles.center,
            pressed && { backgroundColor: colors.pressed },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={colors.secondary} />
          ) : (
            <Text style={[type.headline, { color: canConnect ? colors.tint : colors.tertiary }]}>
              Test &amp; Connect
            </Text>
          )}
        </Pressable>
      </Section>
      <View style={{ height: 80 }} />
    </ScrollView>
  );
}

function describe(e: unknown, bucket: string): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof AuthError) {
    if (/not found/i.test(msg))
      return `Bucket “${bucket}” was not found in this account. Check the bucket name.`;
    return `Cloudflare refused these keys (${msg}). Check that the token has Object Read & Write access to “${bucket}”.`;
  }
  if (e instanceof TransientError)
    return `Couldn't reach Cloudflare. Check your connection and try again. (${msg})`;
  return `Couldn't connect: ${msg}`;
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.xl, marginBottom: spacing.sm, marginHorizontal: spacing.xxl },
  hint: { marginTop: spacing.sm, marginHorizontal: spacing.xxl, lineHeight: 18 },
  input: { paddingHorizontal: spacing.lg, height: 48 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  center: { justifyContent: 'center' },
});
