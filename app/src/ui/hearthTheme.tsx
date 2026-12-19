// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// What Hearth keeps of its theme after SPEC-BB-THEME: everything generic is Building Blocks' (`/native`); this file holds
// Hearth's own choices built from it. The bundled font is in ui/fonts.ts (DEC-78).
import { EASY_VIEW_PRESET } from '@holroyd/building-blocks/easy-view';
import {
  IconProvider,
  ThemeProvider,
  TYPE,
  isDark,
  useTheme,
  type IconRender,
  type TextStyleName,
  type Theme,
  type ThemePreset,
} from '@holroyd/building-blocks/native';
import { SymbolView } from 'expo-symbols';
import React, { createContext, useContext, type ReactNode } from 'react';
import { View, useColorScheme, type TextStyle } from 'react-native';
import { FONT } from './fonts';
import { SAGE_PALETTE } from './sageTheme';

/** Building Blocks' fonts are Hearth's three family names (one object, so the theme value stays stable). */
export const BB_FONTS = { regular: FONT.regular, medium: FONT.medium, semibold: FONT.semibold } as const;

/** Hearth's two presets (SPEC-SAGE-DEFAULT BUMP-3): Building Blocks' base is a 44 pt target, but Hearth's rule is 48 pt
 *  everywhere (CLAUDE.md rule 3), so Hearth's standard keeps the standard type set with a 48 pt target. Easy view is
 *  Building Blocks' own preset. The one place Hearth picks a preset. */
export const HEARTH_STANDARD_PRESET: ThemePreset = Object.freeze({
  name: 'standard',
  type: 'standard',
  minTarget: 48,
  roomy: false,
});
export const hearthPreset = (easyView: boolean): ThemePreset => (easyView ? EASY_VIEW_PRESET : HEARTH_STANDARD_PRESET);

/** SPEC-VIEWER: the sizes of the named styles the full-screen viewer uses (always the standard set, VIEWER-9/10). */
export const VIEWER_TYPE = {
  headline: TYPE.standard.headline.fontSize,
  caption1: TYPE.standard.caption1.fontSize,
  body: TYPE.standard.body.fontSize,
  title3: TYPE.standard.title3.fontSize,
  title2: TYPE.standard.title2.fontSize,
} as const;

/** Every symbol is drawn by expo-symbols on iPhone, Android and the web (the Material Symbols font there), as before.
 *  Building Blocks' own web drawing is a plain text glyph, which would make the demo's icons letters. Decorative: hidden
 *  from screen readers (the words beside it carry the meaning). */
const drawSymbol: IconRender = (icon, { color, size }) => (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <SymbolView
      name={{ ios: icon.sf as never, android: icon.md as never, web: icon.md as never }}
      size={size}
      tintColor={color}
    />
  </View>
);

/** Hearth's icons for everything inside it (AppProvider and the screens drawn outside it). */
export function HearthIcons({ children }: { children: ReactNode }) {
  return <IconProvider render={drawSymbol}>{children}</IconProvider>;
}

/** True inside the Sage look (a palette, not a BB theme name), so ThemeOverride can keep it (SAGE-THEME). */
export const SageScope = createContext(false);

/** Sage, standard text, Hearth's font, light or dark with the phone: for the few screens drawn outside AppProvider
 *  (the crash screen, a start-up error), which have no owner pick yet. */
export function PhoneTheme({ children }: { children: ReactNode }) {
  const dark = isDark('system', useColorScheme());
  return (
    <ThemeProvider palette={SAGE_PALETTE} dark={dark} fonts={BB_FONTS} preset={HEARTH_STANDARD_PRESET}>
      <HearthIcons>{children}</HearthIcons>
    </ThemeProvider>
  );
}

/** A part of the screen that keeps the owner's theme, Increase Contrast and Reduce Motion but sets its own dark mode
 *  or Easy view: the demo's panel and bar (never enlarged by Easy view, DEMO-EASY-1), the full-screen video (always the
 *  dark set, GUX-R2). Whatever it is not given comes from the theme around it. */
export function ThemeOverride({
  children,
  ...o
}: Partial<Pick<Theme, 'theme' | 'dark' | 'easyView' | 'highContrast' | 'reduceMotion'>> & { children: ReactNode }) {
  const t = useTheme();
  const sage = useContext(SageScope) && o.theme === undefined;
  return (
    <ThemeProvider
      {...(sage ? { palette: SAGE_PALETTE } : { theme: o.theme ?? t.theme })}
      dark={o.dark ?? t.dark}
      preset={o.easyView === undefined ? t.preset : hearthPreset(o.easyView)}
      highContrast={o.highContrast ?? t.highContrast}
      reduceMotion={o.reduceMotion ?? t.reduceMotion}
      os={t.os}
      fonts={t.fonts}
    >
      <SageScope.Provider value={sage}>{children}</SageScope.Provider>
    </ThemeProvider>
  );
}

/** The named text styles at their standard size in both Easy view modes, with Hearth's font (VIEWER-9/10, TYPE-6): for
 *  the parts that never grow with Easy view (the full-screen viewer). */
export function useStandardText(): (name: TextStyleName, emphasized?: boolean) => TextStyle {
  const { font } = useTheme();
  return (name, emphasized = false) => {
    const s = TYPE.standard[name];
    return { ...font(emphasized ? 'semibold' : s.weight), fontSize: s.fontSize, lineHeight: s.lineHeight };
  };
}
