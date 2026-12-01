/**
 * Editor look. Colors and type scale match apps/mobile/src/ui/theme.ts (iOS system colors,
 * SF Pro via -apple-system). Base font is 17 px (iOS Body) times the Dynamic Type scale.
 */
import { EditorView } from '@codemirror/view';
import type { Theme } from './protocol';

export const palette = {
  light: {
    bg: '#FFFFFF',
    text: '#1C1C1E',
    secondary: '#6E6E73',
    tint: '#C8811A',
    codeBg: 'rgba(118,118,128,0.12)',
    quoteBar: '#D1D1D6',
    selection: 'rgba(200,129,26,0.25)',
    hr: '#D1D1D6',
    findBg: 'rgba(255,204,0,0.35)',
    findFirstBg: 'rgba(255,204,0,0.75)',
  },
  dark: {
    bg: '#000000',
    text: '#F2F2F7',
    secondary: '#98989F',
    tint: '#E9A23B',
    codeBg: 'rgba(118,118,128,0.24)',
    quoteBar: '#48484A',
    selection: 'rgba(233,162,59,0.35)',
    hr: '#38383A',
    findBg: 'rgba(255,214,10,0.30)',
    findFirstBg: 'rgba(255,214,10,0.55)',
  },
} as const;

export function editorTheme(theme: Theme, fontScale: number) {
  const c = palette[theme];
  const base = 17 * fontScale;
  return EditorView.theme(
    {
      '&': {
        color: c.text,
        backgroundColor: c.bg,
        fontSize: `${base}px`,
        height: '100%',
      },
      '.cm-scroller': {
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
        lineHeight: '1.5',
        overflowX: 'hidden',
      },
      '.cm-content': {
        padding: '12px 20px 40vh',
        caretColor: c.tint,
        maxWidth: '720px',
        margin: '0 auto',
      },
      '&.cm-focused': { outline: 'none' },
      '.cm-line': { padding: '0' },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: c.tint, borderLeftWidth: '2px' },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
        { backgroundColor: c.selection },
      '.cm-lp-h': { fontWeight: '700', lineHeight: '1.25' },
      '.cm-lp-h1': { fontSize: '1.6em', paddingTop: '0.4em' },
      '.cm-lp-h2': { fontSize: '1.35em', paddingTop: '0.3em' },
      '.cm-lp-h3': { fontSize: '1.15em', paddingTop: '0.2em' },
      '.cm-lp-h4, .cm-lp-h5, .cm-lp-h6': { fontSize: '1em' },
      '.cm-lp-setext-underline': { color: c.secondary, fontSize: '0.8em' },
      '.cm-lp-strong': { fontWeight: '700' },
      '.cm-lp-em': { fontStyle: 'italic' },
      '.cm-lp-strike': { textDecoration: 'line-through', color: c.secondary },
      '.cm-lp-code': {
        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
        fontSize: '0.88em',
        backgroundColor: c.codeBg,
        borderRadius: '4px',
        padding: '1px 3px',
      },
      '.cm-lp-codeblock': {
        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
        fontSize: '0.85em',
        backgroundColor: c.codeBg,
      },
      '.cm-lp-codeinfo': { color: c.secondary },
      '.cm-lp-image': { display: 'block', margin: '6px 0' },
      '.cm-lp-image img': {
        display: 'block',
        maxWidth: '100%',
        maxHeight: '70vh',
        borderRadius: '8px',
      },
      '.cm-lp-image-missing': {
        padding: '18px 12px',
        borderRadius: '8px',
        border: `1px dashed ${c.hr}`,
        color: c.hr,
        fontSize: '0.85em',
        textAlign: 'center',
      },
      '.cm-lp-link': { color: c.tint, textDecoration: 'none', cursor: 'pointer' },
      '.cm-lp-quote': {
        borderLeft: `3px solid ${c.quoteBar}`,
        paddingLeft: '12px !important',
        color: c.secondary,
      },
      '.cm-lp-hr': {
        backgroundImage: `linear-gradient(${c.hr}, ${c.hr})`,
        backgroundSize: '100% 1px',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      },
      '.cm-lp-bullet': { color: c.tint, fontWeight: '700', padding: '0 0.15em' },
      '.cm-lp-task': {
        display: 'inline-block',
        width: '1.05em',
        height: '1.05em',
        marginRight: '0.4em',
        verticalAlign: '-0.15em',
        borderRadius: '50%',
        border: `1.5px solid ${c.secondary}`,
        boxSizing: 'border-box',
        cursor: 'pointer',
      },
      '.cm-lp-task[data-checked="true"]': {
        backgroundColor: c.tint,
        borderColor: c.tint,
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 8.5l2.5 2.5L12 5.5' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
        backgroundSize: 'contain',
      },
      '.cm-search-hit': { backgroundColor: c.findBg, borderRadius: '3px' },
      '.cm-search-hit-first': {
        backgroundColor: c.findFirstBg,
        boxShadow: `0 0 0 2px ${c.findFirstBg}`,
      },
      '.cm-lp-done': { color: c.secondary, textDecoration: 'line-through' },
    },
    { dark: theme === 'dark' },
  );
}
