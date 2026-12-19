// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-STATE (fakeRuntime.ts): how the web smoke test and the public demo start their in-memory family: a fresh one
// (DEMO-1/2), a saved one with its photo bytes from IndexedDB (DEMO-SAFARI), an old demo's dropped (DEMO-FRESH-1),
// the demo's dates and New for you put back on a return visit (CAL-19, DEMO-NEW-5), and every storage failure.
// The demo seed and the browser storage are stand-ins; the FakeBackend and the split saver are real.
import type { FakeBackend, FakeState } from '../../api/fake/FakeBackend';
import type { ObjectStore } from '../fakeSave';

const KEY = 'hearth.fakeBackend.v1';

type LS = Storage & { m: Map<string, string> };
function memLS(throwOnGet = false): LS {
  const m = new Map<string, string>();
  return {
    m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => {
      if (throwOnGet) throw new Error('SecurityError');
      return m.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    clear: () => m.clear(),
  } as LS;
}

function memStore(o: { failGet?: boolean; data?: Record<string, string> } = {}) {
  const data: Record<string, string> = { ...(o.data ?? {}) };
  const puts: string[][] = [];
  let clears = 0;
  const store: ObjectStore = {
    getAll: async () => {
      if (o.failGet) throw new Error('gone');
      return { ...data };
    },
    put: async (e) => {
      puts.push(e.map(([k]) => k));
      e.forEach(([k, v]) => {
        data[k] = v;
      });
    },
    clear: async () => {
      clears += 1;
      for (const k of Object.keys(data)) delete data[k];
    },
  };
  return { store, data, puts, clears: () => clears };
}

type Opts = {
  os?: 'web' | 'ios';
  demo?: boolean;
  ls?: LS | undefined;
  store?: ObjectStore | undefined;
  seed?: (be: FakeBackend) => Promise<void>;
  freshenThrows?: boolean;
  datesThrow?: boolean;
  lastVisitThrows?: boolean;
};

function load(o: Opts = {}) {
  const seedDemo = jest.fn(async (be: FakeBackend) => o.seed?.(be));
  const freshenDemoStorage = jest.fn(() => {
    if (o.freshenThrows) throw new Error('blocked');
    return false;
  });
  const seedDemoDates = jest.fn(() => {
    if (o.datesThrow) throw new Error('bad date');
  });
  const resetDemoLastVisit = jest.fn(() => {
    if (o.lastVisitThrows) throw new Error('sync');
    return Promise.resolve();
  });
  let api: unknown;
  let Backend: typeof FakeBackend | undefined;
  jest.isolateModules(() => {
    const RN = require('react-native') as { Platform: { OS: string } };
    RN.Platform.OS = o.os ?? 'web';
    jest.doMock('../../demo/flags', () => ({ DEMO_MODE: !!o.demo, DEMO_BAR: true }));
    jest.doMock('../../demo/pictures', () => ({ loadDemoPicture: jest.fn() }));
    jest.doMock('../../demo/seed', () => ({ seedDemo, freshenDemoStorage, seedDemoDates, resetDemoLastVisit }));
    jest.doMock('../../platform/webStorage', () => ({ webStorage: () => o.ls, webKV: jest.fn() }));
    jest.doMock('../fakeSave', () => ({ ...jest.requireActual('../fakeSave'), idbObjects: () => o.store }));
    Backend = (require('../../api/fake/FakeBackend') as { FakeBackend: typeof FakeBackend }).FakeBackend;
    api = (require('../fakeRuntime') as { createFakeApi: () => unknown }).createFakeApi();
  });
  const be = (globalThis as { __hearthFake?: FakeBackend }).__hearthFake;
  return { api, be, Backend: Backend!, seedDemo, freshenDemoStorage, seedDemoDates, resetDemoLastVisit };
}

const saved = (ls: LS) => JSON.parse(ls.m.get(KEY)!) as FakeState;
/** Grandma Jo (the fixture's jo@example.com) is a member of the family. */
const joIsMember = (s: FakeState) => s.members.some((m) => s.users[m.user]?.email === 'jo@example.com');

describe('COV-STATE fakeRuntime: starting the in-memory family', () => {
  const realOS = jest.requireActual<{ Platform: { OS: string } }>('react-native').Platform.OS;
  beforeEach(() => {
    delete (globalThis as { __hearthFake?: unknown }).__hearthFake;
  });
  afterEach(() => {
    jest.dontMock('../../demo/flags');
    jest.dontMock('../../demo/pictures');
    jest.dontMock('../../demo/seed');
    jest.dontMock('../../platform/webStorage');
    jest.dontMock('../fakeSave');
    (jest.requireActual('react-native') as { Platform: { OS: string } }).Platform.OS = realOS;
  });

  it('COV-STATE-20 on a phone the fake starts the fixture family, saves nothing and is not exposed on globalThis', async () => {
    const { api, be } = load({ os: 'ios' });
    expect(api).toBeTruthy();
    expect(be).toBeUndefined();
  });

  it('COV-STATE-21 web smoke test, first visit: the fixture family with Grandma Jo still invited, saved to localStorage', async () => {
    const ls = memLS();
    const { store, clears } = memStore();
    const { be, Backend, seedDemo, freshenDemoStorage } = load({ ls, store });
    expect(be).toBeInstanceOf(Backend);
    await be!.ready;
    await be!.flush!();
    expect(seedDemo).not.toHaveBeenCalled();
    expect(freshenDemoStorage).not.toHaveBeenCalled();
    expect(clears()).toBe(1); // DEMO-SAFARI: old photo bytes dropped before a fresh family
    const s = saved(ls);
    expect(Object.values(s.users).some((u) => u.email === 'jo@example.com')).toBe(true);
    expect(joIsMember(s)).toBe(false);
  });

  it('COV-STATE-22 web with storage blocked: the family lives in memory for the visit and nothing is written', async () => {
    const { be } = load({ ls: undefined, store: memStore().store });
    await be!.ready;
    expect(be!.flush).toBeNull();
    expect(Object.keys(be!.state.users).length).toBeGreaterThan(0);
  });

  it('COV-STATE-23 a localStorage that throws on read starts a fresh family instead of failing', async () => {
    const ls = memLS(true);
    const { be } = load({ ls, store: memStore().store });
    await be!.ready;
    await be!.flush!();
    expect(Object.keys(saved(ls).users).length).toBeGreaterThan(0);
  });

  it('COV-STATE-24 a damaged saved family (not JSON) is replaced by a fresh one', async () => {
    const ls = memLS();
    ls.m.set(KEY, '{not json');
    const { be } = load({ ls, store: memStore().store });
    await be!.ready;
    await be!.flush!();
    expect(Object.keys(saved(ls).users).length).toBeGreaterThan(0);
  });

  it('COV-STATE-25 DEMO-2 the demo saves nothing while it seeds, then saves the finished family with Jo as a member', async () => {
    const ls = memLS();
    const writesDuringSeed: number[] = [];
    const seed = async (be: FakeBackend) => {
      be.changed(); // a change mid-seed must not be saved: a reload then would keep half a family
      writesDuringSeed.push(ls.m.has(KEY) ? 1 : 0);
    };
    const { be, seedDemo, freshenDemoStorage } = load({ demo: true, ls, store: memStore().store, seed });
    await be!.ready;
    await be!.flush!();
    expect(freshenDemoStorage).toHaveBeenCalledWith(ls);
    expect(seedDemo).toHaveBeenCalledTimes(1);
    expect(writesDuringSeed).toEqual([0]);
    expect(joIsMember(saved(ls))).toBe(true);
  });

  it('COV-STATE-26 DEMO-1 a demo seed that fails still opens (on the fixture family) and saves it', async () => {
    const ls = memLS();
    const { be } = load({
      demo: true,
      ls,
      store: memStore().store,
      seed: async () => {
        throw new Error('pictures offline');
      },
    });
    await expect(be!.ready).resolves.toBeUndefined();
    await be!.flush!();
    expect(ls.m.has(KEY)).toBe(true);
  });

  it('COV-STATE-27 DEMO-FRESH-1 a browser that blocks the freshen step still gets a demo family', async () => {
    const ls = memLS();
    const { be, seedDemo } = load({ demo: true, ls, store: memStore().store, freshenThrows: true });
    await be!.ready;
    expect(seedDemo).toHaveBeenCalledTimes(1);
  });

  function savedFamily(Backend: typeof FakeBackend, o: { media?: boolean } = {}): FakeState {
    const s = Backend.withFixture({ joIsMember: false }).state;
    s.appSession = 'saved-session';
    if (o.media) {
      s.media.m1 = { status: 'ready', display_key: 'd1', thumb_key: 't1' } as FakeState['media'][string];
    }
    return s;
  }

  function withSaved(o: { media?: boolean; inline?: Record<string, string> } = {}) {
    // A first load only to get the FakeBackend class for building a saved family.
    const { Backend } = load({ os: 'ios' });
    const ls = memLS();
    const s = savedFamily(Backend, o);
    s.objects = o.inline ?? {};
    ls.m.set(KEY, JSON.stringify(s));
    return ls;
  }

  it('COV-STATE-28 DEMO-SAFARI a returning visitor gets the saved family, with photo bytes from IndexedDB', async () => {
    const ls = withSaved({ media: true });
    const { store } = memStore({ data: { d1: 'D', t1: 'T' } });
    const { be, seedDemo } = load({ ls, store });
    await be!.ready;
    expect(seedDemo).not.toHaveBeenCalled();
    expect(be!.state.appSession).toBe('saved-session');
    expect(be!.state.objects).toEqual({ d1: 'D', t1: 'T' });
  });

  it('COV-STATE-29 DEMO-SAFARI bytes still inline from an older save are kept and moved to IndexedDB (known ones are not rewritten)', async () => {
    const ls = withSaved({ media: true, inline: { t1: 'T' } });
    const mem = memStore({ data: { d1: 'D' } });
    const { be } = load({ ls, store: mem.store });
    await be!.ready;
    await be!.flush!();
    expect(be!.state.objects).toEqual({ d1: 'D', t1: 'T' });
    expect(mem.puts).toEqual([['t1']]);
    expect(saved(ls).objects).toEqual({});
  });

  it('COV-STATE-30 DEMO-SAFARI a store the browser wiped (ready photo with no bytes) means a fresh family, not grey tiles', async () => {
    const ls = withSaved({ media: true });
    const { be } = load({ ls, store: memStore().store });
    await be!.ready;
    expect(be!.state.appSession).not.toBe('saved-session');
    expect(be!.state.media.m1).toBeUndefined();
  });

  it('COV-STATE-31 DEMO-SAFARI an IndexedDB that fails to read is treated as empty; inline bytes still carry the family', async () => {
    const ls = withSaved({ media: true, inline: { d1: 'D', t1: 'T' } });
    const { be } = load({ ls, store: memStore({ failGet: true }).store });
    await be!.ready;
    expect(be!.state.appSession).toBe('saved-session');
    expect(be!.state.objects).toEqual({ d1: 'D', t1: 'T' });
  });

  it('COV-STATE-32 without IndexedDB the saved family loads from its inline bytes', async () => {
    const ls = withSaved({ media: true, inline: { d1: 'D', t1: 'T' } });
    const { be } = load({ ls, store: undefined });
    await be!.ready;
    expect(be!.state.appSession).toBe('saved-session');
    expect(be!.state.objects).toEqual({ d1: 'D', t1: 'T' });
  });

  it('COV-STATE-33 CAL-19 DEMO-NEW-5 a returning demo visitor gets the dates moved and New for you put back', async () => {
    const ls = withSaved({ inline: { x: 'X' } });
    const mem = memStore();
    const { be, seedDemoDates, resetDemoLastVisit, seedDemo } = load({ demo: true, ls, store: mem.store });
    await be!.ready;
    await be!.flush!();
    expect(seedDemo).not.toHaveBeenCalled();
    expect(seedDemoDates).toHaveBeenCalledWith(be);
    expect(resetDemoLastVisit).toHaveBeenCalledWith(be, expect.anything());
    expect(mem.puts).toEqual([['x']]); // the inline byte moved to IndexedDB after the reset
  });

  it('COV-STATE-34 CAL-19 DEMO-NEW-5 failing date or last-visit steps never stop the saved demo family from showing', async () => {
    const ls = withSaved({ inline: { x: 'X' } });
    const mem = memStore();
    const { be } = load({ demo: true, ls, store: mem.store, datesThrow: true, lastVisitThrows: true });
    await expect(be!.ready).resolves.toBeUndefined();
    await be!.flush!();
    expect(be!.state.appSession).toBe('saved-session');
    expect(mem.puts).toEqual([['x']]);
  });

  it('COV-STATE-35 a saved family with nothing inline is not rewritten on load', async () => {
    const ls = withSaved();
    const before = ls.m.get(KEY);
    const mem = memStore();
    const { be } = load({ demo: true, ls, store: mem.store });
    await be!.ready;
    await be!.flush!();
    expect(mem.puts).toEqual([]);
    expect(ls.m.get(KEY)).toBe(before);
  });
});

describe('COV-STATE fakeRuntime.off: the real build carries no sample backend (ENG-R5)', () => {
  it('COV-STATE-36 asking a real build for the fake backend fails loudly instead of showing a made-up family', () => {
    const { createFakeApi } = jest.requireActual<{ createFakeApi: () => unknown }>('../fakeRuntime.off');
    expect(() => createFakeApi()).toThrow('This build has no sample backend.');
  });
});
