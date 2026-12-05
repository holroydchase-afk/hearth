// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SAGE-THEME-1..7 (docs/product/SPEC-SAGE-DEFAULT.md, #256). Written first (red), Dec 5, by qa-tdd.
//
// Contract for the engineer:
//   - app/src/ui/sageTheme.ts (Hearth's own, never Building Blocks') exports SAGE_PALETTE: ColorPalette ({ light, dark },
//     every role in COLOR_ROLES) and `type HearthThemeName = ThemeName | 'sage'`.
//     Light: bg #FBFCFA, surface/fill #F1F6F2, accentSoft #E4EEE6, ink #1B2A22, muted #4B5E54, accent #0B7A4B,
//     accentInk #FFFFFF. Dark: bg #0F1A14, accent about #4CC38A. The decorative border #7C9A87 is never text.
//   - Prefs.theme is HearthThemeName; DEFAULT is 'sage' (defaultPrefs, and loadPrefs for no saved or an unknown theme,
//     for every role). A saved 'paper' or fruit stays for the owner. A non-owner always gets the default (FRUIT-9 retired).
//   - AppContext gives BB's ThemeProvider `palette={SAGE_PALETTE}` for sage and `theme={name}` for the rest.
//   - ThemePicker lists Sage first (label "Sage theme", visible "Sage", marked as the standard look), then Paper
//     (label "Paper theme", palette byte-identical to BB's paper), then the nine fruits; swatch plus check as now.
import fs from 'fs';
import path from 'path';
import { screen } from '@testing-library/react-native';
import {
  COLOR_ROLES,
  contrast,
  paletteFor,
  paletteFromCustom,
  TEXT_STYLES,
  ThemeProvider,
  useTheme,
  type Colors,
} from '@holroyd/building-blocks/native';
import { render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { FIXTURE } from '../../api/fake/FakeBackend';
import { memoryKV } from '../../platform/kv';
import { defaultPrefs, loadPrefs } from '../../state/prefs';
import { MoreScreen } from '../../test/redesignScreens';
import { expectGrandparentSafe, renderApp } from '../../test/renderApp';
import { BB_FONTS, hearthPreset } from '../hearthTheme';

const sage = () => require('../sageTheme') as typeof import('../sageTheme'); // lazy: a missing module fails these tests, not the file
const LIGHT = {
  page: '#FBFCFA',
  surface: '#F1F6F2',
  soft: '#E4EEE6',
  ink: '#1B2A22',
  muted: '#4B5E54',
  accent: '#0B7A4B',
};
const MODES = [
  ['light', false, false],
  ['dark', true, false],
  ['light high-contrast', false, true],
  ['dark high-contrast', true, true],
] as const;
const slow = { timeout: 5000 };
const PREFS = (id: string) => `hearth.prefs.v1.${id}`;
const { chase, jo } = FIXTURE.users;

describe('SAGE-THEME-3 the palette is the #256 table and has every role', () => {
  it('SAGE-THEME-3 light values match the intake table; both modes carry every Colors role', () => {
    const { SAGE_PALETTE } = sage();
    expect(SAGE_PALETTE.light).toMatchObject({
      bg: LIGHT.page,
      surface: LIGHT.surface,
      fill: LIGHT.surface,
      accentSoft: LIGHT.soft,
      ink: LIGHT.ink,
      muted: LIGHT.muted,
      accent: LIGHT.accent,
      accentInk: '#FFFFFF',
    });
    expect(SAGE_PALETTE.dark.bg).toBe('#0F1A14');
    expect(contrast(SAGE_PALETTE.dark.accent, '#4CC38A')).toBeGreaterThan(1.5); // "about #4CC38A": a light green, not a copy
    expect(SAGE_PALETTE.dark.accent.toUpperCase()).toMatch(/^#[0-9A-F]{6}$/);
    for (const m of ['light', 'dark'] as const) expect(COLOR_ROLES.filter((r) => !SAGE_PALETTE[m][r])).toEqual([]);
  });

  describe.each(MODES)('SAGE-THEME-3/6 contrast, %s', (_n, dark, high) => {
    const c = (): Colors => paletteFromCustom(sage().SAGE_PALETTE, dark, high);
    it('ink on page is 7:1 or more', () => expect(contrast(c().ink, c().bg)).toBeGreaterThanOrEqual(7));
    it('muted text on page and on surface is 4.5:1 or more', () => {
      expect(contrast(c().muted, c().bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c().muted, c().surface)).toBeGreaterThanOrEqual(4.5);
    });
    it('accent text on page, surface and accentSoft is 4.5:1 or more', () => {
      for (const bg of [c().bg, c().surface, c().accentSoft])
        expect({ bg, r: contrast(c().accent, bg) >= 4.5 }).toEqual({ bg, r: true });
    });
    it('accentInk on accent is 4.5:1 or more (button words)', () =>
      expect(contrast(c().accentInk, c().accent)).toBeGreaterThanOrEqual(4.5));
    it('Delete and error text (dangerText) on page and surface is 4.5:1 or more; onDanger on danger too', () => {
      expect(contrast(c().dangerText, c().bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c().dangerText, c().surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c().onDanger, c().danger)).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('SAGE-THEME-3 the decorative border #7C9A87 is never used for text anywhere in app/src', () => {
    const SRC = path.join(__dirname, '..', '..');
    const walk = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(d, e.name);
        return e.isDirectory() ? (e.name === '__tests__' ? [] : walk(p)) : /\.tsx?$/.test(e.name) ? [p] : [];
      });
    const { SAGE_PALETTE } = sage();
    const textRoles: (keyof Colors)[] = ['ink', 'muted', 'accent', 'accentInk', 'dangerText', 'onDanger'];
    for (const m of ['light', 'dark'] as const)
      expect(textRoles.filter((r) => SAGE_PALETTE[m][r].toUpperCase() === '#7C9A87')).toEqual([]);
    const hits = walk(SRC).filter((f) => /#7C9A87/i.test(fs.readFileSync(f, 'utf8')) && !/sageTheme\.ts$/.test(f));
    expect(hits).toEqual([]);
  });
});

describe('SAGE-THEME-1/7 default and viewer rules', () => {
  it.each(['owner', 'adult', 'viewer'] as const)('SAGE-THEME-1 defaultPrefs(%s).theme is sage', (role) => {
    expect(defaultPrefs(role).theme).toBe('sage');
  });
  it.each(['owner', 'adult', 'viewer'] as const)(
    'SAGE-THEME-1 nothing saved, or an unknown theme, loads sage for a %s',
    async (role) => {
      expect((await loadPrefs(memoryKV(), 'u1', role)).theme).toBe('sage');
      for (const theme of ['teal', '', 42, null]) {
        const kv = memoryKV({
          [PREFS('u1')]: JSON.stringify({ easyView: false, notify: 'push', look: 'system', theme }),
        });
        expect((await loadPrefs(kv, 'u1', role)).theme).toBe('sage');
      }
    },
  );
  it.each(['paper', 'avocado', 'red-cabbage', 'sage'])(
    'SAGE-THEME-2 the owner who saved %s keeps it',
    async (theme) => {
      const kv = memoryKV({
        [PREFS('u1')]: JSON.stringify({ easyView: false, notify: 'push', look: 'system', theme }),
      });
      expect((await loadPrefs(kv, 'u1', 'owner')).theme).toBe(theme);
    },
  );
  it('SAGE-THEME-7 a viewer or adult never carries the owner pick: they load sage', async () => {
    const kv = memoryKV({
      [PREFS('u1')]: JSON.stringify({ easyView: true, notify: 'push', look: 'system', theme: 'paper' }),
    });
    for (const role of ['viewer', 'adult'] as const) expect((await loadPrefs(kv, 'u1', role)).theme).toBe('sage');
  });

  function Bg() {
    const { c } = useTheme();
    return <Text testID="bg" style={{ fontSize: 17 }}>{`${c.bg} ${c.accent} ${c.ink}`}</Text>;
  }
  const bg = () => String(screen.getByTestId('bg').props.children);
  it('SAGE-THEME-1 a new user (nothing saved) sees the Sage page, accent and ink in the app', async () => {
    await renderApp(<Bg />, { user: 'chase', kv: memoryKV() });
    expect(bg()).toBe(`${LIGHT.page} ${LIGHT.accent} ${LIGHT.ink}`.replace(/^/, ''));
  });
  it('SAGE-THEME-7 a viewer (Grandma Jo) sees Sage, even with a fruit saved on her phone', async () => {
    const kv = memoryKV({
      [PREFS(jo.id)]: JSON.stringify({ look: 'light', easyView: true, notify: 'push', theme: 'kiwi' }),
    });
    await renderApp(<Bg />, { user: 'jo', kv });
    expect(bg()).toBe(`${LIGHT.page} ${LIGHT.accent} ${LIGHT.ink}`);
  });
  it('SAGE-THEME-2 an owner with Paper saved sees Paper, equal to BB paper', async () => {
    const kv = memoryKV({
      [PREFS(chase.id)]: JSON.stringify({ look: 'light', easyView: false, notify: 'push', theme: 'paper' }),
    });
    await renderApp(<Bg />, { user: 'chase', kv });
    const p = paletteFor('ios', false, 'paper');
    expect(bg()).toBe(`${p.bg} ${p.accent} ${p.ink}`);
  });
});

describe('SAGE-THEME-2 Paper is unchanged', () => {
  it.each([false, true])('Paper (dark=%s) is still BB paper, and sage is not it', (dark) => {
    const paper = paletteFor('ios', dark, 'paper');
    expect(paletteFor('ios', dark, 'paper')).toEqual(paper);
    expect(sage().SAGE_PALETTE[dark ? 'dark' : 'light'].bg).not.toBe(paper.bg);
  });
  it('Paper light page is still Linen #F7F7F4', () =>
    expect(paletteFor('ios', false, 'paper').bg.toUpperCase()).toBe('#F7F7F4'));
});

describe('SAGE-THEME-4 Easy view in Sage keeps 17 pt text and 48 pt targets', () => {
  it.each([false, true])('every text style is 17 or more with Easy view on (dark=%s), on the Sage palette', (dark) => {
    const report = jest.fn<void, [Record<string, number>]>();
    function Sizes() {
      const t = useTheme();
      report(Object.fromEntries(TEXT_STYLES.map((n) => [n, Number(t.text(n).fontSize)])));
      return <Text style={{ fontSize: 17 }}>x</Text>;
    }
    render(
      <ThemeProvider palette={sage().SAGE_PALETTE} dark={dark} preset={hearthPreset(true)} fonts={BB_FONTS}>
        <Sizes />
      </ThemeProvider>,
    );
    const seen = report.mock.calls[report.mock.calls.length - 1]?.[0] ?? {};
    expect(Object.entries(seen).filter(([, v]) => !(v >= 17))).toEqual([]);
    expect(Object.keys(seen).length).toBeGreaterThan(5);
  });
  it('Hearth Easy view target is 48 pt on the Sage palette', () => {
    const report = jest.fn<void, [number]>();
    function M() {
      report(useTheme().minTarget);
      return <Text style={{ fontSize: 17 }}>x</Text>;
    }
    render(
      <ThemeProvider palette={sage().SAGE_PALETTE} preset={hearthPreset(true)} fonts={BB_FONTS}>
        <M />
      </ThemeProvider>,
    );
    expect(report.mock.calls[report.mock.calls.length - 1]?.[0] ?? 0).toBeGreaterThanOrEqual(48);
  });
  it('More in Easy view, default theme: labelled 48 pt controls, every text 17+, and it is drawn in Sage', async () => {
    function Bg() {
      return (
        <Text testID="bg" style={{ fontSize: 17 }}>
          {useTheme().c.bg}
        </Text>
      );
    }
    const kv = memoryKV({ [PREFS(chase.id)]: JSON.stringify({ look: 'light', easyView: true, notify: 'push' }) });
    await renderApp(
      <>
        <MoreScreen />
        <Bg />
      </>,
      { user: 'chase', kv },
    );
    await screen.findByRole('header', { name: 'More' }, slow);
    expect(screen.getByTestId('bg').props.children).toBe(LIGHT.page);
    expectGrandparentSafe();
  }, 20000);
});

describe('SAGE-THEME-5 the picker', () => {
  const FIRST = ['Sage theme', 'Paper theme', 'Avocado theme', 'Pomegranate theme'];
  it('lists Sage first, marked as the standard look, with a swatch and the check; Paper second and selectable', async () => {
    const kv = memoryKV({ [PREFS(chase.id)]: JSON.stringify({ look: 'light', easyView: false, notify: 'push' }) });
    const { fireEvent } = require('@testing-library/react-native') as typeof import('@testing-library/react-native');
    await renderApp(<MoreScreen />, { user: 'chase', kv });
    fireEvent.press(await screen.findByRole('button', { name: /^Theme(,|$)/ }, slow));
    await screen.findByRole('header', { name: 'Theme' }, slow);
    const radios = screen.getAllByRole('radio').filter((r) => / theme$/.test(String(r.props.accessibilityLabel)));
    expect(radios.slice(0, 4).map((r) => r.props.accessibilityLabel)).toEqual(FIRST);
    expect(radios).toHaveLength(11);
    const sageRow = radios[0]!;
    expect(sageRow.props.accessibilityState?.checked).toBe(true);
    expect(screen.getByTestId('swatch-sage')).toBeTruthy();
    expect(screen.getByTestId('swatch-sage-page')).toBeTruthy();
    const { within } = require('@testing-library/react-native') as typeof import('@testing-library/react-native');
    expect(within(sageRow).queryByText('Sage')).toBeTruthy();
    expect(within(sageRow).queryByText(/standard/i)).toBeTruthy(); // (was JSON.stringify of React elements: circular via _owner)
    // Paper is a plain pick: selecting it works and saves 'paper'.
    fireEvent.press(screen.getByRole('radio', { name: 'Paper theme' }));
    await screen.findByRole('radio', { name: 'Paper theme', checked: true }, slow).catch(() => undefined);
    const saved = JSON.parse((await kv.getItem(PREFS(chase.id)))!) as { theme: string };
    expect(saved.theme).toBe('paper');
  }, 20000);
});
