// The engine loop manifest matches the files on disk and their credits.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENGINE_SAMPLE_DIR, ENGINE_SAMPLES_OFF, ENGINE_SAMPLES_ON } from '../src/audio/engineSamples';

const dir = path.resolve('public', ENGINE_SAMPLE_DIR);
const sets = { on: ENGINE_SAMPLES_ON, off: ENGINE_SAMPLES_OFF };

describe('engine sample manifest', () => {
  it('each set is non-empty and sorted by rpm, strictly ascending', () => {
    for (const set of Object.values(sets)) {
      expect(set.length).toBeGreaterThan(0);
      for (let i = 1; i < set.length; i++) expect(set[i].rpm).toBeGreaterThan(set[i - 1].rpm);
    }
  });

  it('every file exists under public/, is a WAV (not MP3) and the set stays small', () => {
    let total = 0;
    for (const s of [...ENGINE_SAMPLES_ON, ...ENGINE_SAMPLES_OFF]) {
      const file = path.join(dir, s.file);
      expect(fs.existsSync(file), s.file).toBe(true);
      const head = fs.readFileSync(file).subarray(0, 12).toString('ascii');
      expect(head.startsWith('RIFF') && head.endsWith('WAVE'), s.file).toBe(true);
      total += fs.statSync(file).size;
    }
    expect(total).toBeLessThan(1.5 * 1024 * 1024);
  });

  it('every file has a CC0 or public-domain licence in CREDITS.md', () => {
    const credits = fs.readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
    // CREDITS.md has one "## <file>" section per file.
    const sections = credits.split(/^## /m).slice(1);
    for (const s of [...ENGINE_SAMPLES_ON, ...ENGINE_SAMPLES_OFF]) {
      const sec = sections.find((x: string) => x.startsWith(s.file));
      expect(sec, `${s.file} has a section in CREDITS.md`).toBeDefined();
      expect(sec).toMatch(/\*\*Licence:\*\*\s*(CC0|Public domain)/i);
      expect(sec).toMatch(/\*\*Source:\*\*\s*https?:\/\//);
    }
  });
});
