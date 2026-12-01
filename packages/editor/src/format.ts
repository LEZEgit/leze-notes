/**
 * Formatting commands used by the keyboard toolbar (FR-002). Pure functions over EditorState so
 * they are unit-testable without a DOM.
 */
import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { FormatOp } from './protocol';

/** Wraps each selection in `mark` (or unwraps it when already wrapped). Empty selection inserts a pair. */
export function toggleInline(state: EditorState, mark: string): TransactionSpec {
  const len = mark.length;
  return state.changeByRange((range) => {
    const before = state.sliceDoc(range.from - len, range.from);
    const after = state.sliceDoc(range.to, range.to + len);
    if (before === mark && after === mark) {
      return {
        changes: [
          { from: range.from - len, to: range.from, insert: '' },
          { from: range.to, to: range.to + len, insert: '' },
        ],
        range: EditorSelection.range(range.from - len, range.to - len),
      };
    }
    const text = state.sliceDoc(range.from, range.to);
    if (text.length >= 2 * len && text.startsWith(mark) && text.endsWith(mark)) {
      return {
        changes: { from: range.from, to: range.to, insert: text.slice(len, -len) },
        range: EditorSelection.range(range.from, range.to - 2 * len),
      };
    }
    return {
      changes: [
        { from: range.from, insert: mark },
        { from: range.to, insert: mark },
      ],
      range: EditorSelection.range(range.from + len, range.to + len),
    };
  });
}

type LineTransform = (text: string) => string;

/** Applies `fn` to every line touched by the selection. */
function mapLines(state: EditorState, fn: LineTransform): TransactionSpec {
  const changes: { from: number; to: number; insert: string }[] = [];
  const seen = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let pos = r.from; pos <= r.to; ) {
      const line = state.doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const next = fn(line.text);
        if (next !== line.text) changes.push({ from: line.from, to: line.to, insert: next });
      }
      pos = line.to + 1;
    }
  }
  const changeSet = state.changes(changes);
  // Keep the cursor at the end of its line when inserting a prefix on an empty selection.
  const selection = state.selection.map(changeSet, 1);
  return { changes: changeSet, selection };
}

const HEADING_RE = /^(#{1,6})\s+/;
const TASK_RE = /^(\s*)([-*+])\s+\[( |x|X)\]\s+/;
const BULLET_RE = /^(\s*)([-*+])\s+/;

/** Cycles: paragraph → H1 → H2 → H3 → paragraph. */
export function cycleHeading(text: string): string {
  const m = HEADING_RE.exec(text);
  if (!m) return `# ${text}`;
  const level = m[1]!.length;
  const rest = text.slice(m[0].length);
  return level >= 3 ? rest : `${'#'.repeat(level + 1)} ${rest}`;
}

/** Plain line → `- [ ] `; open task → done; done task → plain bullet removed. */
export function cycleCheckbox(text: string): string {
  const t = TASK_RE.exec(text);
  if (t) {
    const [, indent, bullet, mark] = t;
    const rest = text.slice(t[0].length);
    return mark === ' ' ? `${indent}${bullet} [x] ${rest}` : `${indent}${rest}`;
  }
  const b = BULLET_RE.exec(text);
  if (b) return `${b[1]}${b[2]} [ ] ${text.slice(b[0].length)}`;
  const indent = /^\s*/.exec(text)![0];
  return `${indent}- [ ] ${text.slice(indent.length)}`;
}

/** Toggles a `- ` bullet. */
export function toggleBullet(text: string): string {
  if (TASK_RE.test(text)) return text.replace(TASK_RE, '$1');
  const b = BULLET_RE.exec(text);
  if (b) return b[1] + text.slice(b[0].length);
  const indent = /^\s*/.exec(text)![0];
  return `${indent}- ${text.slice(indent.length)}`;
}

/** Toggles the task at `lineText`'s checkbox: `[ ]` ↔ `[x]`. Returns null if not a task line. */
export function toggleTaskText(text: string): string | null {
  const t = TASK_RE.exec(text);
  if (!t) return null;
  const done = t[3] !== ' ';
  const start = t[0].lastIndexOf('[');
  return text.slice(0, start + 1) + (done ? ' ' : 'x') + text.slice(start + 2);
}

export function insertLink(state: EditorState): TransactionSpec {
  return state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to);
    const isUrl = /^https?:\/\/\S+$/.test(text);
    const insert = isUrl ? `[](${text})` : `[${text}]()`;
    // Cursor goes where the user types next: the text for a URL, the URL otherwise.
    const cursor = isUrl ? range.from + 1 : range.from + text.length + 3;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(cursor),
    };
  });
}

export function formatSpec(state: EditorState, op: FormatOp): TransactionSpec {
  switch (op) {
    case 'bold':
      return toggleInline(state, '**');
    case 'italic':
      return toggleInline(state, '*');
    case 'code':
      return toggleInline(state, '`');
    case 'heading':
      return mapLines(state, cycleHeading);
    case 'checkbox':
      return mapLines(state, cycleCheckbox);
    case 'list':
      return mapLines(state, toggleBullet);
    case 'link':
      return insertLink(state);
  }
}

/** Which formats are active at the main cursor (for toolbar highlight). */
export function activeFormats(state: EditorState): FormatOp[] {
  const line = state.doc.lineAt(state.selection.main.head).text;
  const out: FormatOp[] = [];
  if (HEADING_RE.test(line)) out.push('heading');
  if (TASK_RE.test(line)) out.push('checkbox');
  else if (BULLET_RE.test(line)) out.push('list');
  return out;
}
