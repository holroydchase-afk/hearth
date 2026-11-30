// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// "Save to my phone" (BETA-SEE-5): Building Blocks writes the decrypted 2048 px JPEG (already stripped of location data
// before upload) to a temp file, hands it to the photo library, deletes the temp (BBI-11, R129).
import { createSaveToPhone, type SaveResult } from '@holroyd/building-blocks/platform';
// SDK 57 moved these functions to /legacy; the root import now throws on them at runtime.
import * as MediaLibrary from 'expo-media-library/legacy';

export type { SaveResult };

export const saveToPhone = createSaveToPhone({ library: MediaLibrary, extension: 'jpg' });
