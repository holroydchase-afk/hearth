// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// The format helpers are Building Blocks' (BBI-10, R129). Hearth keeps its own words here.
import { count } from '@holroyd/building-blocks/app-kit';

export {
  andList,
  initialOf,
  longDay,
  LONG_MONTHS,
  relativeTime,
  shortDate,
  SHORT_MONTHS,
} from '@holroyd/building-blocks/app-kit';

/** UX-R37: a no-break space (U+00A0) so the number and its word never wrap apart. */
export const people = (n: number) => count(n, 'person', 'people');
/** Photos keep a plain space (no look change). */
export const photos = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;
