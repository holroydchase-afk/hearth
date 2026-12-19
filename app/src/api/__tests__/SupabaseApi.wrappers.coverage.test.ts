// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-API (wrappers): each RPC wrapper's p_* argument shaping and its empty or null result, the auth branches
// (email and text codes, sign-out with no network) and the sign-media/object-store HTTP paths.
// Stubbed supabase client and fetch, same shape as SupabaseApi.test.ts; nothing here reaches a network.
import { ApiError } from '../HearthApi';
import { SupabaseApi } from '../SupabaseApi';

function client(result: { data?: unknown; error?: unknown } = { data: null, error: null }) {
  const rpc = jest.fn(async (..._a: unknown[]) => result);
  const auth: Record<string, jest.Mock | unknown> = {
    signInWithOtp: jest.fn(async () => ({ error: null })),
    verifyOtp: jest.fn(async () => ({
      data: { session: { access_token: 't', user: { id: 'u1', email: 'a@b.c' } } },
      error: null,
    })),
    getSession: jest.fn(async () => ({
      data: { session: { access_token: 'tok', user: { id: 'u1', email: 'a@b.c' } } },
    })),
    signOut: jest.fn(async () => ({ error: null })),
  };
  return { rpc, auth, from: jest.fn() };
}
type C = ReturnType<typeof client>;
const authMock = (c: C, k: string) => c.auth[k] as jest.Mock;

const make = (c: C, extra: { fetchImpl?: unknown; accessToken?: () => Promise<string | null>; url?: string } = {}) =>
  new SupabaseApi({
    url: extra.url ?? 'https://x.supabase.co',
    anonKey: 'anon',
    client: c as never,
    fetchImpl: extra.fetchImpl as never,
    accessToken: extra.accessToken,
  });

/** Calls one SupabaseApi member by name (the tables below list them by name). */
const call = (api: SupabaseApi, m: string, args: readonly unknown[]) =>
  (api as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[m]!(...args);

describe('COV-API RPC argument shaping (API.md p_* names)', () => {
  it.each([
    [
      'getTimeline defaults',
      'getTimeline',
      [{ space: 'S' }],
      'get_timeline',
      { p_space: 'S', p_before_at: null, p_before_id: null, p_limit: 20 },
    ],
    [
      'getTimeline clamps 0 up to 1',
      'getTimeline',
      [{ space: 'S', beforeAt: 'A', beforeId: 'I', limit: 0 }],
      'get_timeline',
      { p_space: 'S', p_before_at: 'A', p_before_id: 'I', p_limit: 1 },
    ],
    [
      'getFeed clamps a negative limit to 1',
      'getFeed',
      [{ space: 'S', limit: -5 }],
      'get_feed',
      { p_space: 'S', p_before_ts: null, p_before_id: null, p_limit: 1 },
    ],
    [
      'searchPosts defaults',
      'searchPosts',
      [{ space: 'S' }],
      'search_posts',
      {
        p_space: 'S',
        p_query: null,
        p_author: null,
        p_from: null,
        p_until: null,
        p_before_at: null,
        p_before_id: null,
        p_limit: 20,
      },
    ],
    [
      'searchPosts passes everything and clamps 500 to 50',
      'searchPosts',
      [
        {
          space: 'S',
          words: 'pie',
          author: 'u1',
          from: '2026-01-01',
          until: '2026-02-01',
          beforeAt: 'A',
          beforeId: 'I',
          limit: 500,
        },
      ],
      'search_posts',
      {
        p_space: 'S',
        p_query: 'pie',
        p_author: 'u1',
        p_from: '2026-01-01',
        p_until: '2026-02-01',
        p_before_at: 'A',
        p_before_id: 'I',
        p_limit: 50,
      },
    ],
    [
      'getTimelineYears defaults tz to UTC',
      'getTimelineYears',
      ['S'],
      'get_timeline_years',
      { p_space: 'S', p_tz: 'UTC' },
    ],
    [
      'getTimelineYears passes tz',
      'getTimelineYears',
      ['S', 'America/New_York'],
      'get_timeline_years',
      { p_space: 'S', p_tz: 'America/New_York' },
    ],
    [
      'editPostWords',
      'editPostWords',
      ['P', 'T', null],
      'edit_post_words',
      { p_post: 'P', p_title: 'T', p_caption: null },
    ],
    ['getComments with a limit', 'getComments', ['P', 5], 'get_comments', { p_post: 'P', p_limit: 5 }],
    ['postViewers', 'postViewers', [['P']], 'post_viewers', { p_posts: ['P'] }],
    [
      'registerPushToken',
      'registerPushToken',
      ['tk', 'ios'],
      'register_push_token',
      { p_token: 'tk', p_platform: 'ios' },
    ],
    ['replyReaders', 'replyReaders', ['P'], 'reply_readers', { p_post: 'P' }],
    [
      'setReplyAudience',
      'setReplyAudience',
      ['S', 'everyone'],
      'set_reply_audience',
      { p_space: 'S', p_choice: 'everyone' },
    ],
    ['requestAccountDeletion', 'requestAccountDeletion', [], 'request_account_deletion', {}],
    ['setMyName', 'setMyName', ['June'], 'set_my_name', { p_name: 'June' }],
    [
      'reportClientError without a code',
      'reportClientError',
      [{ appVersion: '1', os: 'ios', screen: 'Feed', kind: 'crash' }],
      'report_client_error',
      { p_app_version: '1', p_os: 'ios', p_screen: 'Feed', p_kind: 'crash', p_code: null },
    ],
    [
      'reportClientError with a code',
      'reportClientError',
      [{ appVersion: '1', os: 'ios', screen: 'Feed', kind: 'api', code: '42501' }],
      'report_client_error',
      { p_app_version: '1', p_os: 'ios', p_screen: 'Feed', p_kind: 'api', p_code: '42501' },
    ],
    [
      'setNotificationPrefs',
      'setNotificationPrefs',
      ['S', { push: false, emailDigest: 'weekly' }],
      'set_notification_prefs',
      { p_space: 'S', p_push: false, p_email_digest: 'weekly' },
    ],
    ['renameCircle', 'renameCircle', ['G', "Mom's side"], 'rename_circle', { p_circle: 'G', p_name: "Mom's side" }],
    [
      'createLevel',
      'createLevel',
      ['S', 'household', "Dad's side"],
      'create_level',
      { p_space: 'S', p_kind: 'household', p_name: "Dad's side" },
    ],
    ['setCommentMode', 'setCommentMode', ['G', 'private'], 'set_comment_mode', { p_circle: 'G', p_mode: 'private' }],
    [
      'placePerson',
      'placePerson',
      ['G', 'u1', 'all'],
      'place_person',
      { p_group: 'G', p_user: 'u1', p_history: 'all' },
    ],
    [
      'addPeopleFrom',
      'addPeopleFrom',
      ['G', 'H', 'new'],
      'add_people_from',
      { p_target: 'G', p_source: 'H', p_history: 'new' },
    ],
    ['myFeatures', 'myFeatures', ['S'], 'my_features', { p_space: 'S' }],
    ['myProfile', 'myProfile', [], 'my_profile', {}],
    ['chatList', 'chatList', ['S'], 'chat_list', { p_space: 'S' }],
    [
      'chatPublishDevice',
      'chatPublishDevice',
      ['sig', ['k1', 'k2']],
      'chat_publish_device',
      { p_signature_key: 'sig', p_key_packages: ['k1', 'k2'] },
    ],
    ['chatStart', 'chatStart', ['G'], 'chat_start', { p_circle: 'G' }],
    ['chatRoster', 'chatRoster', ['G'], 'chat_roster', { p_circle: 'G' }],
    ['chatClaim', 'chatClaim', ['G', ['u1']], 'chat_claim', { p_circle: 'G', p_users: ['u1'] }],
    [
      'chatSend with no recipient',
      'chatSend',
      ['G', 'message', 3, 'b64'],
      'chat_send',
      { p_circle: 'G', p_kind: 'message', p_epoch: 3, p_body: 'b64', p_recipient: null },
    ],
    [
      'chatSend to one recipient',
      'chatSend',
      ['G', 'welcome', 3, 'b64', 'u2'],
      'chat_send',
      { p_circle: 'G', p_kind: 'welcome', p_epoch: 3, p_body: 'b64', p_recipient: 'u2' },
    ],
    ['chatFetch default limit 200', 'chatFetch', ['G', 7], 'chat_fetch', { p_circle: 'G', p_after: 7, p_limit: 200 }],
    ['chatFetch with a limit', 'chatFetch', ['G', 7, 10], 'chat_fetch', { p_circle: 'G', p_after: 7, p_limit: 10 }],
    ['familyDates', 'familyDates', ['S'], 'list_family_dates', { p_space: 'S' }],
    [
      'setMyBirthday clears with nulls',
      'setMyBirthday',
      ['S', null, null],
      'set_my_birthday',
      { p_space: 'S', p_month: null, p_day: null },
    ],
    [
      'saveFamilyDate',
      'saveFamilyDate',
      [{ space: 'S', id: null, kind: 'anniversary', label: 'Wedding', month: 6, day: 9, memberId: 'u1' }],
      'save_family_date',
      { p_space: 'S', p_id: null, p_kind: 'anniversary', p_label: 'Wedding', p_month: 6, p_day: 9, p_member: 'u1' },
    ],
    ['deleteFamilyDate', 'deleteFamilyDate', ['D'], 'delete_family_date', { p_id: 'D' }],
  ] as const)('COV-API-30 %s', async (_what, method, args, rpcName, rpcArgs) => {
    const c = client({ data: [], error: null });
    await call(make(c), method, args);
    expect(c.rpc).toHaveBeenCalledWith(rpcName, rpcArgs);
  });

  it('COV-API-31 chatKeyPackageCount sends no arguments object of its own (empty default)', async () => {
    const c = client({ data: 4, error: null });
    expect(await make(c).chatKeyPackageCount()).toBe(4);
    expect(c.rpc).toHaveBeenCalledWith('chat_key_package_count', {});
  });

  it('COV-API-32 createPost sends batch args only when set, and a trimmed title only when non-blank', async () => {
    const c = client({ data: 'P', error: null });
    const api = make(c);
    const base = { clientId: 'C', space: 'S', caption: 'hi', circleIds: ['a'] };
    await api.createPost({ ...base, batchId: 'B', takenAt: '2026-01-01' } as never);
    expect(c.rpc).toHaveBeenLastCalledWith('create_post', {
      p_client_id: 'C',
      p_space: 'S',
      p_caption: 'hi',
      p_circle_ids: ['a'],
      p_taken_at: '2026-01-01',
      p_batch_id: 'B',
      p_batch_size: null,
    });
    await api.createPost({ ...base, batchSize: 3 } as never);
    expect(c.rpc).toHaveBeenLastCalledWith(
      'create_post',
      expect.objectContaining({ p_batch_id: null, p_batch_size: 3 }),
    );
    await api.createPost({ ...base, title: '  Pie day  ' } as never);
    expect(c.rpc).toHaveBeenLastCalledWith('create_post', expect.objectContaining({ p_title: 'Pie day' }));
    await api.createPost({ ...base, title: '   ' } as never);
    const last = c.rpc.mock.calls.at(-1)![1] as Record<string, unknown>;
    expect('p_title' in last || 'p_batch_id' in last || 'p_batch_size' in last).toBe(false);
  });

  it('COV-API-33 createPost: a blank event place and a missing saying age go as null; a kind with no fields sends p_details null', async () => {
    const c = client({ data: 'P', error: null });
    const api = make(c);
    const base = { clientId: 'C', space: 'S', caption: '', circleIds: ['a'] };
    await api.createPost({ ...base, kind: 'event', event: { what: 'Picnic', when: '2026-12-12' } } as never);
    expect(c.rpc).toHaveBeenLastCalledWith(
      'create_post',
      expect.objectContaining({ p_kind: 'event', p_details: { what: 'Picnic', when: '2026-12-12', where: null } }),
    );
    await api.createPost({ ...base, kind: 'saying', saying: { words: 'Hi', who: 'Mia' } } as never);
    expect(c.rpc).toHaveBeenLastCalledWith(
      'create_post',
      expect.objectContaining({ p_kind: 'saying', p_details: { words: 'Hi', who: 'Mia', age: null } }),
    );
    await api.createPost({ ...base, kind: 'event' } as never);
    expect(c.rpc).toHaveBeenLastCalledWith(
      'create_post',
      expect.objectContaining({ p_kind: 'event', p_details: null }),
    );
    await api.createPost({ ...base, kind: 'saying' } as never);
    expect(c.rpc).toHaveBeenLastCalledWith(
      'create_post',
      expect.objectContaining({ p_kind: 'saying', p_details: null }),
    );
  });

  it('COV-API-34 createInvite defaults (link, 30 days, one use, nulls) and caps the TTL at 30 days', async () => {
    const c = client({ data: { code: 'ABCDEFGHJK' }, error: null });
    await make(c).createInvite({ space: 'S', role: 'viewer', circleIds: ['a'] });
    expect(c.rpc).toHaveBeenLastCalledWith('create_invite', {
      p_space: 'S',
      p_role: 'viewer',
      p_circle_ids: ['a'],
      p_channel: 'link',
      p_target_email: null,
      p_target_phone: null,
      p_ttl: '30 days',
      p_max_uses: 1,
      p_name: null,
      p_history: null,
    });
    await make(c).createInvite({
      space: 'S',
      role: 'parent',
      circleIds: [],
      channel: 'sms',
      targetPhone: '+13045550100',
      ttlDays: 90,
      maxUses: 3,
      name: 'June',
      history: 'all',
    } as never);
    expect(c.rpc).toHaveBeenLastCalledWith(
      'create_invite',
      expect.objectContaining({
        p_channel: 'sms',
        p_target_phone: '+13045550100',
        p_ttl: '30 days',
        p_max_uses: 3,
        p_name: 'June',
        p_history: 'all',
      }),
    );
    await make(c).createInvite({ space: 'S', role: 'viewer', circleIds: [], ttlDays: 7 });
    expect(c.rpc).toHaveBeenLastCalledWith('create_invite', expect.objectContaining({ p_ttl: '7 days' }));
  });
});

describe('COV-API empty and null results', () => {
  it.each([
    ['mySpaces', []],
    ['myCircles', ['S']],
    ['getFeed', [{ space: 'S' }]],
    ['getTimeline', [{ space: 'S' }]],
    ['searchPosts', [{ space: 'S', words: 'x' }]],
    ['getTimelineYears', ['S']],
    ['reactionSummary', [['P']]],
    ['postViewers', [['P']]],
    ['getComments', ['P']],
    ['myFeatures', ['S']],
    ['chatList', ['S']],
    ['chatRoster', ['G']],
    ['chatClaim', ['G', ['u']]],
    ['chatFetch', ['G', 0]],
    ['familyDates', ['S']],
  ] as const)('COV-API-35 %s turns a null result into []', async (method, args) => {
    expect(await call(make(client({ data: null, error: null })), method, args)).toEqual([]);
  });

  it('COV-API-36 replyReaders keeps null (nobody chosen) and passes a list through', async () => {
    expect(await make(client({ data: null, error: null })).replyReaders('P')).toBeNull();
    expect(await make(client({ data: ['u1'], error: null })).replyReaders('P')).toEqual(['u1']);
  });

  it.each([
    [true, true],
    [false, false],
    [null, false],
    ['true', false],
    [1, false],
  ] as const)('COV-API-37 canStartFamily is true only for a literal true (%p → %p)', async (data, want) => {
    expect(await make(client({ data, error: null })).canStartFamily()).toBe(want);
  });

  it('COV-API-38 myFeatures returns the feature names', async () => {
    expect(
      await make(client({ data: [{ feature: 'calendar' }, { feature: 'chat' }], error: null })).myFeatures('S'),
    ).toEqual(['calendar', 'chat']);
  });

  it('COV-API-39 setReaction fills missing counts with {}; createLevel, myProfile and addComment take a row or an array of one', async () => {
    expect(
      await make(client({ data: { my_reaction: null, heart_count: 0 }, error: null })).setReaction('P', '😂'),
    ).toEqual({ my_reaction: null, heart_count: 0, counts: {} });
    expect(await make(client({ data: ['G1'], error: null })).createLevel('S', 'group', 'x')).toBe('G1');
    expect(await make(client({ data: 'G2', error: null })).createLevel('S', 'group', 'x')).toBe('G2');
    expect(await make(client({ data: [{ user_id: 'u', name_set: true }], error: null })).myProfile()).toEqual({
      user_id: 'u',
      name_set: true,
    });
    expect(
      await make(client({ data: { comment_id: 'c', created_at: 't' }, error: null })).addComment({
        clientId: 'C',
        post: 'P',
        body: 'b',
      }),
    ).toEqual({ comment_id: 'c', created_at: 't' });
  });

  it('COV-API-40 chatSend, chatFetch and familyDates turn bigint strings into numbers', async () => {
    expect(await make(client({ data: '42', error: null })).chatSend('G', 'message', 1, 'b')).toBe(42);
    expect(
      await make(client({ data: [{ id: '9007199254740', epoch: '3', body: 'b' }], error: null })).chatFetch('G', 0),
    ).toEqual([{ id: 9007199254740, epoch: 3, body: 'b' }]);
    expect(await make(client({ data: [{ id: 'd', month: '12', day: '05' }], error: null })).familyDates('S')).toEqual([
      { id: 'd', month: 12, day: 5 },
    ]);
  });

  it('COV-API-41 setMyBirthday and deleteFamilyDate resolve to undefined whatever the server returns', async () => {
    expect(await make(client({ data: 'ignored', error: null })).setMyBirthday('S', 1, 2)).toBeUndefined();
    expect(await make(client({ data: 'ignored', error: null })).deleteFamilyDate('D')).toBeUndefined();
  });

  it('COV-API-42 createInvite reads a row array and falls back to the join link base', async () => {
    const r = await make(client({ data: [{ code: 'K' }], error: null })).createInvite({
      space: 'S',
      role: 'viewer',
      circleIds: [],
    });
    expect(r.code).toBe('K');
    expect(r.link.endsWith('/join/K')).toBe(true);
  });
});

describe('COV-API auth branches', () => {
  it('COV-API-43 getSession with no session is null; a user with no email or phone gets email ""', async () => {
    const c = client();
    authMock(c, 'getSession').mockResolvedValueOnce({ data: { session: null } });
    expect(await make(c).getSession()).toBeNull();
    authMock(c, 'getSession').mockResolvedValueOnce({ data: { session: { user: { id: 'u2', phone: '  ' } } } });
    expect(await make(c).getSession()).toEqual({ userId: 'u2', email: '' });
  });

  it('COV-API-44 a phone that is not a US number keeps its digits with a "+"', async () => {
    const c = client();
    authMock(c, 'getSession').mockResolvedValueOnce({
      data: { session: { user: { id: 'u3', email: null, phone: '447700900123' } } },
    });
    expect(await make(c).getSession()).toEqual({ userId: 'u3', email: '', phone: '+447700900123' });
  });

  it('COV-API-45 sendCode: a 429 is 54000; any other error maps by error.code', async () => {
    const c = client();
    authMock(c, 'signInWithOtp').mockResolvedValueOnce({ error: { status: 429, message: 'rate' } });
    await expect(make(c).sendCode('a@b.c')).rejects.toMatchObject({ code: '54000' });
    authMock(c, 'signInWithOtp').mockResolvedValueOnce({ error: { status: 500, message: 'Failed to fetch' } });
    await expect(make(c).sendCode('a@b.c')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('COV-API-46 verifyCode: no signal is NETWORK; no session with no error is BAD_OTP; a user with no email keeps the typed one', async () => {
    const c = client();
    authMock(c, 'verifyOtp').mockResolvedValueOnce({
      data: { session: null },
      error: { status: 0, message: 'Network request failed' },
    });
    await expect(make(c).verifyCode('a@b.c', '1')).rejects.toMatchObject({ code: 'NETWORK' });
    authMock(c, 'verifyOtp').mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(make(c).verifyCode('a@b.c', '1')).rejects.toMatchObject({ code: 'BAD_OTP' });
    authMock(c, 'verifyOtp').mockResolvedValueOnce({ data: { session: { user: { id: 'u5' } } }, error: null });
    expect(await make(c).verifyCode(' A@B.c ', ' 123456 ')).toEqual({ userId: 'u5', email: ' A@B.c ' });
    expect(authMock(c, 'verifyOtp')).toHaveBeenLastCalledWith({ email: 'a@b.c', token: '123456', type: 'email' });
  });

  it('COV-API-47 verifyTextCode: no session with no error is BAD_OTP; a session with no phone carries none', async () => {
    const c = client();
    authMock(c, 'verifyOtp').mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(make(c).verifyTextCode('+13045550100', '1')).rejects.toMatchObject({ code: 'BAD_OTP' });
    authMock(c, 'verifyOtp').mockResolvedValueOnce({ data: { session: { user: { id: 'u6' } } }, error: null });
    expect(await make(c).verifyTextCode('+13045550100', '1')).toEqual({ userId: 'u6', email: '' });
  });

  it.each([
    ['the client throwing with no signal', new TypeError('Failed to fetch'), 'NETWORK'],
    ['the client throwing anything else', new Error('kaboom'), 'UNKNOWN'],
  ] as const)('COV-API-48 sendTextCode: %s is %s', async (_what, thrown, want) => {
    const c = client();
    authMock(c, 'signInWithOtp').mockRejectedValueOnce(thrown);
    const e = await make(c)
      .sendTextCode('+13045550100')
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ code: want });
    expect(String((e as Error).message)).not.toMatch(/3045550100/);
  });

  it.each([
    ['a fetch failure message', { status: 0, message: 'Failed to fetch' }, 'NETWORK'],
    ['signup_disabled', { status: 422, code: 'signup_disabled', message: 'x' }, 'SMS_OFF'],
    ['sms_provider error code', { status: 400, code: 'sms_provider_error', message: 'x' }, 'SMS_OFF'],
    ['a 5xx with no code', { status: 503, message: 'x' }, 'SMS_OFF'],
    ['a 429 with no code (older Auth)', { status: 429, message: 'x' }, '54000'],
    ['an over_sms_send_rate_limit with no message', { status: 429, code: 'over_sms_send_rate_limit' }, 'SMS_OFF'],
    ['a 400 with another code', { status: 400, code: 'validation_failed', message: 'x' }, '23514'],
    ['a 422 with no code', { status: 422, message: 'x' }, '23514'],
    ['a 403 with another code', { status: 403, code: 'something_else', message: 'x' }, 'UNKNOWN'],
    ['an error with no status, code or message', {}, 'UNKNOWN'],
  ] as const)('COV-API-49 sendTextCode: %s is %s', async (_what, error, want) => {
    const c = client();
    authMock(c, 'signInWithOtp').mockResolvedValueOnce({ error });
    await expect(make(c).sendTextCode('+13045550100')).rejects.toMatchObject({ code: want });
  });

  it('COV-API-50 signOut that succeeds removes nothing by hand', async () => {
    const c = client();
    const removeSession = jest.fn(async () => undefined);
    c.auth._removeSession = removeSession;
    await make(c).signOut();
    expect(removeSession).not.toHaveBeenCalled();
  });

  it('COV-API-51 signOut that errors or throws removes the session on this device (supabase-js _removeSession)', async () => {
    const c = client();
    const removeSession = jest.fn(async () => undefined);
    c.auth._removeSession = removeSession;
    authMock(c, 'signOut').mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
    await make(c).signOut();
    authMock(c, 'signOut').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await make(c).signOut();
    expect(removeSession).toHaveBeenCalledTimes(2);
  });

  it('COV-API-52 with no _removeSession, a failed signOut clears both storage keys', async () => {
    const c = client();
    const removeItem = jest.fn(async () => undefined);
    c.auth.storage = { removeItem };
    c.auth.storageKey = 'sb-x-auth-token';
    authMock(c, 'signOut').mockResolvedValueOnce({ error: { message: 'offline' } });
    await make(c).signOut();
    expect(removeItem.mock.calls).toEqual([['sb-x-auth-token'], ['sb-x-auth-token-user']]);
  });

  it('COV-API-53 a failed signOut with no storage, or storage that throws, still resolves', async () => {
    const bare = client();
    authMock(bare, 'signOut').mockResolvedValueOnce({ error: { message: 'offline' } });
    await expect(make(bare).signOut()).resolves.toBeUndefined();
    const broken = client();
    broken.auth._removeSession = jest.fn(async () => {
      throw new Error('storage gone');
    });
    authMock(broken, 'signOut').mockResolvedValueOnce({ error: { message: 'offline' } });
    await expect(make(broken).signOut()).resolves.toBeUndefined();
  });
});

describe('COV-API sign-media and object store', () => {
  const resp = (status: number, body: unknown = {}, bytes: number[] = []) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    arrayBuffer: async () => new Uint8Array(bytes).buffer,
  });

  it('COV-API-54 with no session, sign-media is AUTH and nothing is fetched', async () => {
    const c = client();
    authMock(c, 'getSession').mockResolvedValueOnce({ data: { session: null } });
    const f = jest.fn();
    await expect(make(c, { fetchImpl: f }).signView('P')).rejects.toMatchObject({ code: 'AUTH' });
    expect(f).not.toHaveBeenCalled();
  });

  it('COV-API-55 an injected accessToken is used instead of the client session; a trailing slash on the URL is dropped', async () => {
    const c = client();
    const f = jest.fn(async () => resp(200, { post_id: 'P', expires_in: 1, items: [] }));
    await make(c, { fetchImpl: f, accessToken: async () => 'jwt-1', url: 'https://x.supabase.co/' }).signView('a b');
    expect(f).toHaveBeenCalledWith(
      'https://x.supabase.co/functions/v1/sign-media?post_id=a%20b',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ authorization: 'Bearer jwt-1' }),
      }),
    );
    expect('body' in (f.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]).toBe(false);
    expect(authMock(c, 'getSession')).not.toHaveBeenCalled();
    await expect(make(c, { fetchImpl: f, accessToken: async () => null }).signView('P')).rejects.toMatchObject({
      code: 'AUTH',
    });
  });

  it('COV-API-56 sign-media 429 is 54000; finalizeMedia with no results is []', async () => {
    await expect(make(client(), { fetchImpl: async () => resp(429) }).signUpload('P', [])).rejects.toEqual(
      new ApiError('54000'),
    );
    expect(await make(client(), { fetchImpl: async () => resp(200, {}) }).finalizeMedia(['m'])).toEqual([]);
    expect(
      await make(client(), {
        fetchImpl: async () => resp(200, { results: [{ media_id: 'm', status: 'ready' }] }),
      }).finalizeMedia(['m']),
    ).toEqual([{ media_id: 'm', status: 'ready' }]);
  });

  it.each([
    [403, 'NETWORK'],
    [422, 'EXIF'],
    [402, 'VIDEO_CAP'],
    [500, 'NETWORK'],
    [418, 'NETWORK'],
  ] as const)('COV-API-57 putObject HTTP %i is %s (403 = expired URL, re-signed on retry)', async (status, want) => {
    await expect(
      make(client(), { fetchImpl: async () => resp(status) }).putObject('https://b2/put', new Uint8Array([1]), {}),
    ).rejects.toEqual(new ApiError(want));
  });

  it('COV-API-58 putObject: a thrown fetch is NETWORK; a 200 resolves', async () => {
    await expect(
      make(client(), {
        fetchImpl: async () => {
          throw new TypeError('Network request failed');
        },
      }).putObject('u', new Uint8Array(), {}),
    ).rejects.toMatchObject({ code: 'NETWORK' });
    await expect(
      make(client(), { fetchImpl: async () => resp(200) }).putObject('u', new Uint8Array(), {}),
    ).resolves.toBeUndefined();
  });

  it('COV-API-59 getObject returns the bytes; 404 is P0002; any other failure or a thrown fetch is NETWORK', async () => {
    const f = jest.fn(async () => resp(200, {}, [7, 8, 9]));
    expect(Array.from(await make(client(), { fetchImpl: f }).getObject('https://b2/get'))).toEqual([7, 8, 9]);
    expect(f).toHaveBeenCalledWith('https://b2/get', { method: 'GET' });
    await expect(make(client(), { fetchImpl: async () => resp(404) }).getObject('u')).rejects.toEqual(
      new ApiError('P0002'),
    );
    await expect(make(client(), { fetchImpl: async () => resp(500) }).getObject('u')).rejects.toEqual(
      new ApiError('NETWORK'),
    );
    await expect(make(client(), { fetchImpl: async () => resp(403) }).getObject('u')).rejects.toEqual(
      new ApiError('NETWORK'),
    );
    await expect(
      make(client(), {
        fetchImpl: async () => {
          throw new TypeError('Failed to fetch');
        },
      }).getObject('u'),
    ).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('COV-API-60 with no fetchImpl the global fetch is used', async () => {
    const saved = globalThis.fetch;
    const g = jest.fn(async () => resp(200, {}, [1]));
    globalThis.fetch = g as never;
    try {
      expect(Array.from(await make(client()).getObject('https://b2/get'))).toEqual([1]);
      expect(g).toHaveBeenCalledWith('https://b2/get', { method: 'GET' });
    } finally {
      globalThis.fetch = saved;
    }
  });
});
