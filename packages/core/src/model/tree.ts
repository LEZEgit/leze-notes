/**
 * Folder tree builder (FR-010, FR-011). Pure: takes folder rows and note paths, returns a nested,
 * stably sorted tree with note counts.
 */
import { ancestorFolders, baseName, collisionKey, normalizePath, parentPath } from './paths';

export interface TreeNode {
  path: string;
  name: string;
  /** Notes directly in this folder. */
  noteCount: number;
  /** Notes in this folder and all descendants. */
  totalCount: number;
  collapsed: boolean;
  /** True when the folder has no notes and no subfolders, so it needs a `.keep` marker in the bucket. */
  needsMarker: boolean;
  children: TreeNode[];
}

export interface TreeInput {
  folders: { path: string; collapsed?: boolean }[];
  /** Paths of active (not trashed) notes. */
  notePaths: string[];
}

const compareNames = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) ||
  (a < b ? -1 : a > b ? 1 : 0);

/** Returns the root node (path `""`). */
export function buildTree(input: TreeInput): TreeNode {
  const nodes = new Map<string, TreeNode>();
  const root: TreeNode = {
    path: '',
    name: '',
    noteCount: 0,
    totalCount: 0,
    collapsed: false,
    needsMarker: false,
    children: [],
  };
  nodes.set('', root);

  const ensure = (path: string): TreeNode => {
    const existing = nodes.get(path);
    if (existing) return existing;
    const node: TreeNode = {
      path,
      name: baseName(path),
      noteCount: 0,
      totalCount: 0,
      collapsed: false,
      needsMarker: false,
      children: [],
    };
    nodes.set(path, node);
    ensure(parentPath(path)).children.push(node);
    return node;
  };

  for (const f of input.folders) {
    const p = normalizePath(f.path);
    if (p === '') continue;
    ensure(p).collapsed = f.collapsed ?? false;
  }

  for (const raw of input.notePaths) {
    const p = normalizePath(raw);
    for (const a of ancestorFolders(p)) ensure(a);
    const folder = ensure(parentPath(p));
    folder.noteCount++;
  }

  const finish = (node: TreeNode): number => {
    node.children.sort((a, b) => compareNames(a.name, b.name));
    let total = node.noteCount;
    for (const c of node.children) total += finish(c);
    node.totalCount = total;
    node.needsMarker = node.path !== '' && node.noteCount === 0 && node.children.length === 0;
    return total;
  };
  finish(root);
  return root;
}

export interface FlatRow {
  node: TreeNode;
  depth: number;
}

/** Flattens the tree for a virtualized list, skipping children of collapsed folders. */
export function flattenTree(root: TreeNode, isCollapsed?: (path: string) => boolean): FlatRow[] {
  const rows: FlatRow[] = [];
  const walk = (node: TreeNode, depth: number): void => {
    for (const c of node.children) {
      rows.push({ node: c, depth });
      const collapsed = isCollapsed ? isCollapsed(c.path) : c.collapsed;
      if (!collapsed) walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return rows;
}

/** Finds a folder in the tree by path (case-sensitive), or `undefined`. */
export function findNode(root: TreeNode, path: string): TreeNode | undefined {
  const target = normalizePath(path);
  if (target === '') return root;
  let node: TreeNode | undefined = root;
  for (const seg of target.split('/')) {
    node = node?.children.find((c) => c.name === seg);
    if (!node) return undefined;
  }
  return node;
}

/** Case-insensitive sibling lookup, used to block `Work` and `work` in the same parent. */
export function hasSiblingNamed(root: TreeNode, parent: string, name: string): boolean {
  const p = findNode(root, parent);
  const key = collisionKey(name);
  return !!p?.children.some((c) => collisionKey(c.name) === key);
}
