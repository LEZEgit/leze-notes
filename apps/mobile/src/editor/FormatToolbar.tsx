/**
 * Formatting bar shown above the keyboard (T028). Sends `format` messages to the editor.
 */
import type { FormatOp } from '@leze/editor/src/protocol';
import type { SFSymbol } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { tap } from '../ui/haptics';
import { useTheme } from '../ui/theme';

const BUTTONS: { op: FormatOp; icon: SFSymbol; label: string }[] = [
  { op: 'checkbox', icon: 'checklist', label: 'Checklist' },
  { op: 'heading', icon: 'textformat.size', label: 'Heading' },
  { op: 'bold', icon: 'bold', label: 'Bold' },
  { op: 'italic', icon: 'italic', label: 'Italic' },
  { op: 'list', icon: 'list.bullet', label: 'Bulleted list' },
  { op: 'link', icon: 'link', label: 'Link' },
  { op: 'code', icon: 'chevron.left.forwardslash.chevron.right', label: 'Code' },
];

export function FormatToolbar({
  active,
  onFormat,
  onDone,
}: {
  active: FormatOp[];
  onFormat: (op: FormatOp) => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.separator }]}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
        {BUTTONS.map((b) => {
          const on = active.includes(b.op);
          return (
            <Pressable
              key={b.op}
              accessibilityRole="button"
              accessibilityLabel={b.label}
              accessibilityState={{ selected: on }}
              onPress={() => {
                tap();
                onFormat(b.op);
              }}
              style={({ pressed }) => [
                styles.btn,
                (pressed || on) && { backgroundColor: colors.chip },
              ]}
            >
              <Icon name={b.icon} size={19} color={on ? colors.tint : colors.text} />
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hide keyboard"
        onPress={onDone}
        style={({ pressed }) => [styles.btn, pressed && { backgroundColor: colors.chip }]}
      >
        <Icon name="keyboard.chevron.compact.down" size={20} color={colors.secondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    paddingHorizontal: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  btn: {
    width: 44,
    height: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 1,
  },
});
