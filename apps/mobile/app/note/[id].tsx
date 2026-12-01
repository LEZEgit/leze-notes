/**
 * Editor screen (T026): full-screen live-preview editor, autosave (FR-003), title from the first
 * line while a new note's first line is being typed (FR-005).
 */
import { joinPath, normalizePath, type Note } from '@leze/core';
import type { FormatOp } from '@leze/editor/src/protocol';
import {
  router,
  Stack,
  useLocalSearchParams,
  useNavigation,
  type NativeStackNavigationProp,
} from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { MarkdownEditor, type MarkdownEditorHandle } from '../../src/editor/MarkdownEditor';
import { FORMAT_BAR_HEIGHT, FormatToolbar, type ImageSource } from '../../src/editor/FormatToolbar';
import { folderUri } from '../../src/platform/attachmentFiles';
import {
  addFromCamera,
  addFromClipboard,
  addFromLibrary,
  CameraPermissionDenied,
} from '../../src/state/attachments';
import { bumpData, useDataVersion, useServices } from '../../src/state/app';
import { useSync } from '../../src/state/sync';
import { showNoteActions } from '../../src/state/noteActions';
import { openNote } from '../../src/state/routes';
import { HeaderButton } from '../../src/ui/components';
import { useKeyboardHeight } from '../../src/ui/useKeyboard';
import { useTheme } from '../../src/ui/theme';

/** True once some line with text has been ended with Enter: the first line is final. */
const firstLineDone = (text: string) => /\S[^\n]*\n/.test(text);

export default function NoteScreen() {
  const params = useLocalSearchParams<{ id: string; new?: string; find?: string }>();
  const noteId = Number(params.id);
  const isNew = params.new === '1';
  const { notes, store } = useServices();
  const { colors, type } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const editor = useRef<MarkdownEditorHandle>(null);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const retitle = useRef(isNew);
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [pinned, setPinned] = useState(false);
  const [formats, setFormats] = useState<FormatOp[]>([]);
  const keyboard = useKeyboardHeight();
  const { syncSoon } = useSync();
  /** The text the editor shows, as far as we know (last load, save or remote replace). */
  const shown = useRef<string | null>(null);
  const dataVersion = useDataVersion((s) => s.version);

  useEffect(() => {
    let alive = true;
    void store.getNote(noteId).then((n) => {
      if (!alive || !n) return;
      shown.current = n.body;
      setNote(n);
      setTitle(n.title);
      setPinned(n.pinned);
    });
    return () => {
      alive = false;
    };
  }, [noteId, store]);

  const onText = useCallback(
    (text: string) => {
      shown.current = text;
      const shouldRetitle = retitle.current;
      if (shouldRetitle && firstLineDone(text)) retitle.current = false;
      // Saves run strictly in order; each is one SQLite transaction (constitution I).
      saving.current = saving.current
        .then(() => notes.saveNote(noteId, text, { retitle: shouldRetitle }))
        .then((n) => {
          setTitle(n.title);
          syncSoon();
        })
        .catch((e: unknown) => console.warn('save failed', e));
    },
    [notes, noteId, syncSoon],
  );

  // T059: a sync pulled a newer version of this note from another device. Send our pending text
  // first; if the note is still clean afterwards, show the pulled text in place.
  useEffect(() => {
    if (!note || dataVersion === 0) return;
    let alive = true;
    void (async () => {
      const peek = await store.getNote(noteId);
      if (!alive || !peek || peek.dirty || peek.body === shown.current) return;
      await editor.current?.flush(300);
      await saving.current;
      const n = await store.getNote(noteId);
      if (!alive || !n || n.dirty || n.body === shown.current) return;
      editor.current?.replace(n.body);
      shown.current = n.body;
      setTitle(n.title);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion]);

  // Flush when the app goes to the background (FR-003). The WebView also flushes on hide.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') void editor.current?.flush();
    });
    return () => sub.remove();
  }, []);

  // Leaving the screen: flush as soon as the pop transition (or swipe back) starts, while the
  // WebView is still alive to deliver the last text. Also flush when another screen covers it.
  useEffect(() => {
    const flush = () => void editor.current?.flush(500);
    const offTransition = navigation.addListener('transitionStart', (e) => {
      if (e.data.closing) flush();
    });
    const offBlur = navigation.addListener('blur', flush);
    // After the screen is gone: wait for pending saves, discard an empty new note (like Apple
    // Notes) and refresh the lists.
    const offRemoved = navigation.addListener('removed', () => {
      void (async () => {
        await new Promise((r) => setTimeout(r, 50));
        await saving.current;
        if (isNew) {
          const n = await store.getNote(noteId);
          if (n && !n.isDaily && n.body.trim() === '') await notes.deleteForever(noteId);
        }
        bumpData();
      })();
    });
    return () => {
      offTransition();
      offBlur();
      queueMicrotask(offRemoved);
    };
  }, [navigation, isNew, noteId, notes, store]);

  const onOpenLink = useCallback(
    async (href: string) => {
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
        void Linking.openURL(href);
        return;
      }
      if (!note) return;
      const target = normalizePath(
        joinPath(note.folderPath, decodeURIComponent(href.split('#')[0] ?? '')),
      );
      const candidates = [target, target.endsWith('.md') ? target : `${target}.md`];
      for (const p of candidates) {
        const n = await store.getNoteByPath(resolveDots(p));
        if (n && n.deletedAt === null) {
          await editor.current?.flush();
          openNote(n.id);
          return;
        }
      }
    },
    [note, store],
  );

  // Photos, camera and paste (US6). The image is saved before its link goes into the text.
  const addImages = useCallback(
    async (source: ImageSource | 'paste') => {
      if (!note) return;
      try {
        const added =
          source === 'library'
            ? await addFromLibrary(store, note.folderPath)
            : source === 'camera'
              ? await addFromCamera(store, note.folderPath)
              : [await addFromClipboard(store, note.folderPath)].filter((x) => x !== null);
        for (const a of added) editor.current?.insertImage(a.relPath);
      } catch (e) {
        if (e instanceof CameraPermissionDenied) {
          Alert.alert(
            'Camera access is off',
            'Turn it on in the Settings app, under Expo Go (or LEZE Notes), Camera.',
          );
        } else Alert.alert("Couldn't add the image", e instanceof Error ? e.message : String(e));
      }
    },
    [note, store],
  );

  const showMenu = useCallback(() => {
    showNoteActions(notes, { id: noteId, title, pinned }, { onDeleted: () => router.back() });
    // Refresh pin state after the sheet closes.
    setTimeout(
      () => void store.getNote(noteId).then((n) => n && (setPinned(n.pinned), setTitle(n.title))),
      800,
    );
  }, [notes, noteId, title, pinned, store]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.editorBg }}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Text numberOfLines={1} style={[type.headline, { color: colors.text, maxWidth: 240 }]}>
              {title}
            </Text>
          ),
          headerStyle: { backgroundColor: colors.editorBg },
          headerRight: () =>
            keyboard > 0 ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => editor.current?.blur()}
              >
                <Text style={[type.headline, { color: colors.tint }]}>Done</Text>
              </Pressable>
            ) : (
              <HeaderButton icon="ellipsis.circle" label="Note actions" onPress={showMenu} />
            ),
        }}
      />
      {/* The WebView ends above the keyboard and the formatting bar, so the editor's own
          scroll-into-view keeps the cursor visible (it can't see views drawn over it). */}
      <View style={{ flex: 1, paddingBottom: keyboard > 0 ? keyboard + FORMAT_BAR_HEIGHT : 0 }}>
        {note ? (
          <MarkdownEditor
            ref={editor}
            noteId={note.id}
            text={note.body}
            autoFocus={!params.find && (isNew || note.body === '')}
            find={params.find}
            onText={onText}
            onSelection={setFormats}
            baseDir={folderUri(note.folderPath)}
            onOpenLink={(h) => void onOpenLink(h)}
            onPasteImage={() => void addImages('paste')}
          />
        ) : null}
      </View>
      {keyboard > 0 ? (
        <View style={[styles.toolbar, { bottom: keyboard }]}>
          <FormatToolbar
            active={formats}
            onFormat={(op) => editor.current?.format(op)}
            onImage={(src) => void addImages(src)}
            onDone={() => editor.current?.blur()}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Resolves `.` and `..` segments in a relative link. */
function resolveDots(p: string): string {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out.join('/');
}

const styles = StyleSheet.create({
  toolbar: { position: 'absolute', left: 0, right: 0 },
});
