// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// RD-1..RD-3, RD-5, RD-6, RD-8 (docs/product/SPEC-REDESIGN.md, phase 1a "The look", DEC-59): white and true
// black with one accent (Ember by default), the phone's own font, outline icons, Apple's corners.
// Lint-style checks for RD-3, RD-4, RD-6, RD-7 and RD-8 live in redesignLint.test.ts.
import { render, screen } from '@testing-library/react-native';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import pkg from '../../../package.json';
import { FakeBackend } from '../../api/fake/FakeBackend';
import { HelpScreen } from '../../screens/HelpScreen';
import { MeScreen } from '../../screens/MeScreen';
import { GalleryScreen } from '../../test/redesignScreens';
import { HearthTabBar, tabsFor } from '../../screens/TabBar';
import { renderApp } from '../../test/renderApp';
import { seedPost } from '../../test/seed';
import {
  Button,
  contrast,
  dialogRadius,
  GroupedSection,
  paletteFor,
  RADIUS,
  THEME_NAMES,
  type ThemeName,
  Txt,
  useTheme,
} from '@holroyd/building-blocks/native';
import { renderWithTheme } from '../../test/renderWithTheme';
import FRUIT from './fixtures/fruit-palettes.json';

// qa-tdd, Nov 18: RD-3 / RD-24's Ember / Forest / Plum are superseded by RD-94 / RD-95's themes (DEC-68): Paper
// (default), Avocado, Pomegranate. A theme now changes the page as well as the accent.
// qa-tdd, Nov 23: FRUIT-1 (DEC-80) replaces the three DEC-68 themes with Paper plus nine fruits.
// Accents: Pomegranate's moved from RD-95's #A3172F / #FF8597 to the JSON's; the other fruits come from the fixture.
type ColorName =
  | 'paper'
  | 'avocado'
  | 'pomegranate'
  | 'blood-orange'
  | 'kiwi'
  | 'fig'
  | 'dragon-fruit'
  | 'watermelon'
  | 'beet'
  | 'red-cabbage';
const ACCENTS: Record<string, { light: string; dark: string }> = {
  paper: { light: '#AD371D', dark: '#FF8A65' },
  avocado: { light: '#2F5419', dark: '#7ED69B' }, // qa-tdd Nov 20: RD-111 / RD-112 (Hass avocado, DEC-76)
  ...Object.fromEntries(
    Object.entries(FRUIT as unknown as Record<string, { light: { accent: string }; dark: { accent: string } }>)
      .filter(([k]) => k !== 'avocado')
      .map(([k, v]) => [k, { light: v.light.accent, dark: v.dark.accent }]),
  ),
};
const pf = paletteFor as unknown as (
  os: string,
  dark: boolean,
  n?: string,
  high?: boolean,
) => ReturnType<typeof paletteFor>;
const NEUTRAL_KEYS = ['bg', 'surface', 'ink', 'muted', 'line', 'fill', 'photo'] as const;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Black-and-white means no warm (or any) tint: channels within 8 of each other (Apple's own grays pass). */
/** RD-84/85: warm paper grays, red ≥ green ≥ blue, and still a gray: channels within 40 of each other (paper itself
 *  spreads 31). qa-tdd: the cap keeps an accent (Ember #AD371D is R ≥ G ≥ B too) from passing as a page gray. */
const paperFamily = (h: string) => {
  const [r, g, b] = rgb(h);
  return r! >= g! && g! >= b! && r! - b! <= 40;
};
const MODES = [false, true] as const;
/** RD-3 / RD-24: the three choices, fixed here so a missing one fails instead of being skipped. */
const CHOICES = [
  'paper',
  'avocado',
  'pomegranate',
  'blood-orange',
  'kiwi',
  'fig',
  'dragon-fruit',
  'watermelon',
  'beet',
  'red-cabbage',
] as ColorName[];

describe('RD 1a the look: black and white with one accent', () => {
  // RD-1's white / true black → RD-84/85's tan paper → RD-94 Paper (DEC-68, Chase Nov 18 14:55Z): off-white #F7F7F4, dark #131210.
  it('RD-1 → RD-94 light mode is Paper #F7F7F4 with near-black words; dark mode is #131210 with near-white words', () => {
    for (const os of ['ios', 'android', 'web'] as const) {
      const light = paletteFor(os, false);
      const dark = paletteFor(os, true);
      expect({ os, bg: light.bg }).toEqual({ os, bg: '#F7F7F4' });
      expect({ os, bg: dark.bg }).toEqual({ os, bg: '#131210' });
      // engineer, flagged for qa-tdd: paper tops out near 16:1 even for pure black; RD-86 asks 7:1, we keep 14.
      expect(contrast(light.ink, light.bg)).toBeGreaterThanOrEqual(14);
      expect(contrast(dark.ink, dark.bg)).toBeGreaterThanOrEqual(15);
    }
  });

  // engineer, flagged for qa-tdd: since RD-84/85 the grays are the paper family (R ≥ G ≥ B), not neutral; the old
  // (pre-DEC-59) warm palette still must not come back.
  it.each(MODES)(
    'RD-1 → RD-94 Paper is a soft warm gray family (dark %s), and neither the old warm palette nor the tan paper returns',
    (dark) => {
      const OLD_WARM = [
        '#FAF6F1',
        '#171311',
        '#241E1B',
        '#1F1A17',
        '#F6EFE9',
        '#EFE8E1',
        '#352C27',
        '#DDD3C9',
        '#40362F',
        '#5E5650',
        '#BDB2A9',
        '#F1E9D2',
        '#14100D',
        '#E6DFC9',
        '#DBD4BF',
      ];
      for (const n of ['paper'] as ColorName[]) {
        const c = pf('ios', dark, n);
        for (const k of NEUTRAL_KEYS) {
          expect({ n, k, v: c[k], paper: paperFamily(c[k]) }).toEqual({ n, k, v: c[k], paper: true });
          expect(OLD_WARM).not.toContain(c[k].toUpperCase());
        }
      }
    },
  );

  // qa-tdd, Nov 21: RD-2's "phone's own font" is reversed by DEC-78 / FONT-1..FONT-4 (font.test.tsx): Atkinson
  // Hyperlegible Next everywhere, the weight carried by the family. RD-55's "no Bold anywhere" stays.
  it('RD-2 → FONT-2 Atkinson Hyperlegible Next is a dependency and every kit Text asks for an Atkinson family', () => {
    expect(Object.keys(pkg.dependencies).filter((d) => d.startsWith('@expo-google-fonts/'))).toEqual([
      '@expo-google-fonts/atkinson-hyperlegible-next',
    ]);
    renderWithTheme(
      <>
        <Txt>Body words</Txt>
        <Txt tone="muted">Quiet words</Txt>
        <Txt variant="headline">Grandma Jo</Txt>
        <Txt variant="title2">A title</Txt>
        <Txt variant="largeTitle">Large title</Txt>
        <Button label="Send" onPress={() => {}} />
      </>,
    );
    for (const w of ['Body words', 'Quiet words', 'Grandma Jo', 'A title', 'Large title', 'Send']) {
      const fam = StyleSheet.flatten(screen.getByText(w).props.style).fontFamily as string | undefined;
      expect({ w, fam }).toEqual({
        w,
        fam: expect.stringMatching(/^AtkinsonHyperlegibleNext_(400Regular|500Medium|600SemiBold)$/),
      });
    }
  });

  // Updated Nov 17 for RD-55 (DEC-65, Chase: "our fonts are very heavy"): no Bold anywhere, the large title included.
  // qa-tdd, Nov 21 (DEC-78): the weight is now the Atkinson family, not fontWeight (Android can't synthesize it).
  it('RD-2 RD-55 → FONT-2 Regular or SemiBold family only; the large title is SemiBold too (no Bold anywhere)', () => {
    renderWithTheme(
      <>
        <Txt>Body words</Txt>
        <Txt tone="muted">Quiet words</Txt>
        <Txt variant="headline">Grandma Jo</Txt>
        <Txt variant="title2">A title</Txt>
        <Txt variant="largeTitle">Large title</Txt>
        <Button label="Send" onPress={() => {}} />
      </>,
    );
    const fam = (t: string) => String(StyleSheet.flatten(screen.getByText(t).props.style).fontFamily);
    expect({ body: fam('Body words'), muted: fam('Quiet words') }).toEqual({
      body: 'AtkinsonHyperlegibleNext_400Regular',
      muted: 'AtkinsonHyperlegibleNext_400Regular',
    });
    for (const t of ['Grandma Jo', 'A title', 'Send', 'Large title'])
      expect({ t, fam: fam(t) }).toEqual({ t, fam: 'AtkinsonHyperlegibleNext_600SemiBold' });
  });

  it('RD-3 → RD-94/95 FRUIT-1 one accent per theme, from one setting: Paper (default) and the nine fruits, light and dark', () => {
    expect(THEME_NAMES).toEqual([
      'paper',
      'avocado',
      'pomegranate',
      'blood-orange',
      'kiwi',
      'fig',
      'dragon-fruit',
      'watermelon',
      'beet',
      'red-cabbage',
    ]);
    expect(paletteFor('ios', false)).toEqual(pf('ios', false, 'paper'));
    for (const n of CHOICES) {
      expect({ n, light: pf('ios', false, n).accent, dark: pf('ios', true, n).accent }).toEqual({ n, ...ACCENTS[n] });
      for (const dark of MODES) {
        expect(pf('android', dark, n)).toEqual(pf('ios', dark, n));
        expect(pf('web', dark, n)).toEqual(pf('ios', dark, n));
      }
    }
  });

  it('RD-3 → RD-95 status colors are shared by every theme (only page colors and the accent change)', () => {
    for (const dark of MODES) {
      const base = pf('ios', dark, 'paper');
      for (const n of CHOICES) {
        const c = pf('ios', dark, n);
        // BB bump (85e42c9): dark danger is nudged per theme to keep black words on it at 4.5:1; light stays shared.
        for (const k of (dark ? ['safe', 'onDanger', 'scrim'] : ['safe', 'danger', 'onDanger', 'scrim']) as (
          'safe' | 'danger' | 'onDanger' | 'scrim'
        )[])
          expect({ n, dark, k, v: c[k] }).toEqual({ n, dark, k, v: base[k] });
      }
    }
  });

  it('RD-3 → RD-97 useTheme resolves the palette from the one theme setting', () => {
    function Probe() {
      const { c } = useTheme();
      return <Text testID="probe">{`${c.bg} ${c.accent}`}</Text>;
    }
    for (const n of CHOICES) {
      const r = renderWithTheme(<Probe />, { theme: n as ThemeName });
      const p = pf(Platform.OS, false, n);
      expect({ n, probe: screen.getByTestId('probe').props.children }).toEqual({ n, probe: `${p.bg} ${p.accent}` });
      r.unmount();
    }
  });

  it.each(
    CHOICES.flatMap((n) =>
      MODES.flatMap(
        (dark) =>
          [
            [n, dark, false],
            [n, dark, true],
          ] as const,
      ),
    ),
  )(
    'RD-5 %s (dark %s, Increase Contrast %s): the accent reads 4.5:1 on the screen and on rows, and words on it read',
    (n, dark, high) => {
      const c = pf('ios', dark, n, high);
      expect({ onBg: contrast(c.accent, c.bg) >= 4.5 }).toEqual({ onBg: true });
      expect({ onSurface: contrast(c.accent, c.surface) >= 4.5 }).toEqual({ onSurface: true });
      expect({ onFill: contrast(c.accent, c.fill) >= 4.5 }).toEqual({ onFill: true });
      expect({ wordsOnAccent: contrast(c.accentInk, c.accent) >= 4.5 }).toEqual({ wordsOnAccent: true });
      expect({ body: contrast(c.ink, c.bg) >= 7, muted: contrast(c.muted, c.bg) >= 4.5 }).toEqual({
        body: true,
        muted: true,
      });
    },
  );

  it.each(CHOICES.flatMap((n) => MODES.map((dark) => [n, dark] as const)))(
    'RD-5 %s (dark %s): Increase Contrast still gives its own, stronger set',
    (n, dark) => {
      const normal = pf('ios', dark, n);
      const high = pf('ios', dark, n, true);
      expect(contrast(high.accent, high.bg)).toBeGreaterThan(contrast(normal.accent, normal.bg));
      expect(contrast(high.muted, high.bg)).toBeGreaterThanOrEqual(7);
    },
  );

  // Updated Nov 17 for RD-47 (DEC-65): Search and By date left the top bar; the "Search photos" field takes Search's place.
  it('RD-4 RD-47 the "Search photos" field is never the accent (words and icon)', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Sandcastle' });
    await renderApp(<GalleryScreen />, { be, user: 'jo' });
    const c = paletteFor(Platform.OS as 'ios', false);
    const field = (await screen.findAllByLabelText('Search photos')).find((n) => typeof n.type === 'string')!;
    const colors = [field, ...field.findAll((n) => typeof n.type === 'string')].flatMap((n) => {
      const s = StyleSheet.flatten(n.props.style) ?? {};
      return [s.color, n.props.tintColor, n.props.placeholderTextColor].filter(Boolean);
    });
    for (const sym of field.findAll((n) => n.type === SymbolView))
      colors.push((sym.props as { tintColor?: string }).tintColor);
    expect(colors).not.toContain(c.accent);
    expect(screen.queryByRole('button', { name: 'Show photos by the date they were taken' })).toBeNull();
  });

  it('RD-6 the picked tab changes color, not fill: the same outline symbol, picked or not', () => {
    const tabs = tabsFor('owner');
    const iconOf = (current: (typeof tabs)[number]['name'], tab: number) => {
      const r = render(<HearthTabBar role="owner" current={current} onNavigate={() => {}} />);
      const p = screen.UNSAFE_getAllByType(SymbolView)[tab]!.props as {
        name: { ios: string; android: string };
        tintColor: string;
        type?: string;
      };
      r.unmount();
      return p;
    };
    tabs.forEach((t, i) => {
      const other = tabs[(i + 1) % tabs.length]!.name;
      const picked = iconOf(t.name, i);
      const rest = iconOf(other, i);
      expect({ tab: t.name, ios: picked.name.ios, android: picked.name.android }).toEqual({
        tab: t.name,
        ios: rest.name.ios,
        android: rest.name.android,
      });
      expect({ tab: t.name, ios: picked.name.ios }).toEqual({
        tab: t.name,
        ios: expect.not.stringMatching(/\.fill\b/),
      });
      expect(picked.tintColor).not.toBe(rest.tintColor);
    });
  });

  it('RD-8 corners: 12 for rows and cards, 14 for iPhone dialogs and 28 for Android, nothing rounder than 12 but pills', () => {
    expect(RADIUS.medium).toBe(12);
    expect(dialogRadius('ios')).toBe(14);
    expect(dialogRadius('android')).toBe(28);
    // RD-8: the old 20 pt "large" corner (event card, reply box) is gone; rows use 12.
    const allowed = new Set([0, 4, 12, 16, 999]); // RD-44/RD-54 (Nov 17): 16 for photo tiles, like Apple Photos
    for (const [k, v] of Object.entries(RADIUS)) expect({ k, v, ok: allowed.has(v) }).toEqual({ k, v, ok: true });
  });

  // RD-34 (Nov 16): Card is plain now; the grouped (Settings-style) section carries the 12 pt corners.
  it('RD-8 rows and grouped sections are 12 corners on iPhone', () => {
    render(
      <GroupedSection testID="row">
        <Txt>Row</Txt>
      </GroupedSection>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('row').props.style).borderRadius).toBe(12);
  });

  it.each([
    ['owner on Me', 'chase', () => <MeScreen />],
    ['grandparent on Help', 'jo', () => <HelpScreen />],
  ] as const)('RD-8 no card inside a card (%s)', async (_n, user, ui) => {
    await renderApp(ui(), { user });
    // GUX-R10 (Nov 16): Help no longer has Light or dark; wait for a section both screens keep.
    await screen.findByText('How should we tell you about new photos?');
    const cards = screen.UNSAFE_getAllByType(GroupedSection); // RD-34: the grouped section is the boxed one now
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      const inner = card.findAll((n) => n.type === GroupedSection && n !== card);
      expect(inner).toHaveLength(0);
    }
  });
});
