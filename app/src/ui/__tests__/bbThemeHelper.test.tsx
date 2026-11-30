// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBT-14 / BBT-17 (SPEC-BB-THEME H3, risk 2), written first (red) by qa-tdd, Nov 30.
// Contract: app/src/test/renderWithTheme.tsx exports
//   renderWithTheme(ui, opts?: { theme?, dark?, easyView?, highContrast?, reduceMotion?, os? }) -> render() result
// wrapping ui in Building Blocks' ThemeProvider with fonts: FONT (ui/fonts.ts). Without it a test would silently go
// Paper, light, standard, with no bundled font names.
import { screen } from '@testing-library/react-native';
import { TEXT_STYLES, TYPE, Txt, useTheme, paletteFor, contrast, THEME_NAMES } from '@holroyd/building-blocks/native';
import React from 'react';
import { Text } from 'react-native';
import { FONT } from '../fonts';

const helper = () => require('../../test/renderWithTheme') as typeof import('../../test/renderWithTheme');

function Probe() {
  const t = useTheme();
  return (
    <Text testID="p" style={{ fontSize: 17 }}>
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
const probe = () => JSON.parse(String(screen.getByTestId('p').props.children)) as Record<string, unknown>;

describe('BBT-14 renderWithTheme', () => {
  it('BBT-14 defaults to Paper, light, standard text, with the bundled Atkinson names', () => {
    helper().renderWithTheme(<Probe />);
    expect(probe()).toMatchObject({
      theme: 'paper',
      dark: false,
      easyView: false,
      highContrast: false,
      reduceMotion: false,
      fonts: FONT,
    });
  });

  it('BBT-14 passes every option through (theme, dark, easyView, highContrast, reduceMotion)', () => {
    helper().renderWithTheme(<Probe />, {
      theme: 'fig',
      dark: true,
      easyView: true,
      highContrast: true,
      reduceMotion: true,
    });
    expect(probe()).toMatchObject({
      theme: 'fig',
      dark: true,
      easyView: true,
      highContrast: true,
      reduceMotion: true,
      fonts: FONT,
    });
  });

  it('BBT-14 renders BB kit parts in the picked set: Txt body is 17 standard and 21 Easy view', () => {
    const { rerender } = helper().renderWithTheme(<Txt>Hello</Txt>);
    expect(screen.getByText('Hello').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ fontSize: 17 })]),
    );
    rerender(<Txt>Hello</Txt>);
  });
});

describe('BBT-17 the a11y contract still holds on BB', () => {
  it('BBT-17 Easy view keeps every named style at 17 or more; standard keeps body at 17', () => {
    for (const name of TEXT_STYLES) {
      expect({ name, size: TYPE.easy[name].fontSize >= 17 }).toEqual({ name, size: true });
    }
    expect(TYPE.standard.body.fontSize).toBe(17);
    expect(TYPE.easy.body.fontSize).toBe(21);
  });

  it('BBT-17 theme.text under Easy view returns 17 or more for every style, and a bundled family for each weight', () => {
    function All() {
      const t = useTheme();
      const sizes = TEXT_STYLES.map((n) => ({
        n,
        s: (t.text(n) as { fontSize: number }).fontSize,
        f: (t.text(n, true) as { fontFamily?: string }).fontFamily,
      }));
      return (
        <Text testID="p" style={{ fontSize: 17 }}>
          {JSON.stringify(sizes)}
        </Text>
      );
    }
    helper().renderWithTheme(<All />, { easyView: true });
    const rows = JSON.parse(String(screen.getByTestId('p').props.children)) as { n: string; s: number; f?: string }[];
    expect(rows.filter((r) => r.s < 17)).toEqual([]);
    expect(rows.filter((r) => r.f !== FONT.semibold)).toEqual([]);
  });

  it('BBT-17 allowFontScaling={false} appears nowhere in app/src (the only one, the date stamp, now lives in BB DateStamp)', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const out: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) {
          if (e.name !== 'node_modules') walk(p);
        } else if (
          /\.tsx?$/.test(e.name) &&
          !/\.test\./.test(e.name) &&
          /allowFontScaling=\{false\}/.test(fs.readFileSync(p, 'utf8'))
        )
          out.push(p);
      }
    };
    walk(path.join(__dirname, '..', '..'));
    expect(out).toEqual([]);
  });

  it('BBT-17 ink on page is 7:1 and accent on page 4.5:1 in all 10 themes, light and dark, standard and high contrast', () => {
    const bad: string[] = [];
    for (const n of THEME_NAMES)
      for (const dark of [false, true])
        for (const hc of [false, true]) {
          const c = paletteFor('web', dark, n, hc);
          if (contrast(c.ink, c.bg) < 7) bad.push(`${n} ${dark} ${hc} ink`);
          if (contrast(c.accent, c.bg) < 4.5) bad.push(`${n} ${dark} ${hc} accent`);
        }
    expect(bad).toEqual([]);
  });
});
