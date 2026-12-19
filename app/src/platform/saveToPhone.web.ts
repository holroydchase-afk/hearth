// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Web build is a test harness only (no web viewer in the beta): Building Blocks' web twin downloads the file (BBI-11, R129).
import { createSaveToPhone, type SaveResult } from '@holroyd/building-blocks/platform';

export type { SaveResult };

// The web twin ignores `library` (types follow the phone build), so a browser needs no media library.
const noLibrary = {
  requestPermissionsAsync: async () => ({ granted: true }),
  saveToLibraryAsync: async () => undefined,
};
export const saveToPhone = createSaveToPhone({ library: noLibrary, extension: 'jpg' });
