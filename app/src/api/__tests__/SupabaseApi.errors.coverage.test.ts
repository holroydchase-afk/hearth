// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-API (errors): SupabaseApi maps failures by error.code, never by HTTP status (CLAUDE.md rule 7). PostgREST sends
// P0002 as 500, and it must still read as "not found". Covers the plain RPC path, the calendar's MISSING path
// (rpcOrMissing), the plain table reads (withKindFields, setFamilyFeature, familyPeople) and invite_preview.
// Stubbed supabase client, same shape as SupabaseApi.test.ts; nothing here reaches a network.
import { ApiError } from '../HearthApi';
import { SupabaseApi } from '../SupabaseApi';
import { messageFor } from '../../errors/messages';

type Result = { data?: unknown; error?: unknown };
type Outcome = Result | Error;

/** A chainable PostgREST stand-in: every builder op is recorded; awaiting the builder gives the next queued outcome. */
function tables(queue: Record<string, Outcome[]> = {}) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = [];
  const from = jest.fn((table: string) => {
    const rec = { table, ops: [] as [string, unknown[]][] };
    calls.push(rec);
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'in', 'eq', 'update', 'insert']) {
      b[op] = (...a: unknown[]) => {
        rec.ops.push([op, a]);
        return b;
      };
    }
    b.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
      const r = queue[table]?.shift() ?? { data: null, error: null };
      return (r instanceof Error ? Promise.reject(r) : Promise.resolve(r)).then(ok, bad);
    };
    return b;
  });
  return { from, calls };
}

function client(rpcOutcome: Outcome = { data: null, error: null }, queue: Record<string, Outcome[]> = {}) {
  const rpc = jest.fn(async () => {
    if (rpcOutcome instanceof Error) throw rpcOutcome;
    return rpcOutcome;
  });
  const t = tables(queue);
  return {
    rpc,
    from: t.from,
    calls: t.calls,
    auth: { getSession: jest.fn(async () => ({ data: { session: null } })) },
  };
}

const make = (c: ReturnType<typeof client>) =>
  new SupabaseApi({ url: 'https://x.supabase.co', anonKey: 'anon', client: c as never });
const fail = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('expected a rejection');
    },
    (e: unknown) => e as ApiError,
  );

describe('COV-API error mapping on the plain RPC path (by error.code, never HTTP status)', () => {
  it('COV-API-1 P0002 sent as HTTP 500 reads as not found ("This was removed.")', async () => {
    const e = await fail(
      make(client({ data: null, error: { code: 'P0002', message: 'post not found', status: 500 } })).deletePost('P'),
    );
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe('P0002');
    expect(messageFor(e)).toBe('This was removed.');
  });

  it('COV-API-2 an HTTP 404 with no known error.code is UNKNOWN, not P0002', async () => {
    const e = await fail(
      make(client({ data: null, error: { code: 'XX000', message: 'boom', status: 404 } })).markSeen('P'),
    );
    expect(e.code).toBe('UNKNOWN');
  });

  it.each([
    ['42501 sent as 404', { code: '42501', message: 'no', status: 404 }, '42501'],
    ['23514 sent as 500', { code: '23514', message: 'check', status: 500 }, '23514'],
    ['22023 sent as 400', { code: '22023', message: 'bad', status: 400 }, '22023'],
    ['23505 sent as 409', { code: '23505', message: 'dup', status: 409 }, '23505'],
    ['54000 sent as 500', { code: '54000', message: 'slow down', status: 500 }, '54000'],
    ['PGRST301 (bad JWT)', { code: 'PGRST301', message: 'x', status: 401 }, 'AUTH'],
    ['PGRST302 (anonymous)', { code: 'PGRST302', message: 'x', status: 401 }, 'AUTH'],
    ['a JWT message with no code', { message: 'JWT expired' }, 'AUTH'],
    ['HF001 sent as 400', { code: 'HF001', message: 'family_full', status: 400 }, 'FAMILY_FULL'],
  ] as const)('COV-API-3 %s maps to %s', async (_what, error, want) => {
    await expect(make(client({ data: null, error })).publishPost('P')).rejects.toMatchObject({ code: want });
  });

  it('COV-API-4 the client throwing (no signal) becomes NETWORK; a thrown ApiError passes through unchanged', async () => {
    await expect(make(client(new TypeError('Network request failed'))).mySpaces()).rejects.toMatchObject({
      code: 'NETWORK',
    });
    const own = new ApiError('42501');
    const c = client();
    c.rpc.mockRejectedValueOnce(own);
    await expect(make(c).mySpaces()).rejects.toBe(own);
  });

  it('COV-API-5 server text never becomes the code: a stray message with no code is UNKNOWN', async () => {
    await expect(
      make(client({ data: null, error: { message: 'relation "posts" does not exist' } })).getComments('P'),
    ).rejects.toMatchObject({ code: 'UNKNOWN' });
  });
});

describe('COV-API no retries inside SupabaseApi (the queue owns retries)', () => {
  it('COV-API-6 start_family is called once on a network failure and once on a refusal', async () => {
    const net = client(new TypeError('Failed to fetch'));
    await expect(make(net).startFamily({ clientId: 'C', name: 'Ours', sides: [] })).rejects.toMatchObject({
      code: 'NETWORK',
    });
    expect(net.rpc).toHaveBeenCalledTimes(1);
    const refused = client({ data: null, error: { code: '54000', message: 'x', status: 500 } });
    await expect(make(refused).startFamily({ clientId: 'C', name: 'Ours', sides: [] })).rejects.toMatchObject({
      code: '54000',
    });
    expect(refused.rpc).toHaveBeenCalledTimes(1);
  });

  it('COV-API-7 a failed create_post is not retried', async () => {
    const c = client(new TypeError('Network request failed'));
    await expect(
      make(c).createPost({ clientId: 'C', space: 'S', caption: '', circleIds: ['a'] }),
    ).rejects.toMatchObject({ code: 'NETWORK' });
    expect(c.rpc).toHaveBeenCalledTimes(1);
  });
});

describe('COV-API life calendar: a server without 0029 is MISSING (CAL-17)', () => {
  it.each([['PGRST202'], ['42883']] as const)('COV-API-8 %s from list_family_dates is MISSING', async (code) => {
    await expect(
      make(client({ data: null, error: { code, message: 'no function', status: 404 } })).familyDates('S'),
    ).rejects.toMatchObject({ code: 'MISSING' });
  });

  it('COV-API-9 any other calendar error keeps its code (42501, P0002 as 500)', async () => {
    await expect(
      make(client({ data: null, error: { code: '42501', message: 'no' } })).setMyBirthday('S', 1, 2),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      make(client({ data: null, error: { code: 'P0002', message: 'gone', status: 500 } })).deleteFamilyDate('D'),
    ).rejects.toMatchObject({ code: 'P0002' });
  });

  it('COV-API-10 a calendar error with no code at all is UNKNOWN, not MISSING', async () => {
    await expect(
      make(client({ data: null, error: { message: 'weird' } })).saveFamilyDate({
        space: 'S',
        id: null,
        kind: 'birthday',
        label: null,
        month: 1,
        day: 2,
        memberId: null,
      } as never),
    ).rejects.toMatchObject({ code: 'UNKNOWN' });
  });

  it('COV-API-11 the client throwing on a calendar call is NETWORK', async () => {
    await expect(make(client(new TypeError('Failed to fetch'))).familyDates('S')).rejects.toMatchObject({
      code: 'NETWORK',
    });
  });

  it('COV-API-12 a missing set_reaction (outside the calendar) stays UNKNOWN, not MISSING', async () => {
    await expect(
      make(client({ data: null, error: { code: 'PGRST202', message: 'no' } })).toggleHeart('P'),
    ).rejects.toMatchObject({ code: 'UNKNOWN' });
  });
});

describe('COV-API invite_preview errors and sign-in hint', () => {
  it('COV-API-13 the client throwing is NETWORK', async () => {
    await expect(make(client(new TypeError('Network request failed'))).invitePreview('CODE')).rejects.toMatchObject({
      code: 'NETWORK',
    });
  });

  it('COV-API-14 a 22023 with blank details names no inviter; trims a padded one', async () => {
    const blank = await fail(
      make(client({ data: null, error: { code: '22023', message: 'x', details: '   ' } })).invitePreview('C'),
    );
    expect(blank.code).toBe('22023');
    expect(blank.inviter).toBeUndefined();
    const padded = await fail(
      make(client({ data: null, error: { code: '22023', message: 'x', details: '  Chase ' } })).invitePreview('C'),
    );
    expect(padded.inviter).toBe('Chase');
    const notText = await fail(
      make(client({ data: null, error: { code: '22023', message: 'x', details: 42 } })).invitePreview('C'),
    );
    expect(notText.inviter).toBeUndefined();
  });

  it('COV-API-15 details on any other code are never passed on (P0002 as 500 stays not found)', async () => {
    const e = await fail(
      make(client({ data: null, error: { code: 'P0002', message: 'x', details: 'Chase', status: 500 } })).invitePreview(
        'C',
      ),
    );
    expect(e.code).toBe('P0002');
    expect(e.inviter).toBeUndefined();
  });

  it.each([
    ['phone', 'phone'],
    ['email', 'email'],
    [undefined, 'either'],
    ['fax', 'either'],
  ] as const)('COV-API-16 sign_in_with %s reads as %s', async (given, want) => {
    const r = await make(
      client({
        data: [{ inviter_name: 'Chase', space_name: 'Ours', sign_in_with: given, extra: 'dropped' }],
        error: null,
      }),
    ).invitePreview('C');
    expect(r).toEqual({ inviter_name: 'Chase', space_name: 'Ours', sign_in_with: want });
  });
});

describe('COV-API event and saying fields (withKindFields, read under RLS)', () => {
  const rows = [
    { post_id: 'e1', kind: 'event' },
    { post_id: 'e2', kind: 'event' },
    { post_id: 's1', kind: 'saying' },
    { post_id: 'p1', kind: 'photos' },
    { post_id: 'p2' },
  ];

  it('COV-API-17 merges event and saying fields by post_id; a missing row is null; other kinds pass through', async () => {
    const c = client(
      { data: rows, error: null },
      {
        post_events: [{ data: [{ post_id: 'e1', what: 'Picnic', on_date: '2026-12-12', place: null }], error: null }],
        post_sayings: [{ data: [{ post_id: 's1', words: 'Crunchy water', who: 'Mia', age: null }], error: null }],
      },
    );
    const out = await make(c).getFeed({ space: 'S' });
    expect(out).toEqual([
      { post_id: 'e1', kind: 'event', event: { what: 'Picnic', when: '2026-12-12', where: null } },
      { post_id: 'e2', kind: 'event', event: null },
      { post_id: 's1', kind: 'saying', saying: { words: 'Crunchy water', who: 'Mia', age: null } },
      { post_id: 'p1', kind: 'photos' },
      { post_id: 'p2' },
    ]);
    const ev = c.calls.find((x) => x.table === 'post_events')!;
    expect(ev.ops).toEqual([
      ['select', ['post_id, what, on_date, place']],
      ['in', ['post_id', ['e1', 'e2']]],
    ]);
    const sy = c.calls.find((x) => x.table === 'post_sayings')!;
    expect(sy.ops).toEqual([
      ['select', ['post_id, words, who, age']],
      ['in', ['post_id', ['s1']]],
    ]);
  });

  it('COV-API-18 a page with no event or saying reads no table', async () => {
    const c = client({
      data: [
        { post_id: 'p1', kind: 'photos' },
        { post_id: 'n1', kind: 'news' },
      ],
      error: null,
    });
    expect(await make(c).getTimeline({ space: 'S' })).toEqual([
      { post_id: 'p1', kind: 'photos' },
      { post_id: 'n1', kind: 'news' },
    ]);
    expect(c.from).not.toHaveBeenCalled();
  });

  it('COV-API-19 both reads empty (or null) returns the rows unchanged', async () => {
    const c = client(
      { data: [{ post_id: 'e1', kind: 'event' }], error: null },
      { post_events: [{ data: null, error: null }] },
    );
    expect(await make(c).searchPosts({ space: 'S', words: 'x' })).toEqual([{ post_id: 'e1', kind: 'event' }]);
  });

  it('COV-API-20 a refused read keeps its error.code; a thrown read is NETWORK', async () => {
    const refused = client(
      { data: [{ post_id: 'e1', kind: 'event' }], error: null },
      { post_events: [{ data: null, error: { code: '42501', message: 'rls', status: 403 } }] },
    );
    await expect(make(refused).getFeed({ space: 'S' })).rejects.toMatchObject({ code: '42501' });
    const thrown = client(
      { data: [{ post_id: 's1', kind: 'saying' }], error: null },
      { post_sayings: [new TypeError('Failed to fetch')] },
    );
    await expect(make(thrown).getFeed({ space: 'S' })).rejects.toMatchObject({ code: 'NETWORK' });
  });
});

describe('COV-API setFamilyFeature: update first, insert only if no row', () => {
  it('COV-API-21 an updated row means no insert', async () => {
    const c = client(undefined, { space_features: [{ data: [{ feature: 'calendar' }], error: null }] });
    await make(c).setFamilyFeature('S', 'calendar', true);
    expect(c.calls).toHaveLength(1);
    expect(c.calls[0]!.ops).toEqual([
      ['update', [{ enabled: true }]],
      ['eq', ['space_id', 'S']],
      ['eq', ['feature', 'calendar']],
      ['select', ['feature']],
    ]);
  });

  it.each([[[]], [null]] as const)('COV-API-22 no row updated (%p) inserts the key columns', async (data) => {
    const c = client(undefined, { space_features: [{ data, error: null }, { error: null }] });
    await make(c).setFamilyFeature('S', 'calendar', false);
    expect(c.calls).toHaveLength(2);
    expect(c.calls[1]!.ops).toEqual([['insert', [{ space_id: 'S', feature: 'calendar', enabled: false }]]]);
  });

  it('COV-API-23 a refused update (42501) throws and does not insert; a refused insert throws', async () => {
    const up = client(undefined, {
      space_features: [{ data: null, error: { code: '42501', message: 'owner only', status: 403 } }],
    });
    await expect(make(up).setFamilyFeature('S', 'f', true)).rejects.toMatchObject({ code: '42501' });
    expect(up.calls).toHaveLength(1);
    const ins = client(undefined, {
      space_features: [{ data: [], error: null }, { error: { code: '23505', message: 'dup' } }],
    });
    await expect(make(ins).setFamilyFeature('S', 'f', true)).rejects.toMatchObject({ code: '23505' });
  });
});

describe('COV-API familyPeople: names and roles only', () => {
  it('COV-API-24 joins members to visible profiles; a member with no visible profile is left out', async () => {
    const c = client(undefined, {
      space_members: [
        {
          data: [
            { user_id: 'u1', role: 'parent' },
            { user_id: 'u2', role: 'viewer' },
          ],
          error: null,
        },
      ],
      profiles: [{ data: [{ id: 'u1', display_name: 'Chase' }], error: null }],
    });
    expect(await make(c).familyPeople('S')).toEqual([{ user_id: 'u1', name: 'Chase', role: 'parent' }]);
    expect(c.calls[0]!.ops).toEqual([
      ['select', ['user_id, role']],
      ['eq', ['space_id', 'S']],
    ]);
    expect(c.calls[1]!.ops).toEqual([
      ['select', ['id, display_name']],
      ['in', ['id', ['u1', 'u2']]],
    ]);
    expect(JSON.stringify(c.calls)).not.toMatch(/email/);
  });

  it('COV-API-25 no members (or null) returns [] without reading profiles', async () => {
    const c = client(undefined, { space_members: [{ data: null, error: null }] });
    expect(await make(c).familyPeople('S')).toEqual([]);
    expect(c.calls.map((x) => x.table)).toEqual(['space_members']);
  });

  it('COV-API-26 null profiles data means nobody is visible', async () => {
    const c = client(undefined, {
      space_members: [{ data: [{ user_id: 'u1', role: 'parent' }], error: null }],
      profiles: [{ data: null, error: null }],
    });
    expect(await make(c).familyPeople('S')).toEqual([]);
  });

  it('COV-API-27 errors keep their code on either read; a thrown read is NETWORK', async () => {
    const m = client(undefined, { space_members: [{ data: null, error: { code: '42501', message: 'no' } }] });
    await expect(make(m).familyPeople('S')).rejects.toMatchObject({ code: '42501' });
    const mt = client(undefined, { space_members: [new TypeError('Failed to fetch')] });
    await expect(make(mt).familyPeople('S')).rejects.toMatchObject({ code: 'NETWORK' });
    const p = client(undefined, {
      space_members: [{ data: [{ user_id: 'u1', role: 'parent' }], error: null }],
      profiles: [{ data: null, error: { code: 'P0002', message: 'x', status: 500 } }],
    });
    await expect(make(p).familyPeople('S')).rejects.toMatchObject({ code: 'P0002' });
    const pt = client(undefined, {
      space_members: [{ data: [{ user_id: 'u1', role: 'parent' }], error: null }],
      profiles: [new TypeError('Network request failed')],
    });
    await expect(make(pt).familyPeople('S')).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
