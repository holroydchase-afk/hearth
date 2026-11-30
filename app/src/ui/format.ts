// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// The format helpers are Building Blocks' (BBI-10, R129). Hearth keeps its own words here.
import { count } from '@holroyd/building-blocks/app-kit';

export { andList, longDay, LONG_MONTHS, relativeTime, shortDate, SHORT_MONTHS } from '@holroyd/building-blocks/app-kit';

/** The letters in a person's round face on a post: the first letters of the first two words, after skipping a leading
 *  "The" ("The Smiths" is S, "Grandma Jo" is GJ); "?" when there is no name (UI-27, FIRSTMIN-1). The tiles on Share draw
 *  their own letter (Building Blocks' AvatarTile). */
export function faceLetters(name: string): string {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const words = all.length > 1 && all[0]?.toLowerCase() === 'the' ? all.slice(1) : all;
  return (
    words
      .slice(0, 2)
      .map((w) => w.slice(0, 1).toUpperCase())
      .join('') || '?'
  );
}

/** UX-R37: a no-break space (U+00A0) so the number and its word never wrap apart. */
export const people = (n: number) => count(n, 'person', 'people');
/** Photos keep a plain space (no look change). */
export const photos = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;
