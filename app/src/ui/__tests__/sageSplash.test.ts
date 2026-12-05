// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SAGE-THEME-9 (coordinator call, Dec 5): the splash and the Android icon background match the default theme's page.
import app from '../../../app.json';
import { SAGE_PALETTE } from '../sageTheme';

describe('SAGE-THEME-9 splash and icon match Sage', () => {
  it('uses the Sage page colour for the splash (light and dark) and the adaptive icon', () => {
    const splash = (app.expo.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [
      string,
      { backgroundColor: string; dark: { backgroundColor: string } },
    ];
    expect(splash[1].backgroundColor).toBe(SAGE_PALETTE.light.bg);
    expect(splash[1].dark.backgroundColor).toBe(SAGE_PALETTE.dark.bg);
    expect(app.expo.android.adaptiveIcon.backgroundColor).toBe(SAGE_PALETTE.light.bg);
  });
});
