// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME H2 (BBT-16), written first (red) by qa-tdd, Nov 30.
// Contract: app/src/ui/designTokenOptions.ts exports HEARTH_TOKEN_OPTIONS (PortableTokensOptions: name, description, font,
// fonts) and HEARTH_CSS_OPTIONS (ThemesCssOptions: attribute 'data-hearth-theme', header, fontFamily). With them BB's
// portableTokens/themesCss reproduce docs/design/tokens.json and themes.css byte for byte (no UPDATE_TOKENS needed);
// designTokens.test.ts is converted to use them and the old ui/tokens.ts is deleted.
import { portableTokens, themesCss, THEME_NAMES } from '@holroyd/building-blocks/native';
import fs from 'fs';
import path from 'path';
import { FONT } from '../fonts';

const opts = () => require('../designTokenOptions') as typeof import('../designTokenOptions');
const dir = path.join(__dirname, '..', '..', '..', '..', 'docs', 'design');
const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf8');

describe("BBT-16 design tokens come from Building Blocks with Hearth's options", () => {
  it('BBT-16 docs/design/tokens.json equals portableTokens(HEARTH_TOKEN_OPTIONS), no diff', () => {
    expect(JSON.stringify(portableTokens(opts().HEARTH_TOKEN_OPTIONS), null, 2) + '\n').toBe(read('tokens.json'));
  });

  it('BBT-16 docs/design/themes.css equals themesCss(HEARTH_CSS_OPTIONS), no diff', () => {
    expect(themesCss(opts().HEARTH_CSS_OPTIONS)).toBe(read('themes.css'));
  });

  it("BBT-16 the options carry Hearth's words: name, theme attribute, Atkinson family and the bundled font names", () => {
    const { HEARTH_TOKEN_OPTIONS: t, HEARTH_CSS_OPTIONS: c } = opts();
    expect(t.name).toBe('Hearth');
    expect(t.font?.description).toMatch(/^Atkinson Hyperlegible Next/);
    expect(t.fonts).toEqual({ regular: FONT.regular, semibold: FONT.semibold });
    expect(c.attribute).toBe('data-hearth-theme');
    expect(c.fontFamily).toBe('"Atkinson Hyperlegible Next", system-ui, sans-serif');
  });

  it('BBT-16 all 10 themes are in the files, each with light, dark and high-contrast blocks', () => {
    const css = read('themes.css');
    const json = JSON.parse(read('tokens.json')) as { themes: Record<string, unknown> };
    expect(Object.keys(json.themes)).toEqual([...THEME_NAMES]);
    for (const n of THEME_NAMES)
      for (const s of [
        `[data-hearth-theme="${n}"]`,
        `[data-hearth-theme="${n}"][data-mode="dark"]`,
        `[data-hearth-theme="${n}"][data-contrast="more"]`,
      ])
        expect(css).toContain(s);
  });

  it('BBT-16 ui/tokens.ts is gone and designTokens.test.ts no longer imports it', () => {
    expect(fs.existsSync(path.join(__dirname, '..', 'tokens.ts'))).toBe(false);
    expect(fs.readFileSync(path.join(__dirname, 'designTokens.test.ts'), 'utf8')).not.toMatch(/from '\.\.\/tokens'/);
  });
});
