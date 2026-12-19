// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// FAKE-BB: Hearth's fake backend moves onto Building Blocks (FakeStore, ApiError, createRateLimiter,
// randomCode / normalizeCode, createFakeRunner). Spec: Building Blocks SPEC-FAKE-BACKEND and
// SPEC-FAKE-RUNNER ("Hearth adoption"). No behaviour change: same results, same codes, same waits.
// Some of these pass before the move on purpose: they pin the behaviour the move must keep.
import {
  ApiError as BbApiError,
  CODE_ALPHABET,
  FakeStore,
  isApiError as bbIsApiError,
  isRetryable as bbIsRetryable,
} from '@holroyd/building-blocks/app-kit';
import { ApiError, isApiError, isRetryable, type ApiErrorCode } from '../HearthApi';
import { FIXTURE, FakeApi, FakeBackend } from '../fake/FakeBackend';

const F = FIXTURE;
const WINDOW_MS = 10 * 60 * 1000;
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const rejection = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
};
const thrown = (f: () => unknown): unknown => {
  try {
    f();
  } catch (e) {
    return e;
  }
  throw new Error('expected a throw');
};
const badCode = (be: FakeBackend, user: string) => thrown(() => be.redeemInvite(user, 'NOSUCHCODE'));

describe('FAKE-BB-1 the fake backend is a Building Blocks FakeStore', () => {
  it('FAKE-BB-1 FakeBackend is an instance of the package FakeStore', () => {
    expect(FakeBackend.withFixture()).toBeInstanceOf(FakeStore);
  });

  it('FAKE-BB-1 it keeps the store surface: subscribe, changed (persist then listeners), ready, flush', () => {
    const saved: number[] = [];
    const be = new FakeBackend(FakeBackend.empty(), (s) => saved.push(s.lastTs));
    let heard = 0;
    const off = be.subscribe(() => {
      heard += 1;
    });
    be.changed();
    expect(saved).toHaveLength(1);
    expect(heard).toBe(1);
    off();
    be.changed();
    expect(heard).toBe(1);
    expect(be.ready).toBeNull();
    expect(be.flush).toBeNull();
  });
});

describe('FAKE-BB-2 errors come from the package', () => {
  it('FAKE-BB-2 an error thrown by the backend is an instance of the package ApiError', () => {
    const be = FakeBackend.withFixture();
    const e = badCode(be, F.users.newbie.id);
    expect(e).toBeInstanceOf(BbApiError);
    expect((e as BbApiError).code).toBe('22023');
  });

  it('FAKE-BB-2 an error rejected by FakeApi is an instance of the package ApiError and isApiError accepts it', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(F.users.newbie.id);
    const e = await rejection(api.redeemInvite('NOSUCHCODE'));
    expect(e).toBeInstanceOf(BbApiError);
    expect(bbIsApiError(e)).toBe(true);
    expect(isApiError(e)).toBe(true);
    expect(e).toBeInstanceOf(ApiError);
  });

  it('FAKE-BB-2 Hearth ApiError, isApiError and isRetryable agree with the package ones', () => {
    const own = new ApiError('54000', 'rate limited');
    expect(own).toBeInstanceOf(BbApiError);
    expect(bbIsApiError(own)).toBe(true);
    expect(isApiError(own)).toBe(true);
    for (const c of ['NETWORK', 'UNKNOWN', '54000', '22023', 'P0002', 'AUTH'] as const) {
      expect(isRetryable(new ApiError(c))).toBe(bbIsRetryable(new BbApiError(c)));
    }
    expect(isRetryable(new Error('plain'))).toBe(true);
    expect(isRetryable(new ApiError('22023'))).toBe(false);
  });

  it('FAKE-BB-2 the invite inviter name still rides on the third argument', () => {
    // UX-G7: invite_preview's 22023 carries the inviter's name
    const e = new ApiError('22023', 'invalid invite', 'Chase');
    expect(e.inviter ?? (e as unknown as { detail?: string }).detail).toBe('Chase');
  });

  it('FAKE-BB-2 ApiErrorCode stays a narrow type over the package string code (compile-time)', () => {
    const code: ApiErrorCode = '54000';
    const err = new ApiError(code, 'rate limited');
    const asString: string = err.code; // the package's code is a plain string
    const back: ApiErrorCode = err.code as ApiErrorCode; // Hearth screens narrow it again
    const narrowOnly = (c: ApiErrorCode): string => c;
    expect(narrowOnly(back)).toBe(asString);
    // a narrow code is accepted anywhere a string is, never the other way round
    const widened: string = code;
    expect(widened).toBe('54000');
  });
});

describe('FAKE-BB-3 the rate limit (S10) is unchanged', () => {
  const key = (user: string) => `redeem:${user}`;

  it('FAKE-BB-3 blocks the 11th bad invite code inside 10 minutes with 54000, after ten 22023s', () => {
    const be = FakeBackend.withFixture();
    const me = F.users.newbie.id;
    for (let i = 0; i < 10; i++) expect((badCode(be, me) as ApiError).code).toBe('22023');
    const e = badCode(be, me) as ApiError;
    expect(e.code).toBe('54000');
    expect(e.message).toBe('rate limited');
  });

  it('FAKE-BB-3 the blocked person cannot redeem even a good code, but someone else can', () => {
    const be = FakeBackend.withFixture();
    const me = F.users.newbie.id;
    const { code } = be.createInvite(F.users.chase.id, {
      space: F.space.id,
      role: 'viewer',
      circleIds: [F.circles.everyone.id],
      history: 'all',
      maxUses: 5,
    });
    for (let i = 0; i < 10; i++) badCode(be, me);
    expect((thrown(() => be.redeemInvite(me, code)) as ApiError).code).toBe('54000');
    expect(() => be.redeemInvite(F.users.newbie2.id, code)).not.toThrow();
  });

  it('FAKE-BB-3 the persisted shape is unchanged: state.failures[`redeem:<user>`] is an array of ms times', () => {
    const be = FakeBackend.withFixture();
    const me = F.users.newbie.id;
    const before = Date.now();
    for (let i = 0; i < 3; i++) badCode(be, me);
    const list = be.state.failures[key(me)]!;
    expect(Array.isArray(list)).toBe(true);
    expect(list).toHaveLength(3);
    for (const t of list) {
      expect(typeof t).toBe('number');
      expect(t).toBeGreaterThanOrEqual(before);
      expect(t).toBeLessThanOrEqual(Date.now());
    }
    expect(Object.keys(be.state.failures)).toEqual([key(me)]);
    // a preview keeps its own key
    thrown(() => be.invitePreview(me, 'NOSUCHCODE'));
    expect(Object.keys(be.state.failures).sort()).toEqual([`preview:${me}`, key(me)].sort());
    expect(JSON.parse(JSON.stringify(be.state)).failures).toEqual(be.state.failures);
  });

  it('FAKE-BB-3 each failure persists through changed() (the save runs once per bad code)', () => {
    let saves = 0;
    const be = FakeBackend.withFixture({}, () => {
      saves += 1;
    });
    saves = 0;
    badCode(be, F.users.newbie.id);
    expect(saves).toBe(1);
  });

  it('FAKE-BB-3 the block expires: ten failures older than 10 minutes no longer count, and are pruned', () => {
    const be = FakeBackend.withFixture();
    const me = F.users.newbie.id;
    for (let i = 0; i < 10; i++) badCode(be, me);
    expect((badCode(be, me) as ApiError).code).toBe('54000');
    // time passes: move every recorded failure back past the window
    be.state.failures[key(me)] = be.state.failures[key(me)]!.map((t) => t - WINDOW_MS - 1);
    expect((badCode(be, me) as ApiError).code).toBe('22023');
    expect(be.state.failures[key(me)]).toHaveLength(1); // old times were dropped, the new one added
  });

  it('FAKE-BB-3 failures still inside the window keep blocking (9 minutes old)', () => {
    const be = FakeBackend.withFixture();
    const me = F.users.newbie.id;
    be.state.failures[key(me)] = Array.from({ length: 10 }, () => Date.now() - 9 * 60 * 1000);
    expect((badCode(be, me) as ApiError).code).toBe('54000');
  });

  it('FAKE-BB-3 rateLimited() and fail() stay public on the backend', () => {
    const be = FakeBackend.withFixture();
    expect(be.rateLimited('k')).toBe(false);
    expect((thrown(() => be.fail('k')) as ApiError).code).toBe('22023');
    expect(be.state.failures.k).toHaveLength(1);
  });
});

describe('FAKE-BB-4 invite codes', () => {
  const make = (be: FakeBackend) =>
    be.createInvite(F.users.chase.id, {
      space: F.space.id,
      role: 'viewer',
      circleIds: [F.circles.everyone.id],
      history: 'all',
      maxUses: 9,
    }).code;

  it('FAKE-BB-4 a made code is 10 characters from the package CODE_ALPHABET', () => {
    const be = FakeBackend.withFixture();
    for (let i = 0; i < 25; i++) {
      const code = make(be);
      expect(code).toHaveLength(10);
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
      expect(be.state.invites[code]?.code).toBe(code); // stored under the clean code
    }
  });

  it('FAKE-BB-4 a typed lowercase code still redeems', () => {
    const be = FakeBackend.withFixture();
    const code = make(be);
    be.redeemInvite(F.users.newbie.id, code.toLowerCase());
    expect(be.member(F.space.id, F.users.newbie.id)).toBeDefined();
  });

  it('FAKE-BB-4 a spaced, dashed, padded code still redeems and previews', () => {
    const be = FakeBackend.withFixture();
    const code = make(be);
    const typed = `  ${code.slice(0, 3)} ${code.slice(3, 6)}-${code.slice(6).toLowerCase()} `;
    expect(be.invitePreview(F.users.newbie.id, typed).space_name).toBe(F.space.name);
    be.redeemInvite(F.users.newbie2.id, typed);
    expect(be.member(F.space.id, F.users.newbie2.id)).toBeDefined();
  });

  it('FAKE-BB-4 a look-alike character (0, O, 1, I, L, U) never appears in a made code', () => {
    const be = FakeBackend.withFixture();
    for (let i = 0; i < 25; i++) expect(make(be)).not.toMatch(/[01OILU]/);
  });
});

describe('FAKE-BB-5 results are copies and bytes survive', () => {
  it('FAKE-BB-5 mutating a FakeApi result never changes the store', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(F.users.chase.id);
    const spaces = await api.mySpaces();
    const name = spaces[0]!.name;
    spaces[0]!.name = 'CHANGED';
    spaces.push({ ...spaces[0]!, space_id: 'x' });
    expect(be.state.spaces[F.space.id]!.name).toBe(name);
    expect((await api.mySpaces())[0]!.name).toBe(name);
    expect(await api.mySpaces()).toHaveLength(1);
  });

  it('FAKE-BB-5 a putObject then getObject round trip keeps a Uint8Array with the same bytes', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(F.users.chase.id);
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    await api.putObject(be.signUrl('put', 'k1'), bytes, { 'content-type': 'application/octet-stream' });
    const got = await api.getObject(be.signUrl('get', 'k1'));
    expect(got).toBeInstanceOf(Uint8Array);
    expect(Array.from(got)).toEqual([1, 2, 3, 4, 5]);
  });

  it('FAKE-BB-5 getObject hands out a copy: changing it never changes the stored bytes', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(F.users.chase.id);
    await api.putObject(be.signUrl('put', 'k2'), new Uint8Array([9, 8, 7]), {
      'content-type': 'application/octet-stream',
    });
    const a = await api.getObject(be.signUrl('get', 'k2'));
    expect(a).toBeInstanceOf(Uint8Array);
    a[0] = 0;
    const b = await api.getObject(be.signUrl('get', 'k2'));
    expect(Array.from(b)).toEqual([9, 8, 7]);
    expect(b).not.toBe(a);
  });

  it('FAKE-BB-5 the known difference: a copy now keeps Uint8Array, Date and undefined (JSON dropped them)', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(F.users.chase.id) as unknown as { run<T>(f: () => T): Promise<T> };
    const src = { bytes: new Uint8Array([1, 2]), when: new Date(0), nothing: undefined as undefined, n: [1, { a: 2 }] };
    const out = await api.run(() => src);
    expect(out.bytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(out.bytes)).toEqual([1, 2]);
    expect(out.bytes).not.toBe(src.bytes);
    expect(out.when).toBeInstanceOf(Date);
    expect(out.when.getTime()).toBe(0);
    expect('nothing' in out).toBe(true);
    expect(out.n).toEqual([1, { a: 2 }]);
    expect(out.n).not.toBe(src.n);
  });
});

describe('FAKE-BB-6 the waits are unchanged: ready gate, then latency, then the work', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('FAKE-BB-6 with no latency there is no timer, and the work still runs after a tick', async () => {
    jest.useFakeTimers();
    const be = FakeBackend.withFixture();
    const spy = jest.spyOn(be, 'mySpaces');
    const p = be.clientFor(F.users.chase.id).mySpaces();
    expect(jest.getTimerCount()).toBe(0);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    await expect(p).resolves.toHaveLength(1);
  });

  it('FAKE-BB-6 the work waits for ready first, then for the latency timer, then runs', async () => {
    jest.useFakeTimers();
    const be = FakeBackend.withFixture();
    let open!: () => void;
    be.ready = new Promise<void>((r) => {
      open = r;
    });
    const spy = jest.spyOn(be, 'mySpaces');
    const p = be.clientFor(F.users.chase.id, { latencyMs: 50 }).mySpaces();
    await flush();
    expect(jest.getTimerCount()).toBe(0); // the timer only starts once ready has settled
    expect(spy).not.toHaveBeenCalled();
    open();
    await flush();
    expect(jest.getTimerCount()).toBe(1);
    expect(spy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(49);
    await flush();
    expect(spy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    await expect(p).resolves.toHaveLength(1);
  });

  it('FAKE-BB-6 getObject waits the same way and hands out a slice of the stored bytes', async () => {
    jest.useFakeTimers();
    const be = FakeBackend.withFixture();
    be.putObject(be.signUrl('put', 'k3'), new Uint8Array([4, 5, 6]), { 'content-type': 'application/octet-stream' });
    const spy = jest.spyOn(be, 'getObject');
    const p = new FakeApi(be, F.users.chase.id, { latencyMs: 30 }).getObject(be.signUrl('get', 'k3'));
    await flush();
    expect(spy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(30);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(Array.from(await p)).toEqual([4, 5, 6]);
  });

  it('FAKE-BB-6 an error from the work rejects the call with the same ApiError', async () => {
    const be = FakeBackend.withFixture();
    const e = (await rejection(
      be.clientFor(F.users.chase.id, { latencyMs: 1 }).getObject(be.signUrl('get', 'missing')),
    )) as ApiError;
    expect(e.code).toBe('P0002');
  });
});

describe('FAKE-BB-7 state.lastTs ordering is unchanged', () => {
  it('FAKE-BB-7 now() never repeats and never goes back, and lastTs follows it', () => {
    const be = FakeBackend.withFixture();
    let prev = '';
    for (let i = 0; i < 50; i++) {
      const t = be.now();
      expect(t > prev).toBe(true);
      expect(new Date(t).getTime()).toBe(be.state.lastTs);
      prev = t;
    }
  });

  it('FAKE-BB-7 a lastTs in the future wins: the next time is exactly lastTs + 1', () => {
    const be = FakeBackend.withFixture();
    const future = Date.now() + 3_600_000;
    be.state.lastTs = future;
    expect(new Date(be.now()).getTime()).toBe(future + 1);
    expect(be.state.lastTs).toBe(future + 1);
  });
});
