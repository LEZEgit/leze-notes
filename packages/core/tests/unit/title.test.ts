import { describe, expect, it } from 'vitest';
import {
  MAX_TITLE_LENGTH,
  deriveTitle,
  firstMeaningfulLine,
  sanitizeTitle,
  uniqueTitle,
} from '../../src/markdown/title';

const NOW = new Date('2026-11-30T14:12:00Z');
const TZ = 'UTC';

describe('deriveTitle', () => {
  it.each([
    ['# Shopping list\n- milk', 'Shopping list'],
    ['## Plan: Q1 / Q2\n', 'Plan- Q1 - Q2'],
    ['> quoted idea', 'quoted idea'],
    ['- [ ] buy milk', 'buy milk'],
    ['1. first', 'first'],
    ['**Bold** and _italic_ and `code`', 'Bold and italic and code'],
    ['[Link text](https://x.y) end', 'Link text end'],
    ['\n\n   \nSecond line wins', 'Second line wins'],
    ['---\ntitle: x\n---\n# After front matter', 'After front matter'],
    ['﻿# BOM', 'BOM'],
    ['what?  why*', 'what- why-'],
    ['...hidden', 'hidden'],
    ['trailing dots...', 'trailing dots'],
  ])('%j → %j', (body, expected) => {
    expect(deriveTitle(body, NOW, TZ)).toBe(expected);
  });

  it('falls back to Untitled with a local timestamp', () => {
    expect(deriveTitle('', NOW, TZ)).toBe('Untitled 2026-11-30 1412');
    expect(deriveTitle('#   \n***\n', NOW, TZ)).toBe('Untitled 2026-11-30 1412');
    expect(deriveTitle('', NOW, 'Asia/Kolkata')).toBe('Untitled 2026-11-30 1942');
  });

  it('caps length at a word boundary', () => {
    const long = 'word '.repeat(60);
    const t = sanitizeTitle(long);
    expect(t.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH);
    expect(t.endsWith('word')).toBe(true);
  });

  it('does not split surrogate pairs', () => {
    const t = sanitizeTitle('😀'.repeat(200));
    expect(Array.from(t).length).toBe(MAX_TITLE_LENGTH);
    expect(t).toBe('😀'.repeat(MAX_TITLE_LENGTH));
  });

  it('firstMeaningfulLine skips rules', () => {
    expect(firstMeaningfulLine('---\n\nHello')).toBe('Hello');
  });
});

describe('uniqueTitle', () => {
  it('returns the title when free', () => {
    expect(uniqueTitle('Idea', ['Other'])).toBe('Idea');
  });
  it('appends 2, 3 … case-insensitively', () => {
    expect(uniqueTitle('Idea', ['idea'])).toBe('Idea 2');
    expect(uniqueTitle('Idea', ['Idea', 'IDEA 2'])).toBe('Idea 3');
  });
  it('keeps the suffixed name within the max length', () => {
    const t = 'x'.repeat(MAX_TITLE_LENGTH);
    expect(uniqueTitle(t, [t]).length).toBe(MAX_TITLE_LENGTH);
  });
});
