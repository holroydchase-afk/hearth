// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME H2+H3+H4 (BBT-9, BBT-11, BBT-14), written first (red) by qa-tdd, Nov 30.
// Chase, Nov 30: no users; adopt Building Blocks' names, props and looks wherever they differ; no aliases, no compat layer.
// Contract for the engineer:
//   - ui/theme.ts, ui/tokens.ts and ui/kit.tsx are deleted; ui/fonts.ts stays.
//   - Nothing under app/src imports them, nor the old contexts (BigTextContext, LookContext, PhoneA11yContext, ThemeContext).
//   - Everything comes from '@holroyd/building-blocks/native'.
import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '..', '..');

function walk(dir: string, tests: boolean): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules') continue;
      out.push(...walk(p, tests));
    } else if (/\.tsx?$/.test(e.name) && (tests || !/\.test\.tsx?$/.test(e.name)) && p !== __filename) out.push(p);
  }
  return out;
}
const all = () => walk(SRC, true);
const rel = (f: string) => path.relative(SRC, f);
function hits(re: RegExp, files: string[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`))) {
      out.push(`${rel(f)}:${text.slice(0, m.index).split('\n').length}  ${m[0].slice(0, 80)}`);
    }
  }
  return out;
}

describe('BBT-9 the old theme, tokens and contexts are gone', () => {
  it('BBT-9 ui/theme.ts, ui/tokens.ts and ui/kit.tsx do not exist; ui/fonts.ts does', () => {
    expect(['theme.ts', 'tokens.ts', 'kit.tsx'].filter((f) => fs.existsSync(path.join(SRC, 'ui', f)))).toEqual([]);
    expect(fs.existsSync(path.join(SRC, 'ui', 'fonts.ts'))).toBe(true);
  });

  it('BBT-9 nothing under app/src imports ui/theme, ui/tokens or ui/kit (any relative spelling), tests included', () => {
    expect(
      hits(
        /from\s+['"](?:\.{1,2}\/)+(?:ui\/)?(?:theme|tokens|kit)['"]|from\s+['"][^'"]*\/ui\/(?:theme|tokens|kit)['"]/,
        all(),
      ),
    ).toEqual([]);
  });

  it("BBT-9 BigTextContext, LookContext, PhoneA11yContext and Hearth's ThemeContext are not mentioned anywhere", () => {
    expect(hits(/\b(BigTextContext|LookContext|PhoneA11yContext|ThemeContext)\b/, all())).toEqual([]);
  });

  it('BBT-9 the scan sees the app (sanity)', () => {
    expect(all().length).toBeGreaterThan(150);
  });
});

describe('BBT-11 easyView, theme.text and theme.font replace bigText, fontFamily and fontWeight', () => {
  const prod = () => walk(SRC, false).filter((f) => !f.includes(`${path.sep}test${path.sep}`));

  it('BBT-11 no bigText anywhere in app/src (it is easyView), tests included', () => {
    // state/__tests__/easyView.test.ts is exempt: it pins that the old stored key "bigText" is dropped (RD-74).
    expect(
      hits(
        /\bbigText\b/,
        all().filter((f) => !f.endsWith(path.join('state', '__tests__', 'easyView.test.ts'))),
      ),
    ).toEqual([]);
  });

  it('BBT-11 no theme.type[..].fontFamily or type.x.fontFamily (specs carry weight; use theme.text(name, emphasized) or theme.font)', () => {
    expect(hits(/\btype(?:\.\w+|\[[^\]]+\])\.fontFamily\b|\bt(?:heme)?\.type\b/, all())).toEqual([]);
  });

  it('BBT-11 no fontWeight in production code', () => {
    expect(hits(/\bfontWeight\b/, prod())).toEqual([]);
  });

  it('BBT-11 no hard-coded fontFamily outside ui/fonts.ts', () => {
    expect(
      hits(
        /\bfontFamily\b/,
        prod().filter((f) => f !== path.join(SRC, 'ui', 'fonts.ts')),
      ),
    ).toEqual([]);
  });
});

describe('BBT-14 the kit comes from Building Blocks', () => {
  it('BBT-14 no file under app/src defines Txt, Button, Choice, Field, BottomSheet, Screen or Card of its own', () => {
    expect(
      hits(
        /export\s+(?:function|const)\s+(Txt|Button|IconButton|BackButton|Choice|Field|BottomSheet|Screen|Card|MenuRow|AlertDialog|Notice|Loading)\b/,
        walk(SRC, false),
      ),
    ).toEqual([]);
  });

  it('BBT-14 production code imports the kit from @holroyd/building-blocks/native, never a deep path', () => {
    expect(hits(/from\s+['"]@holroyd\/building-blocks\/native\/[^'"]+['"]/, all())).toEqual([]);
    const usesKit = hits(/<(Txt|Button|BottomSheet)\b/, walk(SRC, false));
    expect(usesKit.length).toBeGreaterThan(20);
  });

  it('BBT-14 every call site passes the words BB now requires: BottomSheet has a label, AddCard has an icon', () => {
    const bad: string[] = [];
    for (const f of walk(SRC, false)) {
      const text = fs.readFileSync(f, 'utf8');
      for (const m of text.matchAll(/<(BottomSheet|AddCard)\b([^>]*?)(?:>|\/>)/gs)) {
        const need = m[1] === 'BottomSheet' ? /\blabel=/ : /\bicon=/;
        if (!need.test(m[2] ?? ''))
          bad.push(`${rel(f)}  <${m[1]}> without ${m[1] === 'BottomSheet' ? 'label' : 'icon'}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
