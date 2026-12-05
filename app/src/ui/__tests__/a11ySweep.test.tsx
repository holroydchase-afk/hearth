// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// A11Y sweep (Nov 1, 2026): docs/design/a11y-sweep-2026-11-01.md. Each test names the finding it closes.
import { sagePal } from '../../test/sagePal';
import { screen } from '@testing-library/react-native';
import { renderWithTheme } from '../../test/renderWithTheme';
import React from 'react';
import { Switch } from 'react-native';
import { Choice, contrast, dialogRadius, paletteFor, RADIUS, SPACE, Txt } from '@holroyd/building-blocks/native';

describe('A11Y sweep', () => {
  it('A11Y-1: the screen title is the only level-1 heading; card and section titles are level 2', () => {
    renderWithTheme(
      <>
        <Txt variant="largeTitle" role="header">
          Photos of Mia and Leo
        </Txt>
        <Txt variant="title2" role="header">
          Mia's 5th birthday
        </Txt>
        <Txt>Pumpkin patch day</Txt>
      </>,
    );
    expect(screen.getByText('Photos of Mia and Leo').props['aria-level']).toBe(1);
    expect(screen.getByText("Mia's 5th birthday").props['aria-level']).toBe(2);
    expect(screen.getByText('Pumpkin patch day').props['aria-level']).toBeUndefined();
  });

  it('A11Y-2: a switch that is On has a thumb in Hearth colors, not the web default teal', () => {
    const c = sagePal(false);
    renderWithTheme(<Choice kind="switch" label="Bigger text" title="Bigger text" checked onPress={() => {}} />);
    const sw = screen.UNSAFE_getByType(Switch);
    expect(sw.props.activeThumbColor).toBe(c.surface);
  });

  it('A11Y-3: a switch that is Off still shows its track at 3:1 or better (WCAG 1.4.11), in light and dark', () => {
    // BB bump (85e42c9): the track is no longer pinned to c.muted; BB lifts it until it reaches 3:1 against the page and
    // the thumb (WCAG 1.4.11). Same rule, asserted on what is rendered, in light and dark.
    for (const dark of [false, true]) {
      const c = sagePal(dark);
      const { unmount } = renderWithTheme(
        <Choice kind="switch" label="Bigger text" title="Bigger text" checked={false} onPress={() => {}} />,
        { os: 'web', dark },
      );
      const sw = screen.UNSAFE_getByType(Switch).props as {
        trackColor: { true: string; false: string };
        thumbColor: string;
      };
      expect(contrast(sw.trackColor.false, c.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(sw.trackColor.false, sw.thumbColor)).toBeGreaterThanOrEqual(3);
      expect(contrast(sw.trackColor.true, c.bg)).toBeGreaterThanOrEqual(3);
      unmount();
    }
  });
});

describe('DS-13 tokens', () => {
  it("DS-13: one spacing scale on a 4 pt grid and three corner sizes since RD-8 (plus each phone's own dialog corner)", () => {
    expect(Object.values(SPACE)).toEqual([4, 8, 12, 16, 24, 32]);
    // RD-8 (DEC-59): the 20 pt large corner is gone. RD-44/RD-54 (Nov 17): 16 for photo tiles, like Apple Photos.
    expect([...(Object.values(RADIUS) as number[])].sort((a, b) => a - b)).toEqual([4, 12, 16, 999]);
    expect(dialogRadius('ios')).toBe(14);
    expect(dialogRadius('android')).toBe(28);
  });

  it("DS-13: Hearth's own parts in ui/ use only the corner tokens (the kit is Building Blocks', which tests its own)", () => {
    const fs = require('fs') as typeof import('fs');
    const dir = require('path').join(__dirname, '..');
    const hits = (fs.readdirSync(dir) as string[])
      .filter((f) => /\.tsx?$/.test(f))
      .flatMap((f) => fs.readFileSync(require('path').join(dir, f), 'utf8').match(/borderRadius: ?\d+/g) ?? []);
    expect(hits).toEqual([]);
  });
});
