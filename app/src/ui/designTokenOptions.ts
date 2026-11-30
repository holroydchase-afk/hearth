// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME BBT-16: Hearth's words for Building Blocks' token generators. With them `portableTokens` and
// `themesCss` reproduce docs/design/tokens.json and themes.css byte for byte (designTokens.test.ts).
import type { PortableTokensOptions, ThemesCssOptions } from '@holroyd/building-blocks/native';
import { FONT, WEB_FONT } from './fonts';

export const HEARTH_TOKEN_OPTIONS: PortableTokensOptions = {
  name: 'Hearth',
  description:
    'Hearth design tokens, generated from app/src/ui/theme.ts (DS-2, DS-13, RD-1..RD-8, RD-44, RD-55, RD-94..RD-96). Do not edit by hand.',
  font: {
    description: 'Atkinson Hyperlegible Next (bundled on iPhone, Android and the web; DEC-78)',
    rules:
      'Regular for reading; SemiBold for titles, buttons, the picked tab and the large title; Medium for a name on a post. No Bold, Light, italics or all caps (RD-55).',
  },
  fonts: { regular: FONT.regular, semibold: FONT.semibold },
};

export const HEARTH_CSS_OPTIONS: ThemesCssOptions = {
  attribute: 'data-hearth-theme',
  header: [
    '/* Studio themes: Paper (default) and nine fruits. Generated from app/src/ui/theme.ts in',
    '   holroydchase-afk/hearth (cd app && UPDATE_TOKENS=1 npx jest designTokens). Do not edit by hand.',
    '   Use: <html data-hearth-theme="avocado">; add data-mode="dark" or "light" to force a mode (otherwise the',
    '   device decides) and data-contrast="more" for the high-contrast set. Each color is given twice: the studio',
    '   name (--accent) and its Material 3 role (--md-sys-color-primary). See docs/design/STUDIO-CORE.md. */',
  ].join('\n'),
  ...WEB_FONT,
};
