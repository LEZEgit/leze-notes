import { ActionSheetIOS, Alert } from 'react-native';

/** Native text prompt. Resolves with the trimmed text, or null if cancelled. */
export function promptText(title: string, opts: { message?: string; defaultValue?: string; okLabel?: string } = {}) {
  return new Promise<string | null>((resolve) => {
    Alert.prompt(
      title,
      opts.message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: opts.okLabel ?? 'Save', onPress: (v?: string) => resolve(v?.trim() ? v.trim() : null) },
      ],
      'plain-text',
      opts.defaultValue,
    );
  });
}

export interface SheetAction {
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

/** Native action sheet with a Cancel button. */
export function showActions(title: string | undefined, actions: SheetAction[]) {
  const options = [...actions.map((a) => a.label), 'Cancel'];
  const destructiveButtonIndex = actions.map((a, i) => (a.destructive ? i : -1)).filter((i) => i >= 0);
  ActionSheetIOS.showActionSheetWithOptions(
    { title, options, cancelButtonIndex: options.length - 1, destructiveButtonIndex },
    (i) => actions[i]?.onPress(),
  );
}

export function showError(e: unknown) {
  Alert.alert('Something went wrong', e instanceof Error ? e.message : String(e));
}
