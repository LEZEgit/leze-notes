/**
 * Journal folder setting (T030, Settings.journal_folder).
 */
import { isValidPath, normalizePath } from '@leze/core';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { bumpData, useServices } from '../../src/state/app';
import { Section } from '../../src/ui/components';
import { spacing, useTheme } from '../../src/ui/theme';

export default function JournalFolderScreen() {
  const { colors, type } = useTheme();
  const { store } = useServices();
  const [value, setValue] = useState('');

  useEffect(() => {
    void store.getSettings().then((s) => setValue(s.journalFolder));
  }, [store]);

  const normalized = normalizePath(value.trim());
  const valid = normalized !== '' && isValidPath(normalized);

  const save = async () => {
    if (!valid) return;
    await store.updateSettings({ journalFolder: normalized });
    bumpData();
    router.back();
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.bg }}
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable disabled={!valid} hitSlop={10} onPress={() => void save()}>
              <Text style={[type.headline, { color: valid ? colors.tint : colors.tertiary }]}>
                Save
              </Text>
            </Pressable>
          ),
        }}
      />
      <Text style={[type.footnote, styles.label, { color: colors.secondary }]}>
        FOLDER FOR DAILY NOTES
      </Text>
      <Section>
        <TextInput
          value={value}
          onChangeText={setValue}
          autoFocus
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          placeholder="Journal"
          placeholderTextColor={colors.tertiary}
          clearButtonMode="while-editing"
          style={[type.body, styles.input, { color: colors.text }]}
        />
      </Section>
      <Text
        style={[
          type.footnote,
          styles.hint,
          { color: valid || !value ? colors.secondary : colors.danger },
        ]}
      >
        {valid || !value
          ? `Daily notes go to ${normalized || 'Journal'}/YYYY/YYYY-MM-DD.md. Use / for a nested folder. Existing daily notes are not moved.`
          : 'Folder names cannot contain \\ : * ? " < > | or end with a dot or space.'}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.xl, marginBottom: spacing.sm, marginHorizontal: spacing.xxl },
  input: { paddingHorizontal: spacing.lg, height: 48 },
  hint: { marginTop: spacing.sm, marginHorizontal: spacing.xxl, lineHeight: 18 },
});
