import type { NoteService } from '@leze/core';
import { router } from 'expo-router';
import { bumpData } from './app';
import { longPressHaptic, warn } from '../ui/haptics';
import { promptText, showActions, showError } from '../ui/prompt';

/** Prompts for a name and creates a folder inside `parent`. */
export async function newFolder(notes: NoteService, parent: string) {
  const name = await promptText('New Folder', {
    message: parent ? `Inside “${parent}”` : undefined,
    okLabel: 'Create',
  });
  if (!name) return;
  try {
    await notes.createFolder(parent, name);
    if (parent) await notes.setFolderCollapsed(parent, false);
    bumpData();
  } catch (e) {
    showError(e);
  }
}

/** The long-press menu for a folder (home tree and note lists). */
export function showFolderActions(
  notes: NoteService,
  folder: { path: string; name: string; totalCount: number },
) {
  longPressHaptic();
  const { path, name, totalCount } = folder;
  showActions(name, [
    { label: 'New Subfolder', onPress: () => void newFolder(notes, path) },
    {
      label: 'Rename',
      onPress: async () => {
        const next = await promptText('Rename Folder', { defaultValue: name });
        if (!next) return;
        try {
          await notes.renameFolder(path, next);
          bumpData();
        } catch (e) {
          showError(e);
        }
      },
    },
    { label: 'Move', onPress: () => router.push({ pathname: '/move', params: { folder: path } }) },
    {
      label: totalCount
        ? `Delete (${totalCount} ${totalCount === 1 ? 'note' : 'notes'} to Recently Deleted)`
        : 'Delete',
      destructive: true,
      onPress: async () => {
        warn();
        await notes.deleteFolder(path);
        bumpData();
      },
    },
  ]);
}
