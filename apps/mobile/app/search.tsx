/**
 * Search (T069–T070): offline full-text search as you type. iOS-style search field with Cancel,
 * no title bar. Tapping a result opens the note scrolled to the first match, with every match
 * highlighted.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { searchNotes, type SearchHit } from '../src/db/search';
import { useServices } from '../src/state/app';
import { openNote } from '../src/state/routes';
import { EmptyState, Separator } from '../src/ui/components';
import { Icon } from '../src/ui/Icon';
import { iconSize, spacing, useTheme } from '../src/ui/theme';

export default function SearchScreen() {
  const { colors, type } = useTheme();
  const { db } = useServices();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      void searchNotes(db, q).then(
        (h) => alive && setHits(h),
        () => alive && setHits([]),
      );
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, db]);

  const open = (hit: SearchHit) => {
    router.back();
    openNote(hit.id, { find: q.trim() });
  };

  return (
    <View
      style={{ flex: 1, backgroundColor: colors.bg, paddingTop: Math.max(insets.top, spacing.md) }}
    >
      <View style={styles.bar}>
        <View style={[styles.field, { backgroundColor: colors.chip }]}>
          <Icon name="magnifyingglass" size={iconSize.search} color={colors.secondary} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="Search notes"
            placeholderTextColor={colors.secondary}
            returnKeyType="search"
            autoCorrect={false}
            enablesReturnKeyAutomatically
            accessibilityLabel="Search notes"
            style={[type.body, styles.input, { color: colors.text }]}
          />
          {q ? (
            <Pressable accessibilityLabel="Clear search" hitSlop={10} onPress={() => setQ('')}>
              <Icon name="xmark.circle.fill" size={iconSize.search} color={colors.tertiary} />
            </Pressable>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()}>
          <Text style={[type.body, { color: colors.tint }]}>Cancel</Text>
        </Pressable>
      </View>
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={hits}
        keyExtractor={(h) => String(h.id)}
        ItemSeparatorComponent={() => (
          <View style={{ backgroundColor: colors.surface }}>
            <Separator />
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => open(item)}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? colors.pressed : colors.surface },
            ]}
          >
            <Text numberOfLines={1} style={[type.headline, { color: colors.text }]}>
              {item.title}
            </Text>
            <Text
              numberOfLines={2}
              style={[type.subhead, { color: colors.secondary, marginTop: 2 }]}
            >
              {renderSnippet(item.snippet, colors.text)}
            </Text>
            <Text
              numberOfLines={1}
              style={[type.caption, { color: colors.tertiary, marginTop: 2 }]}
            >
              {item.path}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          q.trim() ? <EmptyState icon="magnifyingglass" title="No Results" /> : undefined
        }
      />
    </View>
  );
}

/** Highlights matches marked with \u0001 … \u0002 by the FTS snippet. */
function renderSnippet(snippet: string, highlight: string) {
  return snippet.split('\u0001').map((part, i) => {
    if (i === 0) return part;
    const [hit = '', rest = ''] = part.split('\u0002');
    return (
      <Text key={i}>
        <Text style={{ color: highlight, fontWeight: '600' }}>{hit}</Text>
        {rest}
      </Text>
    );
  });
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    height: 44,
  },
  input: { flex: 1, marginLeft: spacing.sm, paddingVertical: 0 },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
