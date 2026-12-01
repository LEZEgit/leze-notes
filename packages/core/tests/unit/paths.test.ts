import { describe, expect, it } from 'vitest';
import {
  ancestorFolders,
  collisionKey,
  isInside,
  isNotePath,
  isValidPath,
  joinPath,
  normalizePath,
  parentPath,
  rebasePath,
  titleFromPath,
  validateSegment,
} from '../../src/model/paths';

describe('validateSegment', () => {
  it.each([
    ['Work', null],
    ['Café notes', null],
    ['2026', null],
    ['', 'empty'],
    ['a/b', 'unsafe-character'],
    ['a\\b', 'unsafe-character'],
    ['a:b', 'unsafe-character'],
    ['what?', 'unsafe-character'],
    ['tab\there', 'unsafe-character'],
    [' lead', 'leading-or-trailing-space'],
    ['trail ', 'leading-or-trailing-space'],
    ['dots...', 'trailing-dot'],
    ['x'.repeat(256), 'too-long'],
    ['é'.repeat(128), 'too-long'], // 256 bytes in UTF-8
  ])('%j → %s', (name, expected) => {
    expect(validateSegment(name)).toBe(expected);
  });
});

describe('normalizePath', () => {
  it('strips slashes, collapses duplicates and converts backslashes', () => {
    expect(normalizePath('/a//b/')).toBe('a/b');
    expect(normalizePath('a\\b')).toBe('a/b');
    expect(normalizePath('')).toBe('');
  });

  it('normalizes NFD to NFC', () => {
    const nfd = 'Café';
    const nfcForm = 'Café';
    expect(normalizePath(nfd)).toBe(nfcForm);
    expect(collisionKey(nfd)).toBe(collisionKey(nfcForm));
  });
});

describe('path helpers', () => {
  it('parentPath / joinPath / ancestors', () => {
    expect(parentPath('a/b/c.md')).toBe('a/b');
    expect(parentPath('c.md')).toBe('');
    expect(joinPath('', 'a', 'b.md')).toBe('a/b.md');
    expect(ancestorFolders('a/b/c.md')).toEqual(['a', 'a/b']);
    expect(ancestorFolders('c.md')).toEqual([]);
  });

  it('isInside handles prefixes that are not folders', () => {
    expect(isInside('Work/a.md', 'Work')).toBe(true);
    expect(isInside('Workshop/a.md', 'Work')).toBe(false);
    expect(isInside('anything', '')).toBe(true);
  });

  it('rebasePath', () => {
    expect(rebasePath('Work/Projects/x.md', 'Work', 'Archive/Work')).toBe('Archive/Work/Projects/x.md');
    expect(rebasePath('Work', 'Work', 'Job')).toBe('Job');
    expect(() => rebasePath('Other/x.md', 'Work', 'Job')).toThrow();
  });

  it('case-insensitive collision key', () => {
    expect(collisionKey('Work/Idea.md')).toBe(collisionKey('work/IDEA.md'));
  });

  it('note path helpers', () => {
    expect(isNotePath('a/b.md')).toBe(true);
    expect(isNotePath('a/b.MD')).toBe(true);
    expect(isNotePath('a/.md')).toBe(false);
    expect(isNotePath('a/b.png')).toBe(false);
    expect(titleFromPath('Work/Idea.md')).toBe('Idea');
    expect(isValidPath('Work/Idea.md')).toBe(true);
    expect(isValidPath('Work/Bad?.md')).toBe(false);
  });
});
