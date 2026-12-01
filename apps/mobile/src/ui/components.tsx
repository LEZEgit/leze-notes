/** Small shared building blocks with iOS styling. */
import type { SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon } from './Icon';
import { iconSize, spacing, useTheme } from './theme';

export function HeaderButton({
  icon,
  label,
  onPress,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.5 }]}
    >
      <Icon name={icon} size={iconSize.header} color={colors.tint} />
    </Pressable>
  );
}

export function EmptyState({ icon, title, message }: { icon: SFSymbol; title: string; message?: string }) {
  const { colors, type } = useTheme();
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={52} color={colors.tertiary} />
      <Text style={[type.headline, { color: colors.secondary, marginTop: spacing.md }]}>{title}</Text>
      {message ? (
        <Text style={[type.subhead, { color: colors.tertiary, marginTop: spacing.xs, textAlign: 'center' }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

export function Section({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.section, { backgroundColor: colors.surface }, style]}>{children}</View>;
}

export function Separator({ inset = spacing.lg }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: inset }} />;
}

/** "3 days ago"-style relative date for list rows, falling back to a short date. */
export function formatListDate(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const today = new Date(now);
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const yesterday = new Date(now - 86_400_000);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (now - ms < 6 * 86_400_000) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

const styles = StyleSheet.create({
  headerBtn: { paddingHorizontal: 4, paddingVertical: 2 },
  empty: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, marginTop: 60 },
  section: { borderRadius: 10, overflow: 'hidden', marginHorizontal: spacing.lg },
});
