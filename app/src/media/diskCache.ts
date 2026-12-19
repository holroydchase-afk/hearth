// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// A3 (DEC-29): encrypted photo files kept on the phone. The store contract and the in-memory test store
// are Building Blocks' /media-cache (SPEC-BB-MEDIA).
import { memoryKeptStore, type KeptStore } from '@holroyd/building-blocks/media-cache';

/** Where kept ciphertext files go. Names are `<media_id>.<thumb|display>`. */
export type MediaStore = KeptStore;
export const memoryMediaStore = memoryKeptStore;
