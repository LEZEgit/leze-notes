import { useEffect, useState } from 'react';
import { Keyboard, type KeyboardEvent } from 'react-native';

/** Keyboard height (0 when hidden), updated as the keyboard animates in and out. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e: KeyboardEvent) => setHeight(e.endCoordinates.height));
    const change = Keyboard.addListener('keyboardWillChangeFrame', (e: KeyboardEvent) =>
      setHeight(e.endCoordinates.screenY >= e.endCoordinates.height * 3 ? 0 : e.endCoordinates.height),
    );
    const hide = Keyboard.addListener('keyboardWillHide', () => setHeight(0));
    return () => {
      show.remove();
      change.remove();
      hide.remove();
    };
  }, []);
  return height;
}
