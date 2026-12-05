// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME H1 (BBT-10, BBT-13, BBT-18), written first (red) by qa-tdd.
// Contract for the engineer:
//   - BBT-13: app/src/ui/fonts.ts exports FONT and FONT_FILES; (H2: ui/theme.ts is deleted).
//   - BBT-10: Hearth's AppProvider also renders Building Blocks' ThemeProvider, so BB's useTheme() inside it returns
//     theme (owner's pick, else paper), dark (isDark(look, phone scheme)), easyView, highContrast, reduceMotion and
//     fonts === FONT ({regular, medium, semibold}). Each change flips the BB theme.
//   - BBT-18: no new dependency; the only package.json change is the Building Blocks pin.
import { act, screen, waitFor } from '@testing-library/react-native';
import { useTheme as useBBTheme } from '@holroyd/building-blocks/native';
import React from 'react';
import { AccessibilityInfo, Appearance, Text } from 'react-native';
import { FIXTURE } from '../../api/fake/FakeBackend';
import { memoryKV } from '../../platform/kv';
import { renderApp } from '../../test/renderApp';

// Loaded lazily so a missing ui/fonts.ts fails the BBT-13 tests, not the whole file.
const fontsMod = new Proxy({} as typeof import('../fonts'), {
  get: (_t, k) => (require('../fonts') as Record<string | symbol, unknown>)[k],
});
const pkg = require('../../../package.json') as {
  dependencies: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function BBProbe() {
  const t = useBBTheme();
  return (
    <Text testID="bb-probe" style={{ fontSize: 17 }}>
      {JSON.stringify({
        theme: t.theme,
        dark: t.dark,
        easyView: t.easyView,
        highContrast: t.highContrast,
        reduceMotion: t.reduceMotion,
        fonts: t.fonts,
      })}
    </Text>
  );
}
const bb = () =>
  JSON.parse(String(screen.getByTestId('bb-probe').props.children)) as {
    theme: string;
    dark: boolean;
    easyView: boolean;
    highContrast: boolean;
    reduceMotion: boolean;
    fonts: unknown;
  };
const PREFS = (id: string) => `hearth.prefs.v1.${id}`;
const kvFor = (id: string, saved: Record<string, unknown>) =>
  memoryKV({
    [PREFS(id)]: JSON.stringify({ look: 'light', easyView: false, notify: 'push', theme: 'paper', ...saved }),
  });
const { chase, jo } = FIXTURE.users;

function phone(o: { scheme?: 'light' | 'dark'; contrast?: boolean; motion?: boolean } = {}) {
  jest.spyOn(Appearance, 'getColorScheme').mockReturnValue(o.scheme ?? 'light');
  jest.spyOn(AccessibilityInfo, 'isDarkerSystemColorsEnabled').mockResolvedValue(!!o.contrast);
  jest.spyOn(AccessibilityInfo, 'isHighTextContrastEnabled').mockResolvedValue(!!o.contrast);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(!!o.motion);
}
afterEach(() => jest.restoreAllMocks());

describe('BBT-13 fonts live in ui/fonts.ts', () => {
  it('BBT-13 ui/fonts.ts exports FONT and FONT_FILES', () => {
    expect(fontsMod.FONT).toEqual({
      regular: 'AtkinsonHyperlegibleNext_400Regular',
      medium: 'AtkinsonHyperlegibleNext_500Medium',
      semibold: 'AtkinsonHyperlegibleNext_600SemiBold',
    });
    expect(Object.keys(fontsMod.FONT_FILES).sort()).toEqual(Object.values(fontsMod.FONT).sort());
  });
  it('BBT-13 (H2) ui/theme.ts is gone, so ui/fonts.ts holds the only FONT and FONT_FILES', () => {
    expect(require('fs').existsSync(require('path').join(__dirname, '..', 'theme.ts'))).toBe(false);
    expect(
      Object.keys(require('../fonts') as object)
        .filter((k) => /^FONT/.test(k))
        .sort(),
    ).toEqual(['FONT', 'FONT_FILES']);
  });
});

describe('BBT-10 AppProvider feeds Building Blocks useTheme', () => {
  it('BBT-10 defaults: paper, light, standard text, no contrast, no reduce motion, fonts equal FONT', async () => {
    phone();
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, { theme: undefined }) });
    await waitFor(() =>
      expect(bb()).toEqual({
        theme: 'paper', // SAGE-THEME: Sage reaches BB as a palette, so the theme name stays BB's default; sageTheme.test.ts checks the colors
        dark: false,
        easyView: false,
        highContrast: false,
        reduceMotion: false,
        fonts: { regular: fontsMod.FONT.regular, medium: fontsMod.FONT.medium, semibold: fontsMod.FONT.semibold },
      }),
    );
  });
  it('BBT-10 fonts are exactly {regular, medium, semibold} from FONT', async () => {
    phone();
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, {}) });
    await waitFor(() =>
      expect(bb().fonts).toEqual({
        regular: fontsMod.FONT.regular,
        medium: fontsMod.FONT.medium,
        semibold: fontsMod.FONT.semibold,
      }),
    );
  });
  it('BBT-10 dark follows the look setting and the phone scheme (isDark)', async () => {
    phone({ scheme: 'dark' });
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, { look: 'system' }) });
    await waitFor(() => expect(bb().dark).toBe(true));
  });
  it('BBT-10 look Light ignores a dark phone; look Dark ignores a light phone', async () => {
    phone({ scheme: 'dark' });
    const a = await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, { look: 'light' }) });
    await waitFor(() => expect(bb().dark).toBe(false));
    a.unmount();
    phone({ scheme: 'light' });
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, { look: 'dark' }) });
    await waitFor(() => expect(bb().dark).toBe(true));
  });
  it('BBT-10 Easy view comes from prefs.easyView', async () => {
    phone();
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, { easyView: true }) });
    await waitFor(() => expect(bb().easyView).toBe(true));
  });
  it("BBT-10 the phone's Increase Contrast reaches BB highContrast", async () => {
    phone({ contrast: true });
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, {}) });
    await waitFor(() => expect(bb().highContrast).toBe(true));
  });
  it("BBT-10 the phone's Reduce Motion reaches BB reduceMotion", async () => {
    phone({ motion: true });
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, {}) });
    await waitFor(() => expect(bb().reduceMotion).toBe(true));
  });
  it('BBT-10 a live change of Increase Contrast and Reduce Motion flips the BB theme', async () => {
    phone();
    const subs: Record<string, (on: boolean) => void> = {};
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((n: string, fn: (on: boolean) => void) => {
      subs[n] = fn;
      return { remove: jest.fn() };
    }) as never);
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, {}) });
    await waitFor(() => expect(bb().highContrast).toBe(false));
    await act(async () => {
      subs.darkerSystemColorsChanged?.(true);
      subs.reduceMotionChanged?.(true);
    });
    await waitFor(() => expect(bb()).toMatchObject({ highContrast: true, reduceMotion: true }));
  });
  it("BBT-10 the owner's picked theme applies", async () => {
    phone();
    await renderApp(<BBProbe />, { user: 'chase', kv: kvFor(chase.id, { theme: 'kiwi' }) });
    await waitFor(() => expect(bb().theme).toBe('kiwi'));
  });
  // SAGE-THEME-7: a non-owner gets the default (Sage, passed as the `palette`, so BB's theme name stays 'paper'), never the saved kiwi.
  it('BBT-10 a non-owner always gets the default look (Sage), whatever their phone saved', async () => {
    phone();
    function BgProbe() {
      return (
        <Text testID="bg-probe" style={{ fontSize: 17 }}>
          {useBBTheme().c.bg}
        </Text>
      );
    }
    await renderApp(<BgProbe />, { user: 'jo', kv: kvFor(jo.id, { theme: 'kiwi' }) });
    await waitFor(() => expect(screen.getByTestId('bg-probe')).toBeTruthy());
    expect(screen.getByTestId('bg-probe').props.children).toBe('#FBFCFA');
  });
});

describe('BBT-18 no new dependency', () => {
  it('BBT-18 package.json adds nothing but the Building Blocks pin', () => {
    const { execSync } = require('child_process') as typeof import('child_process');
    const old = JSON.parse(
      execSync('git show HEAD:app/package.json', { cwd: __dirname, encoding: 'utf8' }),
    ) as typeof pkg;
    const strip = (d: Record<string, string> = {}) => Object.keys(d).sort();
    expect(strip(pkg.dependencies)).toEqual(strip(old.dependencies));
    expect(strip(pkg.devDependencies)).toEqual(strip(old.devDependencies));
    const { ['@holroyd/building-blocks']: pin } = pkg.dependencies;
    expect(pin).toContain('#85e42c9');
    const others = (d: Record<string, string> = {}) =>
      Object.entries(d).filter(([k]) => k !== '@holroyd/building-blocks');
    expect(others(pkg.dependencies)).toEqual(others(old.dependencies));
  });
});
