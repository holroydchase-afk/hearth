// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// DEC-87 (SPEC-MEDIA 5): More → "Videos and data". Kept on this phone only (one key, no account id in it, never
// sent to the server). The logic lives in Building Blocks; this binds Hearth's key and the per-call kv.
import { autoplayOn, createDataPrefs, defaultDataPrefs, type DataPrefs } from '@holroyd/building-blocks/app-kit';
import type { KV } from '../platform/kv';

export { autoplayOn, defaultDataPrefs, type DataPrefs };

export const DATA_PREFS_KEY = 'hearth.dataPrefs.v1';

export const loadDataPrefs = (kv: KV): Promise<DataPrefs> => createDataPrefs({ kv, key: DATA_PREFS_KEY }).load();
export const saveDataPrefs = (kv: KV, p: DataPrefs): Promise<void> =>
  createDataPrefs({ kv, key: DATA_PREFS_KEY }).save(p);
