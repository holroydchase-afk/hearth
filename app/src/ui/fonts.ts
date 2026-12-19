// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Hearth's font files and family names (SPEC-BB-THEME BBT-13). One bundled file per weight; no network, no CDN.
import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_500Medium } from '@expo-google-fonts/atkinson-hyperlegible-next/500Medium';
import { AtkinsonHyperlegibleNext_600SemiBold } from '@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold';

// FONT-1..FONT-3 (DEC-78, Chase Nov 21; replaces RD-2 / DEC-59's phone font): Atkinson Hyperlegible Next on
// iPhone, Android and the web. Regular for reading; SemiBold for names, titles, buttons, the picked tab and the large
// title; Medium for a person's name on a post (RD-48). The weight comes from the family, never a font-weight style: Android
// can't synthesize a weight from one family. No Bold anywhere (RD-55, DEC-65), never Light, italics or all caps.
export const FONT = {
  regular: 'AtkinsonHyperlegibleNext_400Regular',
  medium: 'AtkinsonHyperlegibleNext_500Medium',
  semibold: 'AtkinsonHyperlegibleNext_600SemiBold',
} as const;
export type FontWeightName = keyof typeof FONT;

/** For expo-font's useFonts in the root layout (bundled assets, loaded once). */
export const FONT_FILES: Record<string, number> = {
  [FONT.regular]: AtkinsonHyperlegibleNext_400Regular,
  [FONT.medium]: AtkinsonHyperlegibleNext_500Medium,
  [FONT.semibold]: AtkinsonHyperlegibleNext_600SemiBold,
};

/** REACT-13b: on the web the color emoji fonts come first, so the browser draws the phone-style emoji at the size asked
 *  for instead of falling back from the text font. iPhone and Android keep the phone's own emoji font (REACT-11). */
export const EMOJI_WEB_STYLE = {
  fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
} as const;

/** The `--font-body` of docs/design/themes.css (BBT-16): the family Hearth's web users get, with the system as fallback. */
export const WEB_FONT = { fontFamily: '"Atkinson Hyperlegible Next", system-ui, sans-serif' } as const;
