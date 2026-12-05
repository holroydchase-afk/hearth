// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SAGE-THEME (docs/product/SPEC-SAGE-DEFAULT.md, #256): Hearth's standard look, a calm sage and emerald. It is Hearth's own
// palette, handed to Building Blocks' ThemeProvider as `palette`; Paper and the nine fruits stay BB's named themes.
// Status colours (safe, danger, scrim) come from BB's Paper so every theme says "error" the same way.
import { paletteFor, type ColorPalette, type Colors, type ThemeName } from '@holroyd/building-blocks/native';

/** What a person can pick: Sage (the standard) or any Building Blocks theme. */
export type HearthThemeName = ThemeName | 'sage';

const shared = (dark: boolean) => {
  const p = paletteFor('ios', dark, 'paper');
  return {
    safe: p.safe,
    safeSoft: p.safeSoft,
    danger: p.danger,
    onDanger: p.onDanger,
    dangerText: p.dangerText,
    scrim: p.scrim,
  };
};

// The intake's border #7C9A87 is decorative only (never text) and is 2.99:1 on the page, just under the 3:1 a control's outline
// needs, so the outline role (`tabLine`) is a notch deeper sage; the soft `line` stays the hairline.
const light: Colors = {
  bg: '#FBFCFA',
  surface: '#F1F6F2',
  fill: '#F1F6F2',
  accentSoft: '#E4EEE6',
  ink: '#1B2A22',
  muted: '#4B5E54',
  line: '#D3E0D7',
  accent: '#0B7A4B',
  accentInk: '#FFFFFF',
  photo: '#DCE8DF',
  tabLine: '#6B8A76',
  ...shared(false),
};

const dark: Colors = {
  bg: '#0F1A14',
  surface: '#16241C',
  fill: '#1D2F24',
  accentSoft: '#1F3A2C',
  ink: '#E8F1EB',
  muted: '#A9BDB0',
  line: '#2A3F32',
  accent: '#9BE6BF',
  accentInk: '#000000',
  photo: '#1D2F24',
  tabLine: '#5E7A69',
  ...shared(true),
};

export const SAGE_PALETTE: ColorPalette = { light, dark };
