// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-14 (docs/product/SPEC-CATCHUP.md, DEC-95): where "New for you" lives. One line to undo: 'gallery-row'
// brings back the row on Gallery (DEC-58). A later "top of Feed" section would be a third value.
export type NewForYouPlacement = 'catch-up-sheet' | 'gallery-row';
export const NEW_FOR_YOU_PLACEMENT: NewForYouPlacement = 'catch-up-sheet';
