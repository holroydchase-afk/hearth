// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME (BBT-14, risk 2): a screen or part rendered outside AppProvider needs Building Blocks' ThemeProvider
// with Hearth's bundled fonts (and Sage, the app's default look, unless a theme is named), or it silently goes BB's Paper, light, standard, with the system font.
import { ThemeProvider, type ThemeName } from '@holroyd/building-blocks/native';
import { render } from '@testing-library/react-native';
import React, { type ReactElement } from 'react';
import { BB_FONTS, hearthPreset } from '../ui/hearthTheme';
import { SAGE_PALETTE } from '../ui/sageTheme';

export interface ThemeOpts {
  theme?: ThemeName;
  dark?: boolean;
  easyView?: boolean;
  highContrast?: boolean;
  reduceMotion?: boolean;
  os?: 'ios' | 'android' | 'web';
}

const wrap = (ui: ReactElement, { easyView, ...o }: ThemeOpts) => (
  <ThemeProvider
    {...(o.theme === undefined ? { palette: SAGE_PALETTE } : {})}
    {...o}
    preset={hearthPreset(easyView === true)}
    fonts={BB_FONTS}
  >
    {ui}
  </ThemeProvider>
);

export function renderWithTheme(ui: ReactElement, opts: ThemeOpts = {}) {
  const utils = render(wrap(ui, opts));
  return { ...utils, rerender: (next: ReactElement) => utils.rerender(wrap(next, opts)) };
}
