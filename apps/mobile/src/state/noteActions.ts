import type { NoteService, NoteSummary } from '@leze/core';
import { router } from 'expo-router';
import { bumpData } from './app';
import { promptText, showActions, showError } from '../ui/prompt';

/** The long-press / "…" menu for a note. */
export function showNoteActions(
  notes: NoteService,
  note: Pick<NoteSummary, 'id' | 'title' | 'pinned'>,
  opts: { onDeleted?: () => void } = {},
) {
  showActions(note.title, [
    {
      label: note.pinned ? 'Unpin' : 'Pin',
      onPress: async () => {
        await notes.setPinned(note.id, !note.pinned);
        bumpData();
      },
    },
    {
      label: 'Rename',
      onPress: async () => {
        const title = await promptText('Rename Note', { defaultValue: note.title });
        if (!title) return;
        try {
          await notes.renameNote(note.id, title);
          bumpData();
        } catch (e) {
          showError(e);
        }
      },
    },
    { label: 'Move', onPress: () => router.push({ pathname: '/move', params: { note: String(note.id) } }) },
    {
      label: 'Delete',
      destructive: true,
      onPress: async () => {
        await notes.trashNote(note.id);
        bumpData();
        opts.onDeleted?.();
      },
    },
  ]);
}
