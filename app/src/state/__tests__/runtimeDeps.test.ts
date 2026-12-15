// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-STATE (runtime.ts): what createRuntime() hands the app in each build: an unset server is a plain error, the
// Fake/demo build gets a made-up help address (START-ON-1/2), the help phone comes from the environment, and the web
// upload byte store (HRT-WEB.3) is wired to staging, the queue's "prepare", error reports (code only) and sign-out.
// The web upload store is a stand-in: jest resolves the phone platform files, where it is always null.
import { ApiError } from '../../api/HearthApi';

jest.mock('expo-image-picker', () => ({
  VideoExportPreset: { Passthrough: 0, H264_1280x720: 6 },
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

// A stand-in client: the real one starts loading a session on its own, which outlives the test.
const mockCreateClient = jest.fn((_url: string, _key: string, _o: unknown) => ({ rpc: jest.fn(), auth: {} }));
jest.mock('@supabase/supabase-js', () => ({
  createClient: (...a: [string, string, unknown]) => mockCreateClient(...a),
}));

type Store = {
  stage: jest.Mock;
  has: jest.Mock;
  release: jest.Mock;
  sweep: jest.Mock;
  memoryOnly: jest.Mock;
  open: jest.Mock;
  wipe: jest.Mock;
};
type Deps = {
  error?: string;
  api: { reportClientError: (r: unknown) => Promise<void> };
  helpPhone: string | null;
  helpPhoneIsInviters: boolean;
  helpEmail: string | null;
  noVideo?: boolean;
  prepare: (item: { uri: string }) => Promise<unknown>;
  uploadStore?: {
    stage: (items: unknown[], onProgress?: unknown) => unknown;
    has: (uri: string) => unknown;
    release: (job: { items: { uri: string }[] }) => unknown;
    sweep: (uris: string[]) => unknown;
    memoryOnly: (uri: string) => unknown;
  };
  clearSessionStore?: () => Promise<void>;
  openUrl: (u: string) => unknown;
  pickBulk: (o?: { videos: boolean }) => Promise<unknown>;
};

const ENV = [
  'EXPO_PUBLIC_HEARTH_FAKE',
  'EXPO_PUBLIC_HEARTH_DEMO',
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  'EXPO_PUBLIC_HELP_PHONE',
  'EXPO_PUBLIC_HELP_PHONE_IS_INVITERS',
  'EXPO_PUBLIC_HEARTH_HELP_EMAIL',
];

function fakeStore(): Store {
  return {
    stage: jest.fn(async () => 'staged'),
    has: jest.fn(() => true),
    release: jest.fn(async () => undefined),
    sweep: jest.fn(async () => undefined),
    memoryOnly: jest.fn(() => false),
    open: jest.fn(async (uri: string) => (uri === 'hearth-q:s/0' ? { display: 'cleaned' } : null)),
    wipe: jest.fn(async () => undefined),
  };
}

type Load = {
  env?: Record<string, string>;
  os?: 'web' | 'ios';
  store?: Store | null;
  sessionClear?: jest.Mock | null;
};

function load(o: Load = {}) {
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, o.env ?? {});
  let report: ((code: string) => void) | undefined;
  let rt: Deps | undefined;
  let prepareItem: jest.Mock | undefined;
  let launch: jest.Mock | undefined;
  // react-native's Platform and Linking are lazy getters: read after isolateModules returns, they come from the main
  // registry, so both registries get the platform under test (restored in afterEach).
  const main = require('react-native') as {
    Platform: { OS: string };
    Linking: { openURL: (u: string) => Promise<unknown> };
  };
  main.Platform.OS = o.os ?? 'ios';
  const openURL = jest.fn(async (_u: string) => true);
  jest.spyOn(main.Linking, 'openURL').mockImplementation(openURL);
  jest.isolateModules(() => {
    const RN = require('react-native') as {
      Platform: { OS: string };
      Linking: { openURL: (u: string) => Promise<unknown> };
    };
    RN.Platform.OS = o.os ?? 'ios';
    jest.spyOn(RN.Linking, 'openURL').mockImplementation(openURL);
    prepareItem = jest.fn(async (item: { uri: string }) => ({ prepared: item.uri }));
    jest.doMock('../../media/prepare', () => ({ prepareItem }));
    jest.doMock('../../platform/uploadStore', () => ({
      createWebUploadStore: (r: (code: string) => void) => {
        report = r;
        return o.store ?? null;
      },
    }));
    if (o.sessionClear !== undefined) {
      const real = jest.requireActual('../../platform/secureSession') as { secureSessionStorage: object };
      jest.doMock('../../platform/secureSession', () => ({
        secureSessionStorage: o.sessionClear
          ? { ...real.secureSessionStorage, clear: o.sessionClear }
          : real.secureSessionStorage,
      }));
    }
    launch = (require('expo-image-picker') as { launchImageLibraryAsync: jest.Mock }).launchImageLibraryAsync;
    rt = (require('../runtime') as { createRuntime: () => Deps }).createRuntime();
  });
  return { rt: rt!, report: (c: string) => report!(c), prepareItem: prepareItem!, openURL, launch: launch! };
}

const REAL = { EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-test' };

describe('COV-STATE runtime: the app dependencies per build', () => {
  const saved = { ...process.env };
  const RN = require('react-native') as { Platform: { OS: string } };
  const realOS = RN.Platform.OS;
  afterEach(() => {
    process.env = { ...saved };
    RN.Platform.OS = realOS;
    jest.restoreAllMocks();
    jest.dontMock('../../media/prepare');
    jest.dontMock('../../platform/uploadStore');
    jest.dontMock('../../platform/secureSession');
  });

  it('COV-STATE-40 a real build with no server address says Hearth is not set up, instead of crashing', () => {
    expect(load({ env: { EXPO_PUBLIC_SUPABASE_URL: 'http://x' } }).rt).toEqual({
      error: 'Hearth is not set up yet (missing server address).',
    });
    expect(load({ env: { EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k' } }).rt).toEqual({
      error: 'Hearth is not set up yet (missing server address).',
    });
  });

  it('COV-STATE-41 START-ON-1/2 the Fake build gets a made-up help phone and email, never a real one', () => {
    const { rt } = load({ env: { EXPO_PUBLIC_HEARTH_FAKE: '1' } });
    expect(rt.error).toBeUndefined();
    expect(rt.helpPhone).toBe('+1 304 555 0100');
    expect(rt.helpPhoneIsInviters).toBe(true);
    expect(rt.helpEmail).toBe('help@example.test');
    expect(rt.api).toBeTruthy();
  });

  it('COV-STATE-42 the demo build (EXPO_PUBLIC_HEARTH_DEMO=1) runs on the fake backend even with a server set', () => {
    const { rt } = load({
      env: { EXPO_PUBLIC_HEARTH_DEMO: '1', ...REAL, EXPO_PUBLIC_HEARTH_HELP_EMAIL: 'real@hearth.test' },
    });
    expect(rt.helpEmail).toBe('help@example.test');
  });

  it('COV-STATE-43 a real build reads the help phone and who answers it from the environment', () => {
    const a = load({
      env: { ...REAL, EXPO_PUBLIC_HELP_PHONE: '+1 555 0100', EXPO_PUBLIC_HELP_PHONE_IS_INVITERS: 'true' },
    }).rt;
    expect(a.helpPhone).toBe('+1 555 0100');
    expect(a.helpPhoneIsInviters).toBe(true);
    const b = load({ env: { ...REAL, EXPO_PUBLIC_HELP_PHONE_IS_INVITERS: 'yes' } }).rt;
    expect(b.helpPhone).toBeNull();
    expect(b.helpPhoneIsInviters).toBe(false);
  });

  it('COV-STATE-57 JOIN-5 a real build keeps its session in the sealed store, stays signed in and never reads the URL', () => {
    mockCreateClient.mockClear();
    const clear = jest.fn();
    const { rt } = load({ env: REAL, sessionClear: clear });
    expect(rt.error).toBeUndefined();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    const [url, key, opts] = mockCreateClient.mock.calls[0]!;
    expect([url, key]).toEqual([REAL.EXPO_PUBLIC_SUPABASE_URL, REAL.EXPO_PUBLIC_SUPABASE_ANON_KEY]);
    expect(opts).toMatchObject({ auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    // the session store the platform module gives (here with its clear stand-in), not a plain localStorage
    expect((opts as { auth: { storage: { clear?: unknown } } }).auth.storage.clear).toBe(clear);
  });

  it('COV-STATE-44 START-ON-2 a blank help email is treated as unset (no dead "Something wrong?" row)', () => {
    expect(load({ env: { ...REAL, EXPO_PUBLIC_HEARTH_HELP_EMAIL: '' } }).rt.helpEmail).toBeNull();
  });

  it('COV-STATE-45 links open through the phone (Linking.openURL)', () => {
    const { rt, openURL } = load({ env: REAL });
    rt.openUrl('https://example.test/help');
    expect(openURL).toHaveBeenCalledWith('https://example.test/help');
  });

  it('COV-STATE-46 on a phone there is no upload byte store: prepare is the plain pipeline and nothing is staged', () => {
    const { rt, prepareItem } = load({ env: REAL, store: null });
    expect(rt.uploadStore).toBeUndefined();
    expect(rt.prepare).toBe(prepareItem);
    expect(rt.noVideo).toBeUndefined();
  });

  it('COV-STATE-47 HRT-WEB.1 sign-out wipes the session store when the platform store can be cleared, and only then', async () => {
    const clear = jest.fn(async () => undefined);
    const { rt } = load({ env: REAL, sessionClear: clear });
    await rt.clearSessionStore!();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(load({ env: REAL, sessionClear: null }).rt.clearSessionStore).toBeUndefined();
  });

  it('COV-STATE-48 HRT-WEB.3 the store stages photos through the real pipeline and passes the rest straight through', async () => {
    const store = fakeStore();
    const { rt, prepareItem } = load({ env: REAL, os: 'web', store });
    const u = rt.uploadStore!;
    const progress = jest.fn();
    await expect(u.stage([{ uri: 'blob:1' }], progress)).resolves.toBe('staged');
    expect(store.stage).toHaveBeenCalledWith([{ uri: 'blob:1' }], prepareItem, progress);
    expect(u.has('hearth-q:s/0')).toBe(true);
    expect(store.has).toHaveBeenCalledWith('hearth-q:s/0');
    await u.release({ items: [{ uri: 'hearth-q:s/0' }, { uri: 'hearth-q:s/1' }] });
    expect(store.release).toHaveBeenCalledWith(['hearth-q:s/0', 'hearth-q:s/1']);
    await u.sweep(['hearth-q:old/0']);
    expect(store.sweep).toHaveBeenCalledWith(['hearth-q:old/0']);
    expect(u.memoryOnly('blob:2')).toBe(false);
    expect(store.memoryOnly).toHaveBeenCalledWith('blob:2');
    expect(rt.noVideo).toBe(true);
  });

  it('COV-STATE-49 HRT-WEB.3 the queue opens a saved photo from the store; anything else goes through the pipeline', async () => {
    const store = fakeStore();
    const { rt, prepareItem } = load({ env: REAL, os: 'web', store });
    await expect(rt.prepare({ uri: 'hearth-q:s/0' })).resolves.toEqual({ display: 'cleaned' });
    expect(prepareItem).not.toHaveBeenCalled();
    await expect(rt.prepare({ uri: 'blob:video' })).resolves.toEqual({ prepared: 'blob:video' });
    expect(prepareItem).toHaveBeenCalledTimes(1);
  });

  it('COV-STATE-50 HRT-WEB.3 a saved photo missing from the store fails the job with an UNKNOWN error, not a re-read', async () => {
    const { rt, prepareItem } = load({ env: REAL, os: 'web', store: fakeStore() });
    const err = await rt.prepare({ uri: 'hearth-q:gone/0' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as ApiError).name).toBe(new ApiError('UNKNOWN', 'x').name);
    expect((err as ApiError).code).toBe('UNKNOWN');
    expect(prepareItem).not.toHaveBeenCalled();
  });

  it('COV-STATE-51 HRT-WEB.1/3 sign-out wipes the saved photos, then the session; a failed wipe still clears the session', async () => {
    const order: string[] = [];
    const store = fakeStore();
    store.wipe.mockImplementation(async () => {
      order.push('wipe');
    });
    const clear = jest.fn(async () => {
      order.push('session');
    });
    const { rt } = load({ env: REAL, os: 'web', store, sessionClear: clear });
    await rt.clearSessionStore!();
    expect(order).toEqual(['wipe', 'session']);
    store.wipe.mockImplementation(async () => {
      throw new Error('blocked');
    });
    await expect(rt.clearSessionStore!()).resolves.toBeUndefined();
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it('COV-STATE-52 a web build whose session store has no clear still wipes the saved photos at sign-out', async () => {
    const store = fakeStore();
    const { rt } = load({ env: REAL, os: 'web', store, sessionClear: null });
    await expect(rt.clearSessionStore!()).resolves.toBeUndefined();
    expect(store.wipe).toHaveBeenCalledTimes(1);
  });

  it('COV-STATE-53 BETA-OPS-1 an upload store problem is reported by code only (no names, sizes or bytes)', () => {
    const { rt, report } = load({ env: { EXPO_PUBLIC_HEARTH_FAKE: '1' }, os: 'web', store: fakeStore() });
    const sent = jest.fn(async (_r: unknown) => undefined);
    rt.api.reportClientError = sent;
    report('quota');
    expect(sent).toHaveBeenCalledTimes(1);
    const r = sent.mock.calls[0]![0] as Record<string, unknown>;
    expect(r).toMatchObject({ screen: 'upload', kind: 'UploadStore', code: 'quota' });
    expect(Object.keys(r).sort()).toEqual(['appVersion', 'code', 'kind', 'os', 'screen']);
  });

  it('COV-STATE-54 BETA-OPS-1 a report that fails or throws never blocks sharing', async () => {
    const { rt, report } = load({ env: { EXPO_PUBLIC_HEARTH_FAKE: '1' }, os: 'web', store: fakeStore() });
    rt.api.reportClientError = async () => {
      throw new Error('offline');
    };
    expect(() => report('full')).not.toThrow();
    rt.api.reportClientError = () => {
      throw new Error('sync');
    };
    expect(() => report('full')).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });

  it('COV-STATE-55 WEB-APP-34 the Fake web build bulk pick is images only unless videos are offered', async () => {
    const { rt, launch } = load({ env: { EXPO_PUBLIC_HEARTH_FAKE: '1' }, os: 'web', store: null });
    await rt.pickBulk({ videos: false });
    expect(launch).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTypes: ['images'] }));
    await rt.pickBulk();
    expect(launch).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTypes: ['images'] }));
    await rt.pickBulk({ videos: true });
    expect(launch).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTypes: ['images', 'videos'] }));
  });

  it("COV-STATE-56 a phone bulk pick passes the caller's video choice through", async () => {
    const { rt, launch } = load({ env: REAL, os: 'ios' });
    await rt.pickBulk({ videos: true });
    expect(launch).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTypes: ['images', 'videos'] }));
  });
});
