/**
 * Sync status (T054, FR-026): synced / syncing / offline / error with the reason and a retry.
 */
import { router } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSync } from '../state/sync';
import { Icon } from './Icon';
import { iconSize, useTheme } from './theme';

/** `compact` drops the "Synced" / "On this iPhone" text under a note count; problems still show. */
export function SyncStatusBadge({ compact = false }: { compact?: boolean }) {
  const { status, syncNow } = useSync();
  const { colors, type } = useTheme();

  if (compact && (status.state === 'off' || status.state === 'synced')) return null;
  if (status.state === 'off') {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/settings/storage')}
        hitSlop={8}
      >
        <Text style={[type.footnote, { color: colors.secondary }]}>On this iPhone</Text>
      </Pressable>
    );
  }

  const content = (() => {
    switch (status.state) {
      case 'pending':
        return (
          <>
            <ActivityIndicator size="small" color={colors.secondary} />
            <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>Syncing…</Text>
          </>
        );
      case 'synced':
        return (
          <>
            <Icon name="checkmark.icloud" size={iconSize.small + 2} color={colors.secondary} />
            <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>Synced</Text>
          </>
        );
      case 'offline':
        return (
          <>
            <Icon name="icloud.slash" size={iconSize.small + 2} color={colors.secondary} />
            <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>Offline</Text>
          </>
        );
      case 'error':
        return (
          <>
            <Icon name="exclamationmark.icloud" size={iconSize.small + 2} color={colors.danger} />
            <Text style={[type.footnote, styles.label, { color: colors.danger }]}>Sync error</Text>
          </>
        );
    }
  })();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sync status: ${status.state}. Tap to sync now.`}
      hitSlop={8}
      onPress={() => {
        if (status.state === 'error') {
          Alert.alert("Couldn't sync", status.reason, [
            { text: 'Storage Settings', onPress: () => router.push('/settings/storage') },
            { text: 'Try Again', onPress: () => void syncNow('manual') },
          ]);
        } else void syncNow('manual');
      }}
    >
      <View style={styles.row}>{content}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { marginLeft: 6 },
});
