/**
 * Formatting bar shown above the keyboard (T028). Sends `format` messages to the editor.
 */
import type { FormatOp } from '@leze/editor/src/protocol';
import type { SFSymbol } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { tap } from '../ui/haptics';
import { useTheme, iconSize } from '../ui/theme';

/** Height of the bar; the editor screen shrinks the WebView by this much above the keyboard. */
export const FORMAT_BAR_HEIGHT = 50;

const BUTTONS: { op: FormatOp; icon: SFSymbol; label: string }[] = [
  { op: 'checkbox', icon: 'checklist', label: 'Checklist' },
  { op: 'heading', icon: 'textformat.size', label: 'Heading' },
  { op: 'bold', icon: 'bold', label: 'Bold' },
  { op: 'italic', icon: 'italic', label: 'Italic' },
  { op: 'list', icon: 'list.bullet', label: 'Bulleted list' },
  { op: 'link', icon: 'link', label: 'Link' },
  { op: 'code', icon: 'chevron.left.forwardslash.chevron.right', label: 'Code' },
];

export type ImageSource = 'library' | 'camera';

const IMAGE_BUTTONS: { source: ImageSource; icon: SFSymbol; label: string }[] = [
  { source: 'library', icon: 'photo.on.rectangle', label: 'Add photo' },
  { source: 'camera', icon: 'camera', label: 'Take photo' },
];

export function FormatToolbar({
  active,
  onFormat,
  onImage,
  onDone,
}: {
  active: FormatOp[];
  onFormat: (op: FormatOp) => void;
  onImage?: (source: ImageSource) => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.separator }]}
    >
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
      >
        {onImage
          ? IMAGE_BUTTONS.map((b) => (
              <Pressable
                key={b.source}
                accessibilityRole="button"
                accessibilityLabel={b.label}
                onPress={() => {
                  tap();
                  onImage(b.source);
                }}
                style={({ pressed }) => [styles.btn, pressed && { backgroundColor: colors.chip }]}
              >
                <Icon name={b.icon} size={iconSize.toolbar} color={colors.text} />
              </Pressable>
            ))
          : null}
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
              <Icon name={b.icon} size={iconSize.toolbar} color={on ? colors.tint : colors.text} />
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
        <Icon
          name="keyboard.chevron.compact.down"
          size={iconSize.toolbar}
          color={colors.secondary}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: FORMAT_BAR_HEIGHT,
    paddingHorizontal: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  btn: {
    width: 46,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 1,
  },
});
