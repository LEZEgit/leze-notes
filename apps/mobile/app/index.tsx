/**
 * Home: full-screen collapsible folder tree (FR-011) with a one-tap Today button (FR-014).
 */
import { buildTree, flattenTree, type FlatRow } from '@leze/core';
import { router, Stack } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bumpData, useLiveQuery, useServices } from '../src/state/app';
import { usePullToSync } from '../src/state/sync';
import { SyncStatusBadge } from '../src/ui/SyncStatus';
import { folderHref, openNote } from '../src/state/routes';
import { HeaderButton, Separator } from '../src/ui/components';
import { tap } from '../src/ui/haptics';
import { Icon } from '../src/ui/Icon';
import { showError } from '../src/ui/prompt';
import { newFolder, showFolderActions } from '../src/state/folderActions';
import { spacing, useTheme, iconSize } from '../src/ui/theme';
import { dailyNoteTitle } from '@leze/core';

const INDENT = 18;

export default function Home() {
  const { colors, type } = useTheme();
  const { notes } = useServices();
  const insets = useSafeAreaInsets();

  const pull = usePullToSync();
  const data = useLiveQuery(async ({ store }) => {
    const [folders, notePaths] = await Promise.all([store.listFolders(), store.listNotePaths()]);
    const root = buildTree({ folders, notePaths });
    return { root, rows: flattenTree(root) };
  });

  const openToday = useCallback(async () => {
    try {
      tap();
      const n = await notes.openOrCreateToday();
      bumpData();
      openNote(n.id, { isNew: n.body === '' });
    } catch (e) {
      showError(e);
    }
  }, [notes]);

  const addFolder = useCallback((parent: string) => void newFolder(notes, parent), [notes]);

  const newNote = useCallback(async () => {
    try {
      const n = await notes.createNote('');
      bumpData();
      openNote(n.id, { isNew: true });
    } catch (e) {
      showError(e);
    }
  }, [notes]);

  const folderActions = useCallback(
    (row: FlatRow) =>
      showFolderActions(notes, {
        path: row.node.path,
        name: row.node.name,
        totalCount: row.node.totalCount,
      }),
    [notes],
  );

  const toggle = useCallback(
    async (row: FlatRow) => {
      tap();
      await notes.setFolderCollapsed(row.node.path, !row.node.collapsed);
      bumpData();
    },
    [notes],
  );

  const rootCount = data?.root.noteCount ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <HeaderButton
                icon="magnifyingglass"
                label="Search"
                onPress={() => router.push('/search')}
              />
              <HeaderButton
                icon="gearshape"
                label="Settings"
                onPress={() => router.push('/settings')}
              />
            </View>
          ),
        }}
      />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        {...pull}
        data={data?.rows ?? []}
        keyExtractor={(r) => r.node.path}
        ListHeaderComponent={
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open today's journal note"
              onPress={openToday}
              style={({ pressed }) => [
                styles.today,
                { backgroundColor: colors.tint, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Icon name="sun.max.fill" size={iconSize.row} color="#fff" />
              <View style={{ marginLeft: spacing.md, flex: 1 }}>
                <Text style={[type.headline, { color: '#fff' }]}>Today</Text>
                <Text style={[type.footnote, { color: 'rgba(255,255,255,0.85)' }]}>
                  {dailyNoteTitle(new Date())}
                </Text>
              </View>
              <Icon
                name="chevron.right"
                size={iconSize.chevron}
                color="rgba(255,255,255,0.85)"
                weight="semibold"
              />
            </Pressable>
            <Text style={[type.footnote, styles.sectionLabel, { color: colors.secondary }]}>
              FOLDERS
            </Text>
            <View style={[styles.groupTop, { backgroundColor: colors.surface }]}>
              <FolderRowView
                name="Notes"
                icon="tray"
                count={rootCount}
                depth={0}
                onPress={() => router.push(folderHref(''))}
              />
            </View>
          </View>
        }
        ItemSeparatorComponent={() => (
          <View style={{ backgroundColor: colors.surface, marginHorizontal: spacing.lg }}>
            <Separator inset={52} />
          </View>
        )}
        renderItem={({ item, index }) => (
          <View
            style={[
              { backgroundColor: colors.surface, marginHorizontal: spacing.lg },
              index === 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.separator,
              },
              index === (data?.rows.length ?? 0) - 1 && styles.groupBottom,
            ]}
          >
            <FolderRowView
              name={item.node.name}
              icon="folder"
              count={item.node.totalCount}
              depth={item.depth}
              expandable={item.node.children.length > 0}
              collapsed={item.node.collapsed}
              onToggle={() => void toggle(item)}
              onPress={() => router.push(folderHref(item.node.path))}
              onLongPress={() => folderActions(item)}
            />
          </View>
        )}
        ListFooterComponent={
          <View style={{ paddingBottom: 120 }}>
            <View
              style={[
                styles.groupTop,
                styles.groupBottom,
                { backgroundColor: colors.surface, marginTop: spacing.xl },
              ]}
            >
              <FolderRowView
                name="Recently Deleted"
                icon="trash"
                depth={0}
                onPress={() => router.push('/trash')}
              />
            </View>
            {data && data.rows.length === 0 ? (
              <Text
                style={[
                  type.footnote,
                  { color: colors.tertiary, textAlign: 'center', marginTop: spacing.lg },
                ]}
              >
                Tap the folder button below to create your first folder.
              </Text>
            ) : null}
          </View>
        }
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
        <HeaderButton icon="folder.badge.plus" label="New folder" onPress={() => addFolder('')} />
        <SyncStatusBadge />
        <HeaderButton icon="square.and.pencil" label="New note" onPress={() => void newNote()} />
      </View>
    </View>
  );
}

function FolderRowView({
  name,
  icon,
  count,
  depth,
  expandable,
  collapsed,
  onToggle,
  onPress,
  onLongPress,
}: {
  name: string;
  icon: 'folder' | 'tray' | 'trash';
  count?: number;
  depth: number;
  expandable?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors, type } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? name : `${name}, ${count} notes`}
      accessibilityHint={expandable ? (collapsed ? 'Collapsed' : 'Expanded') : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.row,
        { paddingLeft: spacing.sm + depth * INDENT },
        pressed && { backgroundColor: colors.pressed },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={collapsed ? `Expand ${name}` : `Collapse ${name}`}
        disabled={!expandable}
        hitSlop={8}
        onPress={onToggle}
        style={styles.chevron}
      >
        {expandable ? (
          <View style={{ transform: [{ rotate: collapsed ? '0deg' : '90deg' }] }}>
            <Icon
              name="chevron.right"
              size={iconSize.chevron}
              color={colors.tertiary}
              weight="semibold"
            />
          </View>
        ) : null}
      </Pressable>
      <Icon name={icon} size={iconSize.row} color={colors.folder} />
      <Text
        numberOfLines={1}
        style={[type.body, { color: colors.text, flex: 1, marginLeft: spacing.md }]}
      >
        {name}
      </Text>
      <Text style={[type.body, { color: colors.secondary, marginRight: spacing.sm }]}>{count}</Text>
      <Icon
        name="chevron.right"
        size={iconSize.chevron}
        color={colors.tertiary}
        weight="semibold"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  today: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    borderRadius: 12,
  },
  sectionLabel: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.lg + spacing.lg,
  },
  groupTop: {
    marginHorizontal: spacing.lg,
    borderRadius: 10,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  groupBottom: { borderBottomLeftRadius: 10, borderBottomRightRadius: 10, paddingBottom: 0 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingRight: spacing.lg },
  chevron: { width: 24, alignItems: 'center', justifyContent: 'center' },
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
