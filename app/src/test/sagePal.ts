// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// The colours the app draws by default (Sage, SAGE-THEME-1), in the shape tests use: `sagePal(dark, high?)`.
import { paletteFromCustom, type Colors } from '@holroyd/building-blocks/native';
import { SAGE_PALETTE } from '../ui/sageTheme';

export const sagePal = (dark: boolean, high = false): Colors => paletteFromCustom(SAGE_PALETTE, dark, high);
