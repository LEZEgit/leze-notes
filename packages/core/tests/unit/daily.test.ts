import { describe, expect, it } from 'vitest';
import { dailyNotePath, dailyNoteTitle, isDailyPath } from '../../src/model/daily';

describe('dailyNotePath', () => {
  it('uses the local date in the given time zone', () => {
    const d = new Date('2026-11-30T20:00:00Z');
    expect(dailyNotePath('Journal', d, 'UTC')).toBe('Journal/2026/2026-11-30.md');
    // Already Dec 1 in India
    expect(dailyNotePath('Journal', d, 'Asia/Kolkata')).toBe('Journal/2026/2026-12-01.md');
    // Still Nov 30 in Los Angeles
    expect(dailyNotePath('Journal', d, 'America/Los_Angeles')).toBe('Journal/2026/2026-11-30.md');
  });

  it('handles the year boundary', () => {
    const d = new Date('2026-12-31T23:30:00Z');
    expect(dailyNotePath('Journal', d, 'UTC')).toBe('Journal/2026/2026-12-31.md');
    expect(dailyNotePath('Journal', d, 'Asia/Tokyo')).toBe('Journal/2027/2027-01-01.md');
  });

  it('supports custom and nested journal folders', () => {
    const d = new Date('2026-03-05T10:00:00Z');
    expect(dailyNotePath('Life/Diary', d, 'UTC')).toBe('Life/Diary/2026/2026-03-05.md');
    expect(dailyNotePath('/Diary/', d, 'UTC')).toBe('Diary/2026/2026-03-05.md');
    expect(dailyNoteTitle(d, 'UTC')).toBe('2026-03-05');
  });
});

describe('isDailyPath', () => {
  it.each([
    ['Journal/2026/2026-11-30.md', 'Journal', true],
    ['Journal/2026/2026-02-29.md', 'Journal', false], // not a leap year
    ['Journal/2028/2028-02-29.md', 'Journal', true],
    ['Journal/2025/2026-11-30.md', 'Journal', false], // wrong year folder
    ['Journal/2026-11-30.md', 'Journal', false],
    ['Other/2026/2026-11-30.md', 'Journal', false],
    ['Life/Diary/2026/2026-11-30.md', 'Life/Diary', true],
    ['Journal/2026/2026-11-30 notes.md', 'Journal', false],
  ])('%s in %s → %s', (p, j, expected) => {
    expect(isDailyPath(p, j)).toBe(expected);
  });
});
