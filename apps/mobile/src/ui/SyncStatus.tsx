/**
 * Sync status (T054, FR-026): synced / syncing / offline / error with the reason and a retry.
 */
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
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
        accessibilityLabel="Notes are only on this iPhone. Tap to connect storage."
        onPress={() => router.push('/settings/storage')}
        hitSlop={8}
        style={({ pressed }) => pressed && { opacity: 0.6 }}
      >
        <Pill>
          <Icon name="iphone" size={iconSize.small + 2} color={colors.secondary} />
          <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>
            On this iPhone
          </Text>
        </Pill>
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
      style={({ pressed }) => pressed && { opacity: 0.6 }}
      onPress={() => {
        if (status.state === 'error') {
          Alert.alert("Couldn't sync", status.reason, [
            { text: 'Storage Settings', onPress: () => router.push('/settings/storage') },
            { text: 'Try Again', onPress: () => void syncNow('manual') },
          ]);
        } else void syncNow('manual');
      }}
    >
      {compact ? <View style={styles.row}>{content}</View> : <Pill>{content}</Pill>}
    </Pressable>
  );
}

/** A capsule that reads as a button: Liquid Glass on iOS 26, a hairline outline elsewhere. */
function Pill({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  if (isLiquidGlassAvailable()) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={[styles.row, styles.pill]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        styles.row,
        styles.pill,
        {
          backgroundColor: colors.surface,
          borderColor: colors.separator,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: { paddingHorizontal: 14, height: 34, borderRadius: 17, overflow: 'hidden' },
  label: { marginLeft: 6 },
});
