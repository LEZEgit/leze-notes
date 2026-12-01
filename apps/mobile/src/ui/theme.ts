/**
 * Theme and typography tokens (T017). iOS system colors, SF Pro (system font), Dynamic Type via
 * the OS font scale. Editor colors in packages/editor/src/theme.ts match these.
 */
import { PixelRatio, useColorScheme } from 'react-native';

export interface Colors {
  scheme: 'light' | 'dark';
  bg: string;
  surface: string;
  editorBg: string;
  text: string;
  secondary: string;
  tertiary: string;
  separator: string;
  tint: string;
  folder: string;
  danger: string;
  pressed: string;
  chip: string;
}

const light: Colors = {
  scheme: 'light',
  bg: '#F2F2F7', // grouped background
  surface: '#FFFFFF',
  editorBg: '#FFFFFF',
  text: '#1C1C1E',
  secondary: '#6E6E73',
  tertiary: '#AEAEB2',
  separator: 'rgba(60,60,67,0.18)',
  tint: '#C8811A',
  folder: '#C8811A',
  danger: '#FF3B30',
  pressed: 'rgba(0,0,0,0.06)',
  chip: 'rgba(118,118,128,0.12)',
};

const dark: Colors = {
  scheme: 'dark',
  bg: '#000000',
  surface: '#1C1C1E',
  editorBg: '#000000',
  text: '#F2F2F7',
  secondary: '#98989F',
  tertiary: '#636366',
  separator: 'rgba(84,84,88,0.6)',
  tint: '#E9A23B',
  folder: '#E9A23B',
  danger: '#FF453A',
  pressed: 'rgba(255,255,255,0.08)',
  chip: 'rgba(118,118,128,0.24)',
};

/** Icon sizes (points). Tuned on device: the first build's icons were too small. */
export const iconSize = { row: 27, header: 25, chevron: 15, toolbar: 23, small: 15, search: 18 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32 } as const;

/** iOS text styles (points at the default Dynamic Type size). */
const TYPE = {
  largeTitle: { fontSize: 34, fontWeight: '700' as const, lineHeight: 41 },
  title2: { fontSize: 22, fontWeight: '700' as const, lineHeight: 28 },
  headline: { fontSize: 17, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 17, fontWeight: '400' as const, lineHeight: 22 },
  callout: { fontSize: 16, fontWeight: '400' as const, lineHeight: 21 },
  subhead: { fontSize: 15, fontWeight: '400' as const, lineHeight: 20 },
  footnote: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
};

export type TextStyleName = keyof typeof TYPE;

export interface Theme {
  colors: Colors;
  dark: boolean;
  fontScale: number;
  type: typeof TYPE;
}

export function useTheme(): Theme {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  // React Native already scales Text by the OS font scale; this value is passed to the editor.
  const fontScale = Math.min(PixelRatio.getFontScale(), 2.5);
  return { colors: isDark ? dark : light, dark: isDark, fontScale, type: TYPE };
}
