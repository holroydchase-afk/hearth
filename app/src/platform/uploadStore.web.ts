// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// HRT-WEB.3 (docs/product/SPEC-WEB-APP.md, architect call Nov 25): the web upload byte store is Building Blocks' (BBI-13,
// R129). A picked photo is prepared (resized, EXIF/GPS stripped) BEFORE its job is saved; the CLEANED display, thumb and
// spec are sealed with the HRT-WEB.1 key (secureSession.web.ts sealBytes: the store never reads or makes a key,
// ARCH-WEB-R1) and kept in IndexedDB database `hearth.uploads`, one record per photo under `<stageId>/<index>`. The queue
// item's uri becomes `hearth-q:<stageId>/<index>`. The original (with GPS) never touches disk. Hearth only supplies its
// names and rules: the database, the uri scheme, which items are kept (photos), and the clean check (`verifyClean`, fail
// closed). Deleted on publish or remove (release), at sign-out (wipe) and on the next open for records no saved job
// points at (sweep). 150 MB cap; over it, blocked, full, or no WebCrypto: that post stays in memory only.
import { uuid } from '../crypto/random';
import { verifyCleanBytes as verifyClean } from '../media/pipeline';
import type { Prepared, QueueItem } from '../upload/queue';
import { secureSessionStorage } from './secureSession.web';
import type { ByteSealer, UploadDb, UploadRecord, UploadStore, UploadStoreReport } from './uploadStoreTypes';
import {
  createUploadStore as createStore,
  indexedDbUploadDb as idbUploadDb,
} from '@holroyd/building-blocks/platform/upload-store.web';

export type { ByteSealer, UploadDb, UploadRecord, UploadStore, UploadStoreReport };

export function createUploadStore(o: {
  db: UploadDb;
  sealer: ByteSealer;
  report: (code: UploadStoreReport) => void;
  capBytes?: number;
}): UploadStore {
  return createStore<QueueItem, Prepared>({
    ...o,
    keeps: (item) => item.kind === 'photo',
    verify: verifyClean,
    scheme: 'hearth-q:',
    sealPrefix: 'q.',
    newId: uuid,
  });
}

/** The real database: raw IndexedDB `hearth.uploads`, where the earlier build kept the photos. */
export function indexedDbUploadDb(idb?: IDBFactory): UploadDb {
  return idbUploadDb('hearth.uploads', idb ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB);
}

/** The web build's store: real IndexedDB, sealed with the session store's key. */
export function createWebUploadStore(report: (code: UploadStoreReport) => void): UploadStore | null {
  return createUploadStore({ db: indexedDbUploadDb(), sealer: secureSessionStorage, report });
}
