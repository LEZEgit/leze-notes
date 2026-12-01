/**
 * Recently Deleted (T038, FR-004): notes stay here for 30 days on the phone, then are purged.
 */
import { TRASH_RETENTION_DAYS, type NoteSummary } from '@leze/core';
import { Stack } from 'expo-router';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { bumpData, useLiveQuery, useServices } from '../src/state/app';
import { EmptyState, Separator } from '../src/ui/components';
import { showActions } from '../src/ui/prompt';
import { success } from '../src/ui/haptics';
import { spacing, useTheme } from '../src/ui/theme';

export default function TrashScreen() {
  const { colors, type } = useTheme();
  const { notes } = useServices();
  const items = useLiveQuery(async ({ store }) => {
    const all = await store.listAllNotes();
    const deletedAt = new Map(all.map((n) => [n.id, n.deletedAt]));
    return (await store.listTrash()).map((n) => ({ ...n, deletedAt: deletedAt.get(n.id) ?? Date.now() }));
  });

  const daysLeft = (deletedAt: number) =>
    Math.max(0, TRASH_RETENTION_DAYS - Math.floor((Date.now() - deletedAt) / 86_400_000));

  const act = (n: NoteSummary) =>
    showActions(n.title, [
      {
        label: 'Recover',
        onPress: async () => {
          await notes.restoreNote(n.id);
          success();
          bumpData();
        },
      },
      {
        label: 'Delete Now',
        destructive: true,
        onPress: async () => {
          await notes.deleteForever(n.id);
          bumpData();
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerRight: () =>
            items && items.length > 0 ? (
              <Pressable
                hitSlop={10}
                onPress={() =>
                  Alert.alert('Delete All?', 'These notes will be deleted immediately. This can’t be undone.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete All',
                      style: 'destructive',
                      onPress: async () => {
                        await notes.emptyTrash();
                        bumpData();
                      },
                    },
                  ])
                }
              >
                <Text style={[type.body, { color: colors.danger }]}>Delete All</Text>
              </Pressable>
            ) : null,
        }}
      />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={items ?? []}
        keyExtractor={(n) => String(n.id)}
        ListHeaderComponent={
          items && items.length > 0 ? (
            <Text style={[type.footnote, { color: colors.secondary, margin: spacing.lg }]}>
              Notes are kept here for {TRASH_RETENTION_DAYS} days, then deleted. Tap a note to recover it.
            </Text>
          ) : undefined
        }
        ItemSeparatorComponent={() => (
          <View style={{ backgroundColor: colors.surface }}>
            <Separator />
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => act(item)}
            style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.pressed : colors.surface }]}
          >
            <Text numberOfLines={1} style={[type.headline, { color: colors.text }]}>
              {item.title}
            </Text>
            <Text numberOfLines={1} style={[type.subhead, { color: colors.secondary, marginTop: 2 }]}>
              {item.folderPath || 'Notes'} · {daysLeft(item.deletedAt)} days left
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={items ? <EmptyState icon="trash" title="No Recently Deleted Notes" /> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({ row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md } });
