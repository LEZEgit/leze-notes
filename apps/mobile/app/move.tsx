/**
 * Folder picker (T037) for moving a note (`?note=<id>`) or a folder (`?folder=<path>`).
 */
import { buildTree, flattenTree, isInside, parentPath } from '@leze/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { bumpData, useLiveQuery, useServices } from '../src/state/app';
import { Separator } from '../src/ui/components';
import { success } from '../src/ui/haptics';
import { Icon } from '../src/ui/Icon';
import { showError } from '../src/ui/prompt';
import { spacing, useTheme, iconSize } from '../src/ui/theme';

export default function MoveScreen() {
  const params = useLocalSearchParams<{ note?: string; folder?: string }>();
  const { colors, type } = useTheme();
  const { notes, store } = useServices();

  const data = useLiveQuery(async () => {
    const [folders, paths] = await Promise.all([store.listFolders(), store.listNotePaths()]);
    const rows = flattenTree(buildTree({ folders, notePaths: paths }), () => false);
    const current = params.note
      ? ((await store.getNote(Number(params.note)))?.folderPath ?? null)
      : params.folder !== undefined
        ? parentPath(params.folder)
        : null;
    return { rows, current };
  }, [params.note, params.folder]);

  const choose = async (dest: string) => {
    try {
      if (params.note) await notes.moveNote(Number(params.note), dest);
      else if (params.folder !== undefined) await notes.moveFolder(params.folder, dest);
      success();
      bumpData();
      router.back();
    } catch (e) {
      showError(e);
    }
  };

  const options = [
    { path: '', name: 'Notes', depth: 0 },
    ...(data?.rows ?? []).map((r) => ({ path: r.node.path, name: r.node.name, depth: r.depth + 1 })),
  ].filter((o) => params.folder === undefined || !isInside(o.path, params.folder));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable hitSlop={10} onPress={() => router.back()}>
              <Text style={[type.body, { color: colors.tint }]}>Cancel</Text>
            </Pressable>
          ),
        }}
      />
      <FlatList
        // The modal header floats over the content on iOS; this insets the list below it.
        contentInsetAdjustmentBehavior="automatic"
        data={options}
        keyExtractor={(o) => o.path || '~'}
        ItemSeparatorComponent={() => (
          <View style={{ backgroundColor: colors.surface }}>
            <Separator inset={52} />
          </View>
        )}
        renderItem={({ item }) => {
          const here = item.path === data?.current;
          return (
            <Pressable
              disabled={here}
              onPress={() => void choose(item.path)}
              style={({ pressed }) => [
                styles.row,
                { paddingLeft: spacing.lg + item.depth * 18, backgroundColor: pressed ? colors.pressed : colors.surface },
              ]}
            >
              <Icon name={item.path === '' ? 'tray' : 'folder'} size={iconSize.row} color={here ? colors.tertiary : colors.folder} />
              <Text numberOfLines={1} style={[type.body, { color: here ? colors.tertiary : colors.text, marginLeft: spacing.md, flex: 1 }]}>
                {item.name}
              </Text>
              {here ? <Text style={[type.footnote, { color: colors.tertiary }]}>Current</Text> : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingRight: spacing.lg } });
