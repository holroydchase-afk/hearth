// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBI-13 (docs/product/SPEC-BB-SMALL.md, R129): the web upload store is Building Blocks' code, and photos queued by the
// build before the switch are still found. The old on-disk format is written out by hand here (independent of
// Building Blocks): record `{ v: 1, spec, display, thumb }` under `<stageId>/<index>`, each part sealed under the name
// `q.<stageId>/<index>/<part>`, the item's uri `hearth-q:<stageId>/<index>`, in IndexedDB database `hearth.uploads`.
import * as mod from '../uploadStore.web';

type Rec = { v: number; spec: Uint8Array; display: Uint8Array; thumb: Uint8Array };
const enc = new TextEncoder();

// The jpeg checker (media/pipeline verifyCleanBytes) needs a real JPEG; the store is given one that the pipeline would have cleaned.
jest.mock('../../media/pipeline', () => ({ verifyCleanBytes: jest.fn() }));

/** A sealer that XORs, binding the name, so a wrong name fails to open. Not crypto: only the names matter here. */
function nameSealer() {
  const seen: string[] = [];
  const tag = (n: string) => enc.encode(`<${n}>`);
  return {
    seen,
    sealBytes: async (n: string, b: Uint8Array) => {
      seen.push(n);
      return new Uint8Array([...tag(n), ...b]);
    },
    openBytes: async (n: string, s: Uint8Array) => {
      const t = tag(n);
      return t.every((x, i) => s[i] === x) ? s.subarray(t.length) : null;
    },
  };
}

describe('BBI-13 upload store keeps Hearth names', () => {
  it('BBI-13 a photo queued by the old build is found and opens (hearth-q: uri, q.<key>/<part> seal names)', async () => {
    const sealer = nameSealer();
    const m = new Map<string, Rec>();
    const key = 'old-stage/0';
    const spec = { w: 3, h: 2 };
    m.set(key, {
      v: 1,
      spec: await sealer.sealBytes(`q.${key}/spec`, enc.encode(JSON.stringify(spec))),
      display: await sealer.sealBytes(`q.${key}/display`, new Uint8Array([1, 2, 3])),
      thumb: await sealer.sealBytes(`q.${key}/thumb`, new Uint8Array([4])),
    });
    const db = {
      get: async (k: string) => m.get(k),
      put: async (k: string, r: Rec) => void m.set(k, r),
      delete: async (k: string) => void m.delete(k),
      keys: async () => [...m.keys()],
      wipe: async () => m.clear(),
    };
    const store = mod.createUploadStore({ db, sealer, report: () => undefined });
    expect(await store.has(`hearth-q:${key}`)).toBe(true);
    const p = await store.open(`hearth-q:${key}`);
    expect(p?.spec).toEqual(spec);
    expect([...p!.display]).toEqual([1, 2, 3]);
    expect([...p!.thumb]).toEqual([4]);
  });

  it('BBI-13 staging writes under the old names and gives hearth-q: uris; videos pass through untouched', async () => {
    const sealer = nameSealer();
    const m = new Map<string, Rec>();
    const db = {
      get: async (k: string) => m.get(k),
      put: async (k: string, r: Rec) => void m.set(k, r),
      delete: async (k: string) => void m.delete(k),
      keys: async () => [...m.keys()],
      wipe: async () => m.clear(),
    };
    const store = mod.createUploadStore({ db, sealer, report: () => undefined });
    const out = await store.stage(
      [
        { uri: 'blob:photo', kind: 'photo' },
        { uri: 'blob:video', kind: 'video' },
      ],
      async () => ({ spec: { w: 1, h: 1 } as never, display: new Uint8Array([9]), thumb: new Uint8Array([8]) }),
    );
    expect(out.items[0]!.uri).toMatch(/^hearth-q:[^/]+\/0$/);
    expect(out.items[1]!.uri).toBe('blob:video');
    expect(sealer.seen.every((n) => /^q\.[^/]+\/0\/(display|spec|thumb)$/.test(n))).toBe(true);
    expect(sealer.seen).toHaveLength(3);
  });

  it('BBI-13 the real database is still named hearth.uploads (object store items)', async () => {
    const opened: string[] = [];
    const stores: string[] = [];
    const idb = {
      open: (name: string) => {
        opened.push(name);
        const req: Record<string, unknown> = {};
        req.result = {
          createObjectStore: (s: string) => {
            stores.push(s);
          },
          transaction: () => {
            throw new Error('stop');
          },
        };
        setTimeout(() => {
          (req.onupgradeneeded as () => void)?.();
          (req.onsuccess as () => void)?.();
        }, 0);
        return req;
      },
    } as unknown as IDBFactory;
    await mod
      .indexedDbUploadDb(idb)
      .keys()
      .catch(() => undefined);
    expect(opened).toEqual(['hearth.uploads']);
    expect(stores).toEqual(['items']);
  });
});
