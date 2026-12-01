/**
 * Search (T069–T070 basic version): offline full-text search as you type.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { searchNotes, type SearchHit } from '../src/db/search';
import { useServices } from '../src/state/app';
import { openNote } from '../src/state/routes';
import { EmptyState, Separator } from '../src/ui/components';
import { Icon } from '../src/ui/Icon';
import { spacing, useTheme, iconSize } from '../src/ui/theme';

export default function SearchScreen() {
  const { colors, type } = useTheme();
  const { db } = useServices();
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

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={[styles.field, { backgroundColor: colors.chip }]}>
            <Icon name="magnifyingglass" size={iconSize.search} color={colors.secondary} />
            <TextInput
              autoFocus
              value={q}
              onChangeText={setQ}
              placeholder="Search notes"
              placeholderTextColor={colors.secondary}
              clearButtonMode="while-editing"
              returnKeyType="search"
              style={[type.body, styles.input, { color: colors.text }]}
            />
          </View>
        }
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
            onPress={() => {
              router.back();
              openNote(item.id);
            }}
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
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    height: 38,
  },
  input: { flex: 1, marginLeft: spacing.sm, paddingVertical: 0 },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
