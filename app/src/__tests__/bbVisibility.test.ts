// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBV-1..8 (SPEC-BB-VISIBILITY, issue #233): Hearth stops keeping its own visibility core and reads Building
// Blocks' /visibility layer instead. Written red first (Nov 29, 2026), before the engineer's switch.
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const BB_SHA = '7ddf797de09f33decb988e5533d231353129e62b';
const BB = 'app/node_modules/@holroyd/building-blocks/src/visibility';

// Historical records may keep naming the old path; anything live may not.
const HISTORICAL = [
  'backend/tests/results/',
  'e2e/results/',
  'tracker/seed/',
  'tracker/build_seed.py',
  'backend/supabase/migrations/0031_vis_core.sql',
  'docs/product/DECISION-LOG.md',
  'docs/product/decisions/',
  'docs/product/TRACKER.md',
  'docs/product/SPEC-VISIBILITY-CORE.md',
  'docs/product/SPEC-BB-VISIBILITY.md',
  'HANDOFF.md',
  'app/src/__tests__/bbVisibility.test.ts',
  'node_modules/',
  '.git/',
  '.claude/agent-runs/',
];

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'dist' || e.name.startsWith('dist-')) continue;
    if (e.isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

describe('BBV Hearth uses the Building Blocks visibility layer', () => {
  it('BBV-1 packages/visibility is gone', () => {
    expect(fs.existsSync(path.join(ROOT, 'packages/visibility'))).toBe(false);
  });

  it('BBV-2 the Building Blocks pin is the visibility commit, over git+https', () => {
    const dep = JSON.parse(read('app/package.json')).dependencies['@holroyd/building-blocks'] as string;
    expect(dep).toMatch(/^git\+https:\/\//);
    expect(dep.endsWith(`#${BB_SHA}`)).toBe(true);
    expect(read('app/package-lock.json')).toContain(BB_SHA);
  });

  it('BBV-3 run.sh and run_supabase.sh run the kit and the word check from Building Blocks', () => {
    for (const f of ['backend/tests/run.sh', 'backend/tests/run_supabase.sh']) {
      const s = read(f);
      expect(s).toContain('@holroyd/building-blocks/src/visibility/test.sql');
      expect(s).toContain('@holroyd/building-blocks/src/visibility/no-product-words.sh');
      expect(s).not.toContain('packages/visibility');
    }
  });

  it('BBV-4 the migration copy test points at the Building Blocks template and not the old package', () => {
    const s = read('backend/tests/vis_core_copy_test.sh');
    expect(s).toContain('@holroyd/building-blocks/src/visibility/supabase.sql');
    expect(s).not.toContain('packages/visibility');
    // Missing file must fail, not skip: the existing "a missing migration fails" bite stays.
    expect(s).toMatch(/missing/i);
  });

  it('BBV-5 the copy test compares SQL with comments stripped (0031 is applied and differs only in comments)', () => {
    const s = read('backend/tests/vis_core_copy_test.sh');
    expect(s).toMatch(/normali[sz]/i);
    expect(s).toMatch(/comment/i);
    // The old byte-for-byte compare of the raw files must be gone.
    expect(s).not.toMatch(/diff -q <\(awk 'f\{print\} !f && \/\^\$\/\{f=1\}' "\$1"\) "\$2"/);
  });

  it('BBV-6 migration 0031 is untouched (applied migrations never change)', () => {
    const s = read('backend/supabase/migrations/0031_vis_core.sql');
    expect(s).toContain('SPDX-License-Identifier: AGPL-3.0-or-later');
    expect(s).toContain('packages/visibility/core/supabase.sql, copied verbatim');
  });

  it('BBV-7 dependabot no longer lists /packages/visibility', () => {
    expect(read('.github/dependabot.yml')).not.toContain('/packages/visibility');
  });

  it('BBV-8 no live file still names packages/visibility (only history may)', () => {
    const offenders = walk('')
      .filter((f) => !HISTORICAL.some((h) => f === h || f.startsWith(h)))
      .filter((f) => !/\.(png|jpg|jpeg|gif|ico|woff2?|ttf|mp4|zip|lock)$/.test(f))
      .filter((f) => {
        try {
          return read(f).includes('packages/visibility');
        } catch {
          return false;
        }
      });
    expect(offenders).toEqual([]);
  });

  it('BBV-9 CLAUDE.md, STACK and REUSE name the Building Blocks visibility layer', () => {
    for (const f of ['CLAUDE.md', 'docs/eng/STACK.md', 'docs/REUSE.md']) {
      expect(read(f)).toMatch(/building-blocks\/visibility|Building Blocks[^\n]*visibility/i);
    }
  });
});
