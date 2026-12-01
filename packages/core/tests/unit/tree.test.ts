import { describe, expect, it } from 'vitest';
import { buildTree, findNode, flattenTree, hasSiblingNamed } from '../../src/model/tree';

describe('buildTree', () => {
  const root = buildTree({
    folders: [
      { path: 'Work', collapsed: true },
      { path: 'Ideas' },
      { path: 'Work/Empty' },
    ],
    notePaths: [
      'Journal/2026/2026-11-30.md',
      'Journal/2026/2026-12-01.md',
      'Work/Projects/LEZE.md',
      'Work/todo.md',
      'Inbox.md',
    ],
  });

  it('creates folders implied by note paths, sorted by name', () => {
    expect(root.children.map((c) => c.name)).toEqual(['Ideas', 'Journal', 'Work']);
    expect(findNode(root, 'Journal/2026')?.noteCount).toBe(2);
  });

  it('counts notes directly and in total', () => {
    expect(root.noteCount).toBe(1);
    expect(root.totalCount).toBe(5);
    const work = findNode(root, 'Work');
    expect(work?.noteCount).toBe(1);
    expect(work?.totalCount).toBe(2);
  });

  it('marks empty folders as needing a .keep marker', () => {
    expect(findNode(root, 'Ideas')?.needsMarker).toBe(true);
    expect(findNode(root, 'Work/Empty')?.needsMarker).toBe(true);
    expect(findNode(root, 'Work')?.needsMarker).toBe(false);
  });

  it('flattens, skipping children of collapsed folders', () => {
    const rows = flattenTree(root).map((r) => `${r.depth}:${r.node.path}`);
    expect(rows).toEqual(['0:Ideas', '0:Journal', '1:Journal/2026', '0:Work']);
    const all = flattenTree(root, () => false).map((r) => r.node.path);
    expect(all).toContain('Work/Projects');
  });

  it('sorts numerically', () => {
    const t = buildTree({ folders: [{ path: '10' }, { path: '9' }, { path: '2' }], notePaths: [] });
    expect(t.children.map((c) => c.name)).toEqual(['2', '9', '10']);
  });

  it('detects case-insensitive sibling names', () => {
    expect(hasSiblingNamed(root, '', 'work')).toBe(true);
    expect(hasSiblingNamed(root, 'Work', 'projects')).toBe(true);
    expect(hasSiblingNamed(root, 'Work', 'Other')).toBe(false);
  });
});
