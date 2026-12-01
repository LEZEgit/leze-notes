/**
 * Note list for one folder (T036): subfolders first, then notes, pinned on top (FR-013), sorted by
 * the chosen order (FR-012).
 */
import { baseName, buildTree, findNode, type NoteSummary, type SortOrder } from '@leze/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bumpData, useLiveQuery, useServices } from '../../src/state/app';
import { usePullToSync } from '../../src/state/sync';
import { SyncStatusBadge } from '../../src/ui/SyncStatus';
import { newFolder, showFolderActions } from '../../src/state/folderActions';
import { showNoteActions } from '../../src/state/noteActions';
import { longPressHaptic } from '../../src/ui/haptics';
import { folderFromParam, folderHref, openNote } from '../../src/state/routes';
import { EmptyState, formatListDate, HeaderButton, Separator } from '../../src/ui/components';
import { Icon } from '../../src/ui/Icon';
import { showActions, showError } from '../../src/ui/prompt';
import { spacing, useTheme, iconSize } from '../../src/ui/theme';

type Row =
  | { kind: 'folder'; path: string; name: string; count: number }
  | { kind: 'note'; note: NoteSummary };

const SORT_LABEL: Record<SortOrder, string> = {
  modified: 'Date Edited',
  created: 'Date Created',
  title: 'Title',
};

export default function FolderScreen() {
  const params = useLocalSearchParams<{ path: string[] }>();
  const folder = folderFromParam(params.path);
  const { colors, type } = useTheme();
  const { notes, store } = useServices();
  const insets = useSafeAreaInsets();
  const pull = usePullToSync();

  const data = useLiveQuery(
    async ({ store: s }) => {
      const settings = await s.getSettings();
      const [list, folders, paths] = await Promise.all([
        s.listNotes({ folderPath: folder, sort: settings.sortOrder }),
        s.listFolders(),
        s.listNotePaths(),
      ]);
      const node = findNode(buildTree({ folders, notePaths: paths }), folder);
      const rows: Row[] = [
        ...(node?.children ?? []).map((c): Row => ({
          kind: 'folder',
          path: c.path,
          name: c.name,
          count: c.totalCount,
        })),
        ...list.map((n): Row => ({ kind: 'note', note: n })),
      ];
      return { rows, sort: settings.sortOrder, noteCount: list.length };
    },
    [folder],
  );

  const newNote = useCallback(async () => {
    try {
      const n = await notes.createNote(folder);
      bumpData();
      openNote(n.id, { isNew: true });
    } catch (e) {
      showError(e);
    }
  }, [notes, folder]);

  const chooseSort = useCallback(() => {
    showActions(
      'Sort Notes By',
      (Object.keys(SORT_LABEL) as SortOrder[]).map((k) => ({
        label: (data?.sort === k ? '✓ ' : '') + SORT_LABEL[k],
        onPress: async () => {
          await store.updateSettings({ sortOrder: k });
          bumpData();
        },
      })),
    );
  }, [data?.sort, store]);

  const title = folder === '' ? 'Notes' : baseName(folder);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <HeaderButton icon="arrow.up.arrow.down" label="Sort" onPress={chooseSort} />
          ),
        }}
      />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        {...pull}
        data={data?.rows ?? []}
        keyExtractor={(r) => (r.kind === 'folder' ? `f:${r.path}` : `n:${r.note.id}`)}
        ItemSeparatorComponent={() => (
          <View style={{ backgroundColor: colors.surface }}>
            <Separator />
          </View>
        )}
        renderItem={({ item }) =>
          item.kind === 'folder' ? (
            <Pressable
              onPress={() => router.push(folderHref(item.path))}
              onLongPress={() =>
                showFolderActions(notes, {
                  path: item.path,
                  name: item.name,
                  totalCount: item.count,
                })
              }
              delayLongPress={350}
              style={({ pressed }) => [
                styles.folderRow,
                { backgroundColor: pressed ? colors.pressed : colors.surface },
              ]}
            >
              <Icon name="folder" size={iconSize.row} color={colors.folder} />
              <Text
                numberOfLines={1}
                style={[type.body, { color: colors.text, flex: 1, marginLeft: spacing.md }]}
              >
                {item.name}
              </Text>
              <Text style={[type.body, { color: colors.secondary, marginRight: spacing.sm }]}>
                {item.count}
              </Text>
              <Icon
                name="chevron.right"
                size={iconSize.chevron}
                color={colors.tertiary}
                weight="semibold"
              />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => openNote(item.note.id)}
              onLongPress={() => {
                longPressHaptic();
                showNoteActions(notes, item.note);
              }}
              delayLongPress={350}
              style={({ pressed }) => [
                styles.noteRow,
                { backgroundColor: pressed ? colors.pressed : colors.surface },
              ]}
            >
              <View style={styles.titleLine}>
                {item.note.pinned ? (
                  <Icon name="pin.fill" size={iconSize.small} color={colors.tint} />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[
                    type.headline,
                    { color: colors.text, flex: 1, marginLeft: item.note.pinned ? 6 : 0 },
                  ]}
                >
                  {item.note.title}
                </Text>
              </View>
              <Text
                numberOfLines={1}
                style={[type.subhead, { color: colors.secondary, marginTop: 2 }]}
              >
                <Text style={{ color: colors.text }}>{formatListDate(item.note.modifiedAt)}</Text>
                {'  '}
                {item.note.snippet || 'No additional text'}
              </Text>
            </Pressable>
          )
        }
        ListEmptyComponent={
          data ? (
            <EmptyState icon="note.text" title="No Notes" message="Tap the pencil to write one." />
          ) : undefined
        }
        ListFooterComponent={<View style={{ height: 100 }} />}
      />
      <View
        style={[
          styles.toolbar,
          {
            paddingBottom: Math.max(insets.bottom, 12),
            backgroundColor: colors.bg,
            borderTopColor: colors.separator,
          },
        ]}
      >
        <HeaderButton
          icon="folder.badge.plus"
          label={folder ? 'New subfolder' : 'New folder'}
          onPress={() => void newFolder(notes, folder)}
        />
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text style={[type.footnote, { color: colors.secondary }]}>
            {data ? `${data.noteCount} ${data.noteCount === 1 ? 'Note' : 'Notes'}` : ''}
          </Text>
          <SyncStatusBadge compact />
        </View>
        <HeaderButton icon="square.and.pencil" label="New note" onPress={() => void newNote()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  folderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.lg,
  },
  noteRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  titleLine: { flexDirection: 'row', alignItems: 'center' },
  toolbar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
