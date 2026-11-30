// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBMED-11: near-duplicate pixel maths now lives in Building Blocks (/media); this path keeps its importers.
export {
  NEAR_DUPLICATE_BITS,
  dHash64,
  grayFromJpeg,
  hamming,
  isDark,
  meanLuma,
  nearDuplicateGroups,
  sharpness,
  type Gray,
} from '@holroyd/building-blocks/media';
