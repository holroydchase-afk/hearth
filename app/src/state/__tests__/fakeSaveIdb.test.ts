// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-STATE (fakeSave.ts): the demo's IndexedDB photo store (DEMO-SAFARI-1..4) and the split saver's edge cases.
// Jest has no IndexedDB, so a small in-memory IDBFactory stands in; like a browser, request results are set before the
// transaction completes, and open/complete events fire on a later tick.
import { FakeBackend, type FakeState } from '../../api/fake/FakeBackend';
import { idbObjects, objectsComplete, splitSaver, type ObjectStore } from '../fakeSave';

type Req = {
  result?: unknown;
  error?: unknown;
  onsuccess?: () => void;
  onerror?: () => void;
  onupgradeneeded?: () => void;
  onblocked?: () => void;
};
type Tx = {
  oncomplete?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  error?: unknown;
  objectStore: (n: string) => unknown;
};

const later = (f: () => void) => setTimeout(f, 0);

/** An in-memory IDBFactory with one database and one object store. `fail` picks how a step goes wrong. */
function fakeIdb(fail?: 'open' | 'blocked' | 'tx-error' | 'abort' | 'abort-no-error') {
  const rows = new Map<string, string>();
  const stores = new Set<string>();
  let upgraded = 0;
  let opens = 0;
  const db = {
    createObjectStore: (n: string) => {
      stores.add(n);
      upgraded += 1;
    },
    transaction: (name: string, mode: string) => {
      const t: Tx = {
        objectStore: (n: string) => {
          if (n !== name || !stores.has(n)) throw new Error('no store');
          return {
            getAllKeys: (): Req => ({ result: [...rows.keys()] }),
            getAll: (): Req => ({ result: [...rows.values()] }),
            put: (v: string, k: string) => {
              if (mode !== 'readwrite') throw new Error('readonly');
              rows.set(k, v);
            },
            clear: () => {
              rows.clear();
            },
          };
        },
      };
      setTimeout(() => {
        if (fail === 'tx-error') {
          t.error = new Error('tx failed');
          t.onerror?.();
          return;
        }
        if (fail === 'abort') {
          t.error = new Error('quota');
          t.onabort?.();
          return;
        }
        if (fail === 'abort-no-error') {
          t.error = null;
          t.onabort?.();
          return;
        }
        t.oncomplete?.();
      }, 1);
      return t;
    },
  };
  const factory = {
    open: (name: string, version: number) => {
      opens += 1;
      expect([name, version]).toEqual(['hearth.demoObjects', 1]);
      const r: Req = {};
      later(() => {
        if (fail === 'open') {
          r.error = new Error('open failed');
          r.onerror?.();
          return;
        }
        if (fail === 'blocked') {
          r.onblocked?.();
          return;
        }
        r.result = db;
        if (!stores.size) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
  return { idb: factory as unknown as IDBFactory, rows, stats: () => ({ upgraded, opens }) };
}

const memLS = () => {
  const m = new Map<string, string>();
  return {
    m,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
  };
};
const stateWith = (objects: Record<string, string>): FakeState => ({ ...FakeBackend.empty(), objects });

describe('COV-STATE fakeSave: the IndexedDB photo store', () => {
  it('COV-STATE-1 no IndexedDB in this browser (or jest) means no store, so the family is saved inline', () => {
    expect(idbObjects(undefined)).toBeUndefined();
    expect(idbObjects()).toBeUndefined();
  });

  it('COV-STATE-2 photo bytes put in the store come back from getAll, keyed by name', async () => {
    const { idb, rows } = fakeIdb();
    const s = idbObjects(idb)!;
    await s.put([
      ['a', 'AAAA'],
      ['b', 'BBBB'],
    ]);
    expect(Object.fromEntries(rows)).toEqual({ a: 'AAAA', b: 'BBBB' });
    await expect(s.getAll()).resolves.toEqual({ a: 'AAAA', b: 'BBBB' });
  });

  it('COV-STATE-3 the database is opened once and its store made once, however many calls follow', async () => {
    const { idb, stats } = fakeIdb();
    const s = idbObjects(idb)!;
    await s.put([['a', 'A']]);
    await s.getAll();
    await s.clear();
    expect(stats()).toEqual({ upgraded: 1, opens: 1 });
  });

  it('COV-STATE-4 clear empties the store (a fresh family drops the old photo bytes)', async () => {
    const { idb } = fakeIdb();
    const s = idbObjects(idb)!;
    await s.put([['a', 'A']]);
    await s.clear();
    await expect(s.getAll()).resolves.toEqual({});
  });

  it('COV-STATE-5 a database that will not open rejects, so the saver can fall back to inline', async () => {
    await expect(idbObjects(fakeIdb('open').idb)!.getAll()).rejects.toThrow('open failed');
  });

  it('COV-STATE-6 a database blocked by another tab rejects instead of hanging', async () => {
    await expect(idbObjects(fakeIdb('blocked').idb)!.put([['a', 'A']])).rejects.toThrow('blocked');
  });

  it('COV-STATE-7 a failed or aborted write rejects with its reason (full disk, quota)', async () => {
    await expect(idbObjects(fakeIdb('tx-error').idb)!.put([['a', 'A']])).rejects.toThrow('tx failed');
    await expect(idbObjects(fakeIdb('abort').idb)!.put([['a', 'A']])).rejects.toThrow('quota');
    await expect(idbObjects(fakeIdb('abort-no-error').idb)!.clear()).rejects.toThrow('aborted');
  });

  it('COV-STATE-8 the split saver over the real store keeps the family in localStorage and the bytes in IndexedDB', async () => {
    const { idb, rows } = fakeIdb();
    const ls = memLS();
    const s = splitSaver(ls, 'k', idbObjects(idb));
    s.save(stateWith({ a: 'AAAA' }));
    await s.flush();
    expect(JSON.parse(ls.m.get('k')!).objects).toEqual({});
    expect(rows.get('a')).toBe('AAAA');
  });
});

describe('COV-STATE fakeSave: split saver edges', () => {
  function slowStore() {
    const data: Record<string, string> = {};
    const puts: string[][] = [];
    const waiting: (() => void)[] = [];
    const store: ObjectStore = {
      getAll: async () => ({ ...data }),
      put: (e) =>
        new Promise<void>((res) => {
          waiting.push(() => {
            puts.push(e.map(([k]) => k));
            e.forEach(([k, v]) => {
              data[k] = v;
            });
            res();
          });
        }),
      clear: async () => {
        for (const k of Object.keys(data)) delete data[k];
      },
    };
    const release = async (n = Infinity) => {
      for (let i = 0; i < n; i++) {
        for (let w = 0; !waiting.length && w < 5; w++) await new Promise((r) => setTimeout(r, 0));
        if (!waiting.length) return;
        waiting.shift()!();
        await new Promise((r) => setTimeout(r, 0));
      }
    };
    return { store, data, puts, release };
  }

  it("COV-STATE-9 a reset while photos are still being stored: the old put landing must not drop the new family's inline bytes", async () => {
    const { store, puts, data, release } = slowStore();
    const ls = memLS();
    const s = splitSaver(ls, 'k', store);
    s.save(stateWith({ a: 'OLD' }));
    s.reset();
    s.save(stateWith({ a: 'NEW' }));
    expect(JSON.parse(ls.m.get('k')!).objects).toEqual({ a: 'NEW' });
    await new Promise((r) => setTimeout(r, 0));
    await release(1);
    // the old family's put has landed, the new one's has not: a reload now must still find NEW inline
    expect(puts).toEqual([['a']]);
    expect(JSON.parse(ls.m.get('k')!).objects).toEqual({ a: 'NEW' });
    await release();
    await s.flush();
    expect(puts).toEqual([['a'], ['a']]);
    expect(data).toEqual({ a: 'NEW' });
    expect(JSON.parse(ls.m.get('k')!).objects).toEqual({});
  });

  it('COV-STATE-10 a localStorage that is full or blocked never breaks a save', async () => {
    const ls = {
      setItem: jest.fn(() => {
        throw new Error('QuotaExceededError');
      }),
    };
    const s = splitSaver(ls, 'k', undefined);
    expect(() => s.save(stateWith({ a: 'A' }))).not.toThrow();
    expect(ls.setItem).toHaveBeenCalledTimes(1);
    await expect(s.flush()).resolves.toBeUndefined();
  });

  it('COV-STATE-11 reset without a store (the inline saver) still resolves flush', async () => {
    const s = splitSaver(memLS(), 'k');
    s.reset();
    await expect(s.flush()).resolves.toBeUndefined();
  });

  it('COV-STATE-12 a store that fails to clear on reset does not stop later saves', async () => {
    const data: Record<string, string> = {};
    const store: ObjectStore = {
      getAll: async () => ({ ...data }),
      put: async (e) => {
        e.forEach(([k, v]) => {
          data[k] = v;
        });
      },
      clear: async () => {
        throw new Error('blocked');
      },
    };
    const ls = memLS();
    const s = splitSaver(ls, 'k', store);
    s.reset();
    s.save(stateWith({ a: 'A' }));
    await s.flush();
    expect(data).toEqual({ a: 'A' });
    expect(JSON.parse(ls.m.get('k')!).objects).toEqual({});
  });

  it('COV-STATE-13 photos still uploading or failed do not need bytes; only ready ones do', () => {
    const st = stateWith({});
    st.media.p = { status: 'pending', display_key: 'd', thumb_key: 't' } as FakeState['media'][string];
    expect(objectsComplete(st)).toBe(true);
    st.media.r = { status: 'ready', display_key: 'd', thumb_key: 't' } as FakeState['media'][string];
    st.objects.t = 'T';
    expect(objectsComplete(st)).toBe(false);
    expect(objectsComplete(stateWith({}))).toBe(true);
  });
});
