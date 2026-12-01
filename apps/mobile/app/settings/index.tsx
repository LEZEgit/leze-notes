/**
 * Settings: journal folder (T030), storage (T052); app lock arrives with T072.
 */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLiveQuery } from '../../src/state/app';
import { useSync } from '../../src/state/sync';
import { Section, Separator } from '../../src/ui/components';
import { Icon } from '../../src/ui/Icon';
import { spacing, useTheme, iconSize } from '../../src/ui/theme';

export default function SettingsScreen() {
  const { colors, type } = useTheme();
  const settings = useLiveQuery(({ store }) => store.getSettings());
  const target = useLiveQuery(({ store }) => store.getStorageTarget());
  const sync = useSync();

  const Row = ({
    label,
    value,
    onPress,
    disabled,
  }: {
    label: string;
    value?: ReactNode;
    onPress?: () => void;
    disabled?: boolean;
  }) => (
    <Pressable
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}
    >
      <Text style={[type.body, { color: disabled ? colors.tertiary : colors.text, flex: 1 }]}>
        {label}
      </Text>
      {value !== undefined ? (
        <Text style={[type.body, { color: colors.secondary, marginRight: spacing.sm }]}>
          {value}
        </Text>
      ) : null}
      {onPress && !disabled ? (
        <Icon
          name="chevron.right"
          size={iconSize.chevron}
          color={colors.tertiary}
          weight="semibold"
        />
      ) : null}
    </Pressable>
  );

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.bg }}>
      <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>JOURNAL</Text>
      <Section>
        <Row
          label="Journal Folder"
          value={settings?.journalFolder}
          onPress={() => router.push('/settings/journal')}
        />
      </Section>
      <Text style={[type.footnote, styles.hint, { color: colors.secondary }]}>
        Today opens {settings?.journalFolder ?? 'Journal'}/YYYY/YYYY-MM-DD.md, creating it if
        needed.
      </Text>

      <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>SYNC</Text>
      <Section>
        <Row
          label="Storage"
          value={
            sync.status.state === 'off' ? 'Not connected' : (target?.bucket ?? 'Cloudflare R2')
          }
          onPress={() => router.push('/settings/storage')}
        />
      </Section>
      <Text style={[type.footnote, styles.hint, { color: colors.secondary }]}>
        {sync.status.state === 'off'
          ? 'Notes are saved only on this iPhone. Connect your Cloudflare R2 bucket to back them up and open them on a computer.'
          : 'Notes sync with your R2 bucket as plain .md files.'}
      </Text>

      <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>PRIVACY</Text>
      <Section>
        <Row label="Lock with Face ID" value="Coming soon" disabled />
      </Section>

      <Section style={{ marginTop: spacing.xxl }}>
        <Row label="Version" value={Constants.expoConfig?.version ?? '—'} />
        <Separator />
        <Row label="Recently Deleted" onPress={() => router.push('/trash')} />
      </Section>
      <View style={{ height: 60 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.xl, marginBottom: spacing.sm, marginHorizontal: spacing.xxl },
  hint: { marginTop: spacing.sm, marginHorizontal: spacing.xxl },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: spacing.lg },
});
