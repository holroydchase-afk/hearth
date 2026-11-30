// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// HRT-WEB.3: the shape of the web upload byte store (platform/uploadStore.web.ts), shared with the phone no-op. The
// generic shapes are Building Blocks' (BBI-13, R129); Hearth fills in its own queue item and prepared photo.
import type {
  ByteSealer,
  UploadDb,
  UploadRecord,
  UploadStore as BBUploadStore,
  UploadStoreReport,
} from '@holroyd/building-blocks/platform';
import type { Prepared, QueueItem } from '../upload/queue';

export type { ByteSealer, UploadDb, UploadRecord, UploadStoreReport };
export type UploadStore = BBUploadStore<QueueItem, Prepared>;
