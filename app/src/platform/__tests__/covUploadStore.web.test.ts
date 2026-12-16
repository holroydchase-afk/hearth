// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-PLAT (HRT-WEB.3): the web build's wiring of the upload store to real IndexedDB. Jest has no IndexedDB
// (ARCH-WEB-R3: no fake-indexeddb), so a tiny recording IDBFactory stands in; it only answers deleteDatabase, which is
// what sign-out (wipe) does. The store's own behaviour is covered in uploadStore.web.test.ts and by
// e2e-web/web-photo-share.spec.js on a real browser.
import { createWebUploadStore, indexedDbUploadDb } from '../uploadStore.web';

/** Records every database name it is asked to open or delete; delete always succeeds. */
function recordingIdb() {
  const deleted: string[] = [];
  const opened: string[] = [];
  const idb = {
    deleted,
    opened,
    open(name: string) {
      opened.push(name);
      const r: { onerror?: () => void; error: Error } = { error: new Error('not in this fake') };
      Promise.resolve().then(() => r.onerror?.());
      return r;
    },
    deleteDatabase(name: string) {
      deleted.push(name);
      const r: { onsuccess?: () => void } = {};
      Promise.resolve().then(() => r.onsuccess?.());
      return r;
    },
  };
  return idb as typeof idb & IDBFactory;
}

const g = globalThis as { indexedDB?: IDBFactory };
const had = Object.prototype.hasOwnProperty.call(g, 'indexedDB');
const before = g.indexedDB;
afterEach(() => {
  if (had) g.indexedDB = before;
  else delete g.indexedDB;
});

describe('COV-PLAT uploadStore.web: the hearth.uploads database', () => {
  it('COV-PLAT-20 sign-out deletes the database named hearth.uploads on the IndexedDB it is given', async () => {
    const idb = recordingIdb();
    await indexedDbUploadDb(idb).wipe();
    expect(idb.deleted).toEqual(['hearth.uploads']);
  });

  it("COV-PLAT-21 with no IndexedDB passed in, it uses the browser's own (globalThis.indexedDB)", async () => {
    const idb = recordingIdb();
    g.indexedDB = idb;
    const db = indexedDbUploadDb();
    await expect(db.get('s/0')).rejects.toThrow();
    await db.wipe();
    expect(idb.opened).toEqual(['hearth.uploads']);
    expect(idb.deleted).toEqual(['hearth.uploads']);
  });

  it('COV-PLAT-22 a browser with no IndexedDB at all reads nothing and wipes without throwing', async () => {
    delete g.indexedDB;
    const db = indexedDbUploadDb();
    await expect(db.get('s/0')).rejects.toThrow('no IndexedDB');
    await expect(db.keys()).rejects.toThrow('no IndexedDB');
    await expect(db.wipe()).resolves.toBeUndefined();
  });

  it("COV-PLAT-23 the web build's store wipes hearth.uploads at sign-out and reports nothing", async () => {
    const idb = recordingIdb();
    g.indexedDB = idb;
    const report = jest.fn();
    const store = createWebUploadStore(report);
    expect(store).not.toBeNull();
    await store!.wipe();
    expect(idb.deleted).toEqual(['hearth.uploads']);
    expect(report).not.toHaveBeenCalled();
  });
});
