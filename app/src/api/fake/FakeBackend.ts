// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// In-memory Hearth backend for tests, the web smoke test and offline demos.
// It enforces the same rules API.md promises: visibility via can_view_post, idempotency on
// p_client_id, author-only fields, the error codes, invite rules and the S10 rate limit.
// It is NOT a security boundary; it exists so the app can be built and tested against the
// contract before the real stack is reachable. The contract tests keep the two honest.
import {
  type FakeRunner,
  CODE_ALPHABET,
  FakeStore,
  createFakeRunner,
  createRateLimiter,
  normalizeCode,
  randomCode,
} from '@holroyd/building-blocks/app-kit';
import { ApiError, type HearthApi, type StartFamilyArgs } from '../HearthApi';
import { JOIN_LINK_BASE } from '../links';
import { usE164 } from '../phone';
import type {
  CircleKind,
  CommentMode,
  Person,
  ReplyAudience,
  ReplyScope,
  ShareHistory,
  ClientErrorReport,
  MyProfile,
  NotificationPrefs,
  PushPlatform,
  AddCommentArgs,
  Circle,
  CommentRow,
  CreateInviteArgs,
  CreatePostArgs,
  FeedArgs,
  FeedPost,
  FinalizeResult,
  HeartState,
  InvitePreview,
  Reaction,
  ReactionCounts,
  ReactionState,
  ReactionSummary,
  PostViewers,
  MediaKind,
  MediaStatus,
  Role,
  Session,
  Space,
  UploadGrant,
  UploadItemSpec,
  ViewGrant,
  TimelineArgs,
  TimelinePost,
  TimelineYear,
  SearchArgs,
  ChatKind,
  ChatMember,
  ChatRow,
  ChatRowKind,
  ChatSummary,
  ClaimedKeyPackage,
  FamilyDate,
  FamilyDateKind,
  SaveFamilyDateArgs,
  PostKind,
  PostEvent,
  PostSaying,
} from '../types';
import { fromBase64, toBase64 } from '../../crypto/base64';
import { randomBytes, uuid } from '../../crypto/random';

export const FAKE_OTP = '123456';
const TTL_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_FAILURES = 10;
const START_WINDOW_MS = 24 * 60 * 60 * 1000;
const START_MAX = 3;
// Lookup accepts any A-Z0-9 (older and test invites use look-alike characters); made codes use CODE_ALPHABET.
const LOOKUP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const limiter = createRateLimiter({ windowMs: RATE_WINDOW_MS, max: RATE_MAX_FAILURES });

interface UserRow {
  id: string;
  email: string;
  name: string;
  nameSet?: boolean;
  phone?: string;
} // nameSet undefined = set; email '' = phone only
interface MemberRow {
  space: string;
  user: string;
  role: Role;
  invited_by: string | null;
}
interface CircleRow {
  id: string;
  space: string;
  name: string;
  created_by: string;
  deleted: boolean;
  kind?: CircleKind;
  comment_mode?: CommentMode;
}
interface PostRow {
  id: string;
  space: string;
  author: string;
  caption: string | null;
  status: 'draft' | 'published';
  deleted: boolean;
  circles: string[];
  client_id: string;
  created_at: string;
  published_at: string | null;
  /** 0010: capture time read on the phone; batch id/size of a bulk pick. */
  taken_at?: string | null;
  batch_id?: string | null;
  batch_size?: number | null;
  /** 0019 (CAP-1): optional title, null when blank. */
  title?: string | null;
  /** 0021 (CAP-6): when the sender last changed the words. */
  words_edited_at?: string | null;
  /** 0034 (SHARE-U): the kind (missing = photos) and an event's or a saying's fields (post_events / post_sayings). */
  kind?: PostKind;
  event?: PostEvent | null;
  saying?: PostSaying | null;
}
interface MediaRow {
  id: string;
  post: string;
  position: number;
  kind: MediaKind;
  mime: string;
  width: number;
  height: number;
  duration_ms: number | null;
  byte_size: number;
  thumb_byte_size: number;
  status: MediaStatus;
  dek: string;
  display_key: string;
  thumb_key: string;
  uploader: string;
}
interface CommentRec {
  id: string;
  post: string;
  author: string;
  body: string;
  created_at: string;
  client_id: string;
  deleted?: boolean;
}
interface InviteRow {
  code: string;
  space: string;
  role: Role;
  circles: string[];
  created_by: string;
  target_email: string | null;
  /** BETA-SMS-8: E.164, only that number may redeem. */
  target_phone?: string | null;
  channel?: 'link' | 'email' | 'sms';
  expires_at: string;
  max_uses: number;
  uses: number;
  revoked: boolean;
  name?: string | null;
  history?: ShareHistory | null;
  /** Server invites.household_means_everyone: only invites made before 0013 (PRIV-G2). */
  householdMeansEveryone?: boolean;
}

interface FamilyDateRow {
  id: string;
  space: string;
  kind: FamilyDateKind;
  label: string | null;
  month: number;
  day: number;
  member: string | null;
  created_by: string;
  created_at: string;
}
const DATE_KINDS: FamilyDateKind[] = ['birthday', 'anniversary', 'other'];
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** 0029 private.check_month_day: a real month and day (Feb 29 allowed). The error never repeats what was sent. */
function checkMonthDay(month: number | null, day: number | null): void {
  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month! < 1 ||
    month! > 12 ||
    day! < 1 ||
    day! > MONTH_DAYS[month! - 1]!
  ) {
    throw new ApiError('22023', 'that date is not on the calendar');
  }
}
const MAX_FAMILY_DATES = 200;

export interface FakeState {
  users: Record<string, UserRow>;
  /** deleted: spaces.deleted_at is set (0024 retires an empty family this way; the purge removes it later). */
  spaces: Record<string, { id: string; name: string; reply_audience?: ReplyAudience; deleted?: boolean }>;
  members: MemberRow[];
  circles: Record<string, CircleRow>;
  /** `at`: when they were added (ISO); fixture rows have none and count as always there. */
  circleMembers: { circle: string; user: string; at?: string; sees_from?: string | null }[];
  posts: Record<string, PostRow>;
  media: Record<string, MediaRow>;
  objects: Record<string, string>; // key -> base64 ciphertext
  /** One reaction per person per post; no emoji means ❤️ (rows from before 0017). */
  hearts: { post: string; user: string; emoji?: string }[];
  comments: Record<string, CommentRec>;
  seen: { post: string; user: string }[];
  pushTokens?: Record<string, { user: string; platform: PushPlatform }>;
  notifyPrefs?: Record<string, NotificationPrefs>;
  clientErrors?: ClientErrorReport[]; // key `${user}:${space}`
  invites: Record<string, InviteRow>;
  failures: Record<string, number[]>;
  appSession: string | null;
  lastTs: number;
  /** FLAG (0013): global switch per feature (Hearth only) and the family add-on, keyed `${space}:${feature}`. */
  featureFlags?: Record<string, boolean>;
  spaceFeatures?: Record<string, boolean>;
  /** 0024 private.started_families: which families came from the app (only these are capped, BETA-START-12). */
  startedFamilies?: { space: string; by: string; client_id: string; at: string }[];
  /** 0024 private.rate_limit_events for action 'start_family': start times (ms) per user; retiring never resets them. */
  startEvents?: Record<string, number[]>;
  /** 0029 life calendar: month and day only, family-wide (CAL-*). */
  familyDates?: FamilyDateRow[];
  /** 0015 messenger relay: opaque base64 MLS bytes only. */
  chat?: {
    devices: Record<string, string>;
    keyPackages: { user: string; kp: string }[];
    groups: string[];
    rows: (ChatRow & { circle: string; recipient: string | null })[];
  };
}

/** 0013: a new circle's comment setting by kind (households stay 'always'). */
const defaultMode = (k: CircleKind | undefined): CommentMode =>
  k === 'household' ? 'always' : k === 'event' ? 'on_group_posts' : 'private';
const MODES: CommentMode[] = ['private', 'on_group_posts', 'always'];
/** private.feature_capability: who may use each feature (parents only to start; the fake's posters are the parents). */
const FEATURE_CAPABILITY: Record<string, 'use_video' | 'post' | 'post_kinds'> = {
  video_posting: 'use_video',
  photo_helpers_duplicates: 'post',
  photo_helpers_screens_blur: 'post',
  // 0034: News, Event and Saying posts; parents only, off by default (a missing row is off)
  post_kinds: 'post_kinds',
};
/** private.feature_default_on (0016): a missing row means off for add-ons, on for off-switches (HELP-R4). */
const FEATURE_DEFAULT_ON = new Set(['photo_helpers_duplicates', 'photo_helpers_screens_blur']);

const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
export const FIXTURE = {
  space: { id: U(0x100), name: 'Mia and Leo' },
  users: {
    chase: { id: U(1), email: 'chase@example.com', name: 'Chase' },
    alex: { id: U(2), email: 'alex@example.com', name: 'Alex' },
    jo: { id: U(3), email: 'jo@example.com', name: 'Grandma Jo' },
    ruth: { id: U(4), email: 'ruth@example.com', name: 'Nana Ruth' },
    earl: { id: U(5), email: 'earl@example.com', name: 'Grandpa Earl' },
    newbie: { id: U(6), email: 'kim@example.com', name: 'Aunt Kim' },
    newbie2: { id: U(7), email: 'tammy@example.com', name: 'Tammy' },
  },
  circles: {
    everyone: { id: U(0x200), name: 'Everyone' },
    dadSide: { id: U(0x201), name: "Grandparents – Dad's side" },
    momSide: { id: U(0x202), name: "Grandparents – Mom's side" },
  },
  invites: { jo: 'GRANDMAJ23', expired: 'EXPRDEXPRD' },
};

/** VIS-11: the rows of backend/tests/vis_oracle/fixtures/seed-N.json (vis_oracle.fixture_json()). */
export interface OracleFixtureRows {
  users: { id: string; name: string }[];
  spaces: { id: string; name: string; deleted: boolean; reply_audience: ReplyAudience }[];
  members: { space: string; user: string; role: Role }[];
  circles: { id: string; space: string; name: string; kind: CircleKind; deleted: boolean }[];
  circle_members: { circle: string; user: string; sees_from: string | null }[];
  posts: {
    id: string;
    space: string;
    author: string;
    status: 'draft' | 'published';
    deleted: boolean;
    published_at: string | null;
    taken_at: string | null;
    title: string | null;
    caption: string | null;
    circles: string[];
    /** 0034: present in fixtures made after the post kinds landed; missing = photos. */
    kind?: PostKind;
  }[];
  comments: { id: string; post: string; author: string; body: string; created_at: string; deleted: boolean }[];
  reactions: { post: string; user: string; emoji: Reaction; created_at: string }[];
  family_dates: {
    id: string;
    space: string;
    kind: FamilyDateKind;
    label: string | null;
    month: number;
    day: number;
    member: string | null;
    created_by: string;
  }[];
}

export interface FixtureOptions {
  /** Grandma Jo already joined (contract + screen tests) or still holds an invite (web smoke test). */
  joIsMember?: boolean;
}

// FakeStore (Building Blocks) holds state, persist, subscribe, changed, now, and the DEMO-1 `ready` and
// DEMO-SAFARI-3 `flush` fields (the demo seeds pictures asynchronously; app calls wait on `ready`).
export class FakeBackend extends FakeStore<FakeState> {
  constructor(state: FakeState, persist?: (s: FakeState) => void) {
    super(state, persist);
  }

  static empty(): FakeState {
    return {
      users: {},
      spaces: {},
      members: [],
      circles: {},
      circleMembers: [],
      posts: {},
      media: {},
      objects: {},
      hearts: [],
      comments: {},
      seen: [],
      invites: {},
      failures: {},
      appSession: null,
      lastTs: 0,
    };
  }

  static withFixture(opts: FixtureOptions = {}, persist?: (s: FakeState) => void): FakeBackend {
    const joIsMember = opts.joIsMember ?? true;
    const s = FakeBackend.empty();
    const F = FIXTURE;
    for (const u of Object.values(F.users)) s.users[u.id] = { ...u };
    s.spaces[F.space.id] = { ...F.space };
    const m = (user: string, role: Role, by: string | null) =>
      s.members.push({ space: F.space.id, user, role, invited_by: by });
    m(F.users.chase.id, 'owner', null);
    m(F.users.alex.id, 'adult', F.users.chase.id);
    m(F.users.ruth.id, 'viewer', F.users.alex.id);
    m(F.users.earl.id, 'viewer', F.users.chase.id);
    if (joIsMember) m(F.users.jo.id, 'viewer', F.users.chase.id);
    for (const c of Object.values(F.circles)) {
      s.circles[c.id] = {
        ...c,
        space: F.space.id,
        created_by: F.users.chase.id,
        deleted: false,
        kind: c.id === F.circles.everyone.id ? 'everyone' : 'group',
      };
    }
    const cm = (circle: string, ...users: string[]) => users.forEach((user) => s.circleMembers.push({ circle, user }));
    cm(
      F.circles.everyone.id,
      F.users.chase.id,
      F.users.alex.id,
      F.users.ruth.id,
      F.users.earl.id,
      ...(joIsMember ? [F.users.jo.id] : []),
    );
    cm(F.circles.dadSide.id, F.users.chase.id, F.users.earl.id, ...(joIsMember ? [F.users.jo.id] : []));
    cm(F.circles.momSide.id, F.users.chase.id, F.users.alex.id, F.users.ruth.id);
    const far = new Date(Date.now() + 30 * 864e5).toISOString();
    s.invites[F.invites.jo] = {
      code: F.invites.jo,
      space: F.space.id,
      role: 'viewer',
      circles: [F.circles.dadSide.id, F.circles.everyone.id],
      created_by: F.users.chase.id,
      target_email: F.users.jo.email,
      expires_at: far,
      max_uses: 1,
      uses: joIsMember ? 1 : 0,
      revoked: false,
    };
    s.invites[F.invites.expired] = {
      code: F.invites.expired,
      space: F.space.id,
      role: 'viewer',
      circles: [F.circles.dadSide.id],
      created_by: F.users.chase.id,
      target_email: null,
      expires_at: new Date(Date.now() - 864e5).toISOString(),
      max_uses: 1,
      uses: 0,
      revoked: false,
    };
    return new FakeBackend(s, persist);
  }

  /** VIS-11: load the server oracle's generated family (backend/tests/vis_oracle/fixtures/seed-N.json) so the Fake
   *  can be held to vis.can_see on the same rows (app/src/api/__tests__/visOracle.test.ts). Test use only. */
  static fromOracleFixture(fx: OracleFixtureRows): FakeBackend {
    const s = FakeBackend.empty();
    for (const u of fx.users) s.users[u.id] = { id: u.id, email: `${u.id}@example.com`, name: u.name };
    for (const sp of fx.spaces) {
      s.spaces[sp.id] = { id: sp.id, name: sp.name, reply_audience: sp.reply_audience, deleted: sp.deleted };
    }
    for (const m of fx.members) s.members.push({ space: m.space, user: m.user, role: m.role, invited_by: null });
    for (const c of fx.circles) {
      s.circles[c.id] = { id: c.id, space: c.space, name: c.name, created_by: '', deleted: c.deleted, kind: c.kind };
    }
    for (const cm of fx.circle_members)
      s.circleMembers.push({ circle: cm.circle, user: cm.user, sees_from: cm.sees_from });
    for (const p of fx.posts) {
      s.posts[p.id] = {
        id: p.id,
        space: p.space,
        author: p.author,
        caption: p.caption,
        status: p.status,
        deleted: p.deleted,
        circles: [...p.circles],
        client_id: p.id,
        created_at: p.published_at ?? '2026-01-01T00:00:00.000Z',
        published_at: p.published_at,
        taken_at: p.taken_at,
        title: p.title,
        kind: p.kind ?? 'photos',
      };
    }
    for (const c of fx.comments) {
      s.comments[c.id] = {
        id: c.id,
        post: c.post,
        author: c.author,
        body: c.body,
        created_at: c.created_at,
        client_id: c.id,
        deleted: c.deleted,
      };
    }
    for (const r of fx.reactions) s.hearts.push({ post: r.post, user: r.user, emoji: r.emoji });
    s.familyDates = fx.family_dates.map((d) => ({
      id: d.id,
      space: d.space,
      kind: d.kind,
      label: d.label,
      month: d.month,
      day: d.day,
      member: d.member,
      created_by: d.created_by,
      created_at: '2026-01-01T00:00:00.000Z',
    }));
    return new FakeBackend(s);
  }

  clientFor(userId: string | null, opts: { trackAppSession?: boolean; latencyMs?: number } = {}): HearthApi {
    return new FakeApi(this, userId, opts);
  }

  // ---------------- helpers ----------------
  member(space: string, user: string | null): MemberRow | undefined {
    return user ? this.state.members.find((m) => m.space === space && m.user === user) : undefined;
  }
  inCircle(circle: string, user: string): boolean {
    return this.state.circleMembers.some((x) => x.circle === circle && x.user === user);
  }
  circleMemberIds(circle: string): string[] {
    return this.state.circleMembers.filter((x) => x.circle === circle).map((x) => x.user);
  }
  /** can_view_post(): author (while a member), or a member of a circle in the audience. */
  canView(user: string | null, p: PostRow | undefined): p is PostRow {
    if (!user || !p || p.deleted) return false;
    if (this.state.spaces[p.space]?.deleted) return false; // VIS-11: nothing in a deleted family
    if (!this.member(p.space, user)) return false;
    if (p.author === user) return true;
    if (p.status !== 'published') return false;
    if (this.isPoster(p.space, user)) return true; // 0011 / SPEC-GROUPS: parents see every published post
    // VIS-11: a share-history cutoff (circle_members.sees_from) hides posts sent before it
    return p.circles.some(
      (c) =>
        !this.state.circles[c]?.deleted &&
        this.state.circleMembers.some(
          (x) =>
            x.circle === c &&
            x.user === user &&
            (!x.sees_from || (!!p.published_at && Date.parse(p.published_at) >= Date.parse(x.sees_from))),
        ),
    );
  }
  visiblePost(user: string | null, post: string): PostRow {
    const p = this.state.posts[post];
    if (!this.canView(user, p)) throw new ApiError('P0002', 'not found');
    return p;
  }
  requireUser(user: string | null): string {
    if (!user) throw new ApiError('42501', 'sign in required');
    return user;
  }
  /** public.can_see_reply (0011) for the flat groups the fake knows: no households or events here, so a
   *  relative's reply reaches the parents and the post's author (unless the family opened replies). */
  canSeeReply(viewer: string, p: PostRow, author: string): boolean {
    if (!this.canView(viewer, p)) return false;
    return (
      author === viewer ||
      p.author === viewer ||
      p.author === author ||
      this.isPoster(p.space, viewer) ||
      this.isPoster(p.space, author) ||
      (this.state.spaces[p.space]?.reply_audience ?? 'parents') === 'everyone'
    );
  }

  replyScope(viewer: string, p: PostRow): ReplyScope {
    if (
      p.author === viewer ||
      this.isPoster(p.space, viewer) ||
      (this.state.spaces[p.space]?.reply_audience ?? 'parents') === 'everyone'
    )
      return 'everyone';
    return 'parents';
  }

  /** reply_readers (0011, REPLY-11): who reads the caller's reply on this post, by name; null = not found. */
  replyReaders(user: string | null, post: string): string[] | null {
    const me = this.requireUser(user);
    const p = this.state.posts[post];
    if (!this.canView(me, p)) return null;
    return this.state.members
      .filter((m) => m.space === p.space && m.user !== me && this.canSeeReply(m.user, p, me))
      .map((m) => this.state.users[m.user]?.name ?? '?')
      .sort();
  }

  setReplyAudience(user: string | null, space: string, choice: ReplyAudience): void {
    const me = this.requireUser(user);
    const m = this.member(space, me);
    if (!m) throw new ApiError('P0002', 'not found');
    if (m.role !== 'owner') throw new ApiError('42501', 'only the owner can change this');
    if (choice !== 'parents' && choice !== 'everyone') throw new ApiError('23514', 'choose parents or everyone');
    this.state.spaces[space]!.reply_audience = choice;
    this.changed();
  }

  // ---- messenger relay (0015): same rules as tests/chat_test.sql, minus the joined-at cutoff ----
  private get chat() {
    return (this.state.chat ??= { devices: {}, keyPackages: [], groups: [], rows: [] });
  }
  /** private.chat_people: the circle's members plus the family's parents; households have no chat. */
  chatPeople(circle: string): string[] {
    const c = this.state.circles[circle];
    if (!c || c.deleted || c.kind === 'household') return [];
    const ids = new Set(this.circleMemberIds(circle).filter((u) => this.member(c.space, u)));
    for (const m of this.state.members) if (m.space === c.space && this.isPoster(c.space, m.user)) ids.add(m.user);
    return [...ids];
  }
  private chatMe(user: string | null, circle: string): string {
    const me = this.requireUser(user);
    if (!this.chatPeople(circle).includes(me)) throw new ApiError('P0002', 'not found');
    return me;
  }
  chatList(user: string | null, space: string): ChatSummary[] {
    const me = this.requireUser(user);
    if (!this.member(space, me)) throw new ApiError('P0002', 'not found');
    const parent = this.isPoster(space, me);
    const order = { everyone: 0, group: 1, event: 2 } as Record<string, number>;
    return Object.values(this.state.circles)
      .filter((c) => c.space === space && this.chatPeople(c.id).includes(me))
      .map((c) => {
        const kind = (c.kind ?? 'group') as ChatKind;
        const others = this.chatPeople(c.id)
          .filter((u) => u !== me)
          .map((u) => this.state.users[u]?.name ?? '?')
          .sort();
        const people =
          others.length === 0
            ? 'Just you'
            : others.length === 1
              ? others[0]!
              : others.length <= 3
                ? `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`
                : `${others[0]}, ${others[1]} and ${others.length - 2} more`;
        const named = parent || kind !== 'group';
        return {
          circle_id: c.id,
          kind,
          title: named ? c.name : people,
          named,
          member_count: this.chatPeople(c.id).length,
        };
      })
      .sort((a, b) => order[a.kind]! - order[b.kind]! || a.title.localeCompare(b.title));
  }
  chatPublishDevice(user: string | null, signatureKey: string, keyPackages: string[]): void {
    const me = this.requireUser(user);
    if (!signatureKey) throw new ApiError('23514', 'signing key must be base64');
    if (keyPackages.length < 1 || keyPackages.length > 50) throw new ApiError('23514', 'publish 1-50 key packages');
    if (this.chat.devices[me] !== signatureKey)
      this.chat.keyPackages = this.chat.keyPackages.filter((k) => k.user !== me);
    this.chat.devices[me] = signatureKey;
    for (const kp of keyPackages) this.chat.keyPackages.push({ user: me, kp });
    this.changed();
  }
  chatKeyPackageCount(user: string | null): number {
    const me = this.requireUser(user);
    return this.chat.keyPackages.filter((k) => k.user === me).length;
  }
  chatStart(user: string | null, circle: string): boolean {
    this.chatMe(user, circle);
    if (this.chat.groups.includes(circle)) return false;
    this.chat.groups.push(circle);
    this.changed();
    return true;
  }
  chatRoster(user: string | null, circle: string): ChatMember[] {
    this.chatMe(user, circle);
    return this.chatPeople(circle)
      .map((u) => ({ user_id: u, name: this.state.users[u]?.name ?? '?', signature_key: this.chat.devices[u] ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  chatClaim(user: string | null, circle: string, users: string[]): ClaimedKeyPackage[] {
    this.chatMe(user, circle);
    const people = this.chatPeople(circle);
    const out: ClaimedKeyPackage[] = [];
    for (const u of new Set(users)) {
      if (!people.includes(u)) continue;
      const i = this.chat.keyPackages.findIndex((k) => k.user === u);
      if (i < 0) continue;
      out.push({ user_id: u, key_package: this.chat.keyPackages[i]!.kp });
      this.chat.keyPackages.splice(i, 1);
    }
    if (out.length) this.changed();
    return out;
  }
  chatSend(
    user: string | null,
    circle: string,
    kind: ChatRowKind,
    epoch: number,
    body: string,
    recipient?: string,
  ): number {
    const me = this.chatMe(user, circle);
    if (!['commit', 'welcome', 'message'].includes(kind)) throw new ApiError('23514', 'bad kind');
    if ((kind === 'welcome') !== !!recipient)
      throw new ApiError('23514', 'a welcome (and only a welcome) names who it is for');
    if (recipient && !this.chatPeople(circle).includes(recipient))
      throw new ApiError('23514', 'that person is not in this group');
    if (!(epoch >= 0) || !/^[A-Za-z0-9+/]+={0,2}$/.test(body) || body.length % 4 !== 0 || body.length > 65536)
      throw new ApiError('23514', 'bad body');
    if (
      kind === 'commit' &&
      this.chat.rows.some((r) => r.circle === circle && r.kind === 'commit' && r.epoch === epoch)
    ) {
      throw new ApiError('23505', 'another phone changed the keys first');
    }
    const id = (this.chat.rows.at(-1)?.id ?? 0) + 1;
    this.chat.rows.push({
      id,
      circle,
      sender_id: me,
      kind,
      epoch,
      body,
      recipient: recipient ?? null,
      created_at: new Date().toISOString(),
    });
    this.changed();
    return id;
  }
  /** 0015 chat_member_since: parents count from the start; others from when they were added to the group (T10). */
  private chatSince(circle: string, me: string): string {
    const c = this.state.circles[circle]!;
    if (this.isPoster(c.space, me)) return '';
    const row = this.state.circleMembers.find((x) => x.circle === circle && x.user === me);
    return row?.at ?? '';
  }
  chatFetch(user: string | null, circle: string, after: number, limit = 200): ChatRow[] {
    const me = this.chatMe(user, circle);
    const since = this.chatSince(circle, me);
    return this.chat.rows
      .filter(
        (r) => r.circle === circle && r.id > after && r.created_at >= since && (!r.recipient || r.recipient === me),
      )
      .slice(0, Math.min(Math.max(limit, 1), 500))
      .map(({ circle: _c, recipient: _r, ...row }) => row);
  }

  isPoster(space: string, user: string): boolean {
    const r = this.member(space, user)?.role;
    return r === 'owner' || r === 'adult';
  }
  rateLimited(key: string): boolean {
    return limiter.limited(this.state.failures, key);
  }
  fail(key: string): never {
    limiter.record(this.state.failures, key);
    this.changed();
    throw new ApiError('22023', 'invalid invite');
  }
  findInvite(code: string): InviteRow | undefined {
    return this.state.invites[normalizeCode(code, LOOKUP_ALPHABET)];
  }
  inviteUsable(inv: InviteRow | undefined): inv is InviteRow {
    return !!inv && !inv.revoked && inv.uses < inv.max_uses && new Date(inv.expires_at).getTime() > Date.now();
  }
  /** Server: private.invite_places. The fake has no households: a relative's invite needs every group live. */
  invitePlaces(inv: InviteRow): boolean {
    return (
      inv.role !== 'viewer' ||
      (inv.circles.length > 0 && inv.circles.every((c) => this.state.circles[c] && !this.state.circles[c]!.deleted))
    );
  }
  signUrl(op: 'get' | 'put', key: string): string {
    return `fake://b2/${encodeURIComponent(key)}?op=${op}&exp=${Date.now() + TTL_MS}`;
  }
  parseUrl(url: string, op: 'get' | 'put'): string {
    const m = /^fake:\/\/b2\/([^?]+)\?op=(get|put)&exp=(\d+)$/.exec(url);
    if (!m || m[2] !== op) throw new ApiError('42501', 'bad signature');
    if (Number(m[3]) < Date.now()) throw new ApiError('42501', 'url expired');
    return decodeURIComponent(m[1]!);
  }

  // ---------------- RPCs (caller = user id or null for anon) ----------------
  mySpaces(user: string | null): Space[] {
    const me = this.requireUser(user);
    return this.state.members
      .filter((m) => m.user === me && !this.state.spaces[m.space]?.deleted)
      .map((m) => ({
        space_id: m.space,
        name: this.state.spaces[m.space]!.name,
        role: m.role,
        inviter_name: m.invited_by ? (this.state.users[m.invited_by]?.name ?? null) : null,
        can_post: m.role === 'owner' || m.role === 'adult',
        reply_audience: this.state.spaces[m.space]!.reply_audience ?? 'parents',
      }));
  }

  myCircles(user: string | null, space: string): Circle[] {
    const me = this.requireUser(user);
    if (!this.isPoster(space, me)) return [];
    return Object.values(this.state.circles)
      .filter((c) => c.space === space && !c.deleted && (c.created_by === me || this.inCircle(c.id, me)))
      .map((c) => {
        const ids = this.circleMemberIds(c.id);
        return {
          circle_id: c.id,
          name: c.name,
          member_count: ids.length,
          member_names: ids.map((i) => this.state.users[i]?.name ?? '?').sort(),
          kind: c.kind ?? 'group',
          parent_ids: [],
          comment_mode: c.comment_mode ?? defaultMode(c.kind),
        };
      });
  }

  /** private.visible_posts (0010): the one visibility check for feed, timeline and years. */
  visiblePosts(me: string, space: string): PostRow[] {
    return Object.values(this.state.posts).filter(
      (p) => p.space === space && p.status === 'published' && this.canView(me, p),
    );
  }

  getFeed(user: string | null, a: FeedArgs): FeedPost[] {
    const me = this.requireUser(user);
    const limit = Math.max(1, Math.min(50, a.limit ?? 20));
    const rows = this.visiblePosts(me, a.space)
      .sort((x, y) =>
        x.published_at! < y.published_at! ? 1 : x.published_at! > y.published_at! ? -1 : x.id < y.id ? 1 : -1,
      )
      .filter(
        (p) =>
          !a.beforeTs ||
          p.published_at! < a.beforeTs ||
          (p.published_at === a.beforeTs && !!a.beforeId && p.id < a.beforeId),
      )
      .slice(0, limit);
    return rows.map((p) => this.feedRow(me, p));
  }

  /** get_timeline (0010): newest taken first; keyset on (sort_at, id). */
  getTimeline(user: string | null, a: TimelineArgs): TimelinePost[] {
    const me = this.requireUser(user);
    const limit = Math.max(1, Math.min(50, a.limit ?? 20));
    const sortAt = (p: PostRow) => p.taken_at ?? p.published_at!;
    const ms = (t: string) => new Date(t).getTime();
    const before = a.beforeAt ? ms(a.beforeAt) : null;
    return this.visiblePosts(me, a.space)
      .sort((x, y) => ms(sortAt(y)) - ms(sortAt(x)) || (x.id < y.id ? 1 : -1))
      .filter(
        (p) =>
          before === null || ms(sortAt(p)) < before || (ms(sortAt(p)) === before && !!a.beforeId && p.id < a.beforeId),
      )
      .slice(0, limit)
      .map((p) => ({ ...this.feedRow(me, p), taken_at: p.taken_at ?? null, sort_at: sortAt(p) }));
  }

  /** search_posts (0025): every word, as a literal, in title + caption + sender's name; same order and keyset as getTimeline. */
  searchPosts(user: string | null, a: SearchArgs): TimelinePost[] {
    const me = this.requireUser(user);
    const q = (a.words ?? '').trim().replace(/\s+/g, ' ');
    if ([...q].length > 100) throw new ApiError('22023', 'search words are 100 characters at most');
    const words = q ? q.toLowerCase().split(' ') : [];
    if (words.length > 8) throw new ApiError('22023', 'search with 8 words at most');
    if (!words.length && !a.author && !a.from && !a.until)
      throw new ApiError('22023', 'type a word, or pick a person or dates');
    const limit = Math.max(1, Math.min(50, a.limit ?? 20));
    const sortAt = (p: PostRow) => p.taken_at ?? p.published_at!;
    const ms = (t: string) => new Date(t).getTime();
    const before = a.beforeAt ? ms(a.beforeAt) : null;
    const hay = (p: PostRow) =>
      `${p.title ?? ''} ${p.caption ?? ''} ${this.state.users[p.author]?.name ?? ''}`.toLowerCase();
    return this.visiblePosts(me, a.space)
      .filter((p) => !p.deleted)
      .filter((p) => !a.author || p.author === a.author)
      .filter((p) => !a.from || ms(sortAt(p)) >= ms(a.from))
      .filter((p) => !a.until || ms(sortAt(p)) < ms(a.until))
      .filter((p) => words.every((w) => hay(p).includes(w)))
      .sort((x, y) => ms(sortAt(y)) - ms(sortAt(x)) || (x.id < y.id ? 1 : -1))
      .filter(
        (p) =>
          before === null || ms(sortAt(p)) < before || (ms(sortAt(p)) === before && !!a.beforeId && p.id < a.beforeId),
      )
      .slice(0, limit)
      .map((p) => ({ ...this.feedRow(me, p), taken_at: p.taken_at ?? null, sort_at: sortAt(p) }));
  }

  /** get_timeline_years (0010): year of sort_at in the phone's zone; ready photos only. */
  getTimelineYears(user: string | null, space: string, timeZone = 'UTC'): TimelineYear[] {
    const me = this.requireUser(user);
    let fmt: Intl.DateTimeFormat;
    try {
      fmt = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric' });
    } catch {
      throw new ApiError('22023', 'unknown time zone');
    }
    const years = new Map<number, { post_count: number; photo_count: number }>();
    for (const p of this.visiblePosts(me, space)) {
      const y = Number(fmt.format(new Date(p.taken_at ?? p.published_at!)));
      const photos = Object.values(this.state.media).filter(
        (m) => m.post === p.id && m.kind === 'photo' && m.status === 'ready',
      ).length;
      const cur = years.get(y) ?? { post_count: 0, photo_count: 0 };
      years.set(y, { post_count: cur.post_count + 1, photo_count: cur.photo_count + photos });
    }
    return [...years.entries()].sort((a, b) => b[0] - a[0]).map(([year, c]) => ({ year, ...c }));
  }

  /** The feed row (get_feed and get_timeline share it, like private.feed_rows). */
  private feedRow(me: string, p: PostRow): FeedPost {
    const mine = p.author === me;
    const reach = new Set(p.circles.flatMap((c) => this.circleMemberIds(c)).filter((u) => u !== p.author));
    const hearts = this.state.hearts.filter((h) => h.post === p.id && this.canSeeReply(me, p, h.user));
    return {
      post_id: p.id,
      author_id: p.author,
      author_name: this.state.users[p.author]?.name ?? '',
      caption: p.caption,
      title: p.title ?? null,
      words_edited_at: p.words_edited_at ?? null,
      published_at: p.published_at!,
      media: Object.values(this.state.media)
        .filter((m) => m.post === p.id)
        .sort((x, y) => x.position - y.position)
        .map((m) => ({
          media_id: m.id,
          kind: m.kind,
          width: m.width,
          height: m.height,
          duration_ms: m.duration_ms,
          status: m.status,
        })),
      heart_count: hearts.length,
      i_hearted: hearts.some((h) => h.user === me),
      comment_count: Object.values(this.state.comments).filter(
        (c) => c.post === p.id && this.canSeeReply(me, p, c.author),
      ).length,
      audience: mine
        ? p.circles.map((c) => ({
            circle_id: c,
            name: this.state.circles[c]!.name,
            member_count: this.circleMemberIds(c).length,
          }))
        : null,
      seen_count: mine ? this.state.seen.filter((s) => s.post === p.id && reach.has(s.user)).length : null,
      reach_count: mine ? reach.size : null,
      reply_scope: this.replyScope(me, p),
      taken_at: p.taken_at ?? null,
      ...this.postEvent(me, p),
      kind: p.kind ?? 'photos',
      event: p.kind === 'event' ? (p.event ?? null) : null,
      saying: p.kind === 'saying' ? (p.saying ?? null) : null,
    };
  }

  /** private.post_event (0013, EVT-1): the first live event on the post's audience, only for a parent or a member
   *  of that event; anyone else gets nulls (they never learn it exists). The fake doesn't model share-history cutoffs. */
  private postEvent(me: string, p: PostRow): { event_id: string | null; event_name: string | null } {
    const e = Object.values(this.state.circles).find(
      (c) =>
        c.kind === 'event' &&
        !c.deleted &&
        p.circles.includes(c.id) &&
        (this.isPoster(p.space, me) || this.inCircle(c.id, me)),
    );
    return { event_id: e?.id ?? null, event_name: e?.name ?? null };
  }

  createPost(user: string | null, a: CreatePostArgs): string {
    const me = this.requireUser(user);
    if ((a.batchId == null) !== (a.batchSize == null)) throw new ApiError('23514', 'batch id and size go together');
    if (a.batchSize != null && (a.batchSize < 1 || a.batchSize > 100))
      throw new ApiError('23514', 'a batch is 1 to 100 posts');
    const fields = this.kindFields(me, a);
    const existing = Object.values(this.state.posts).find((p) => p.author === me && p.client_id === a.clientId);
    if (existing) return existing.id;
    if (!this.member(a.space, me)) throw new ApiError('42501', 'not a member');
    if (!this.isPoster(a.space, me)) throw new ApiError('42501', 'viewers cannot post');
    if (!a.circleIds.length) throw new ApiError('23514', 'at least one circle');
    const title = a.title?.trim() || null;
    if (title && [...title].length > 80) throw new ApiError('23514', 'a title is 80 characters at most');
    if (a.circleIds.some((c) => this.state.circles[c]?.space !== a.space || this.state.circles[c]?.deleted))
      throw new ApiError('23514', 'circle not in space');
    const id = uuid();
    this.state.posts[id] = {
      id,
      space: a.space,
      author: me,
      caption: a.caption?.trim() || null,
      status: 'draft',
      deleted: false,
      circles: [...new Set(a.circleIds)],
      client_id: a.clientId,
      created_at: this.now(),
      published_at: null,
      taken_at: a.takenAt ? new Date(a.takenAt).toISOString() : null,
      batch_id: a.batchId ?? null,
      batch_size: a.batchSize ?? null,
      title,
      ...fields,
    };
    this.changed();
    return id;
  }

  /** create_post's p_kind / p_details rules (0034): 42501 unless a parent with post_kinds on; 23514 for a broken field. */
  private kindFields(me: string, a: CreatePostArgs): Pick<PostRow, 'kind' | 'event' | 'saying'> {
    const kind = a.kind ?? 'photos';
    if (!['photos', 'news', 'event', 'saying'].includes(kind)) throw new ApiError('23514', 'unknown post kind');
    if (kind === 'photos') return { kind };
    if (!this.myFeatures(me, a.space).includes('post_kinds')) throw new ApiError('42501', 'post_kinds_off');
    const blank = (v: unknown) => typeof v !== 'string' || !v.trim();
    if (kind === 'news') {
      if (blank(a.caption)) throw new ApiError('23514', 'news needs words');
      return { kind };
    }
    if (kind === 'event') {
      const e = a.event;
      if (!e || blank(e.what) || [...e.what.trim()].length > 200) throw new ApiError('23514', 'an event needs what');
      const ok =
        typeof e.when === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(e.when) &&
        new Date(`${e.when}T00:00:00Z`).toISOString().slice(0, 10) === e.when;
      if (!ok) throw new ApiError('23514', 'an event needs a real date');
      return { kind, event: { what: e.what.trim(), when: e.when, where: e.where?.trim() || null } };
    }
    const y = a.saying;
    if (!y || blank(y.words) || blank(y.who)) throw new ApiError('23514', 'a saying needs the words and who');
    if (y.age != null && (!Number.isInteger(y.age) || y.age < 0 || y.age > 120))
      throw new ApiError('23514', 'age 0..120');
    return { kind, saying: { words: y.words.trim(), who: y.who.trim(), age: y.age ?? null } };
  }

  authorPost(user: string | null, post: string): PostRow {
    const me = this.requireUser(user);
    const p = this.state.posts[post];
    if (!this.canView(me, p)) throw new ApiError('P0002', 'not found');
    if (p.author !== me) throw new ApiError('42501', 'author only');
    return p;
  }

  publishPost(user: string | null, post: string): void {
    const p = this.authorPost(user, post);
    if (p.status === 'published') return;
    const media = Object.values(this.state.media).filter((m) => m.post === post);
    if ((p.kind ?? 'photos') !== 'photos') {
      // 0034: news, events and sayings publish with no media, while post_kinds is still on for the author
      if (!this.myFeatures(p.author, p.space).includes('post_kinds')) throw new ApiError('42501', 'post_kinds_off');
      if (media.length) throw new ApiError('23514', 'no photos on this kind');
    } else if (!media.length || media.some((m) => m.status !== 'ready')) {
      // Backend 0002: at least one media item, and all of them ready.
      throw new ApiError('23514', 'media not ready');
    }
    p.status = 'published';
    p.published_at = this.now();
    this.changed();
  }

  deletePost(user: string | null, post: string): void {
    const me = this.requireUser(user);
    const p = this.state.posts[post];
    if (p && p.deleted && p.author === me) return; // idempotent
    const row = this.authorPost(me, post);
    row.deleted = true;
    this.changed();
  }

  /** edit_post_words (0021, CAP-6..8): the sender only, while they can still post here; no notice. */
  editPostWords(user: string | null, post: string, title: string | null, caption: string | null): string {
    const me = this.requireUser(user);
    const row = this.authorPost(me, post);
    if (!this.isPoster(row.space, me)) throw new ApiError('42501', 'you can no longer send here');
    const t = title?.trim() || null;
    const c = caption?.trim() || null;
    if (t && [...t].length > 80) throw new ApiError('23514', 'a title is 80 characters at most');
    if (c && [...c].length > 2000) throw new ApiError('23514', 'a caption is 2000 characters at most');
    if (row.kind === 'news' && !c) throw new ApiError('23514', 'news needs words'); // 0034 posts_news_has_words
    row.title = t;
    row.caption = c;
    row.words_edited_at = this.now();
    this.changed();
    return row.words_edited_at;
  }

  toggleHeart(user: string | null, post: string): HeartState {
    const me = this.requireUser(user);
    const p = this.visiblePost(me, post);
    if (p.status !== 'published') throw new ApiError('P0002', 'not found');
    const i = this.state.hearts.findIndex((h) => h.post === post && h.user === me);
    if (i >= 0) this.state.hearts.splice(i, 1);
    else this.state.hearts.push({ post, user: me });
    this.changed();
    return {
      i_hearted: i < 0,
      heart_count: this.state.hearts.filter((h) => h.post === post && this.canSeeReply(me, p, h.user)).length,
    };
  }

  /** REACT-1..4, like set_reaction (0017). */
  setReaction(user: string | null, post: string, emoji: Reaction): ReactionState {
    const me = this.requireUser(user);
    if (!(['❤️', '😂', '👍', '🎉'] as string[]).includes(emoji)) throw new ApiError('22023', 'unknown reaction');
    const p = this.visiblePost(me, post); // HARD-15: like 0017, the author may react to their own unsent post
    if (p.deleted) throw new ApiError('P0002', 'not found');
    const i = this.state.hearts.findIndex((h) => h.post === post && h.user === me);
    const had = i >= 0 ? (this.state.hearts[i]!.emoji ?? '❤️') : null;
    if (had === emoji) this.state.hearts.splice(i, 1);
    else if (had) this.state.hearts[i] = { post, user: me, emoji };
    else this.state.hearts.push({ post, user: me, emoji });
    this.changed();
    const s = this.reactionsOf(me, p);
    return {
      my_reaction: s.my_reaction,
      heart_count: Object.values(s.counts).reduce((a, b) => a + (b ?? 0), 0),
      counts: s.counts,
    };
  }

  reactionSummary(user: string | null, posts: string[]): ReactionSummary[] {
    const me = this.requireUser(user);
    const out: ReactionSummary[] = [];
    for (const id of posts.slice(0, 100)) {
      let p: PostRow;
      try {
        p = this.visiblePost(me, id);
      } catch {
        continue;
      }
      if (!p.deleted) out.push({ post_id: id, ...this.reactionsOf(me, p) });
    }
    return out;
  }

  /** post_viewers (0022, WHO-1..3): the members who can see each post, by name; posts I can't see are left out. */
  postViewers(user: string | null, posts: string[]): PostViewers[] {
    const me = this.requireUser(user);
    const out: PostViewers[] = [];
    for (const id of posts.slice(0, 100)) {
      const p = this.state.posts[id];
      if (!this.canView(me, p)) continue;
      const viewers = this.state.members
        .filter((m) => m.space === p.space && this.canView(m.user, p))
        .map((m) => ({ user_id: m.user, name: this.state.users[m.user]?.name ?? '?' }))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.user_id < b.user_id ? -1 : 1));
      out.push({ post_id: id, viewers });
    }
    return out;
  }

  private reactionsOf(me: string, p: PostRow): { my_reaction: Reaction | null; counts: ReactionCounts } {
    const counts: ReactionCounts = {};
    let mine: Reaction | null = null;
    for (const h of this.state.hearts) {
      if (h.post !== p.id) continue;
      const e = (h.emoji ?? '❤️') as Reaction;
      if (h.user === me) mine = e;
      if (this.canSeeReply(me, p, h.user)) counts[e] = (counts[e] ?? 0) + 1;
    }
    return { my_reaction: mine, counts };
  }

  addComment(user: string | null, a: AddCommentArgs): { comment_id: string; created_at: string } {
    const me = this.requireUser(user);
    const existing = Object.values(this.state.comments).find((c) => c.author === me && c.client_id === a.clientId);
    if (existing) return { comment_id: existing.id, created_at: existing.created_at };
    this.visiblePost(me, a.post);
    const body = a.body.trim();
    if (body.length < 1 || body.length > 500) throw new ApiError('23514', 'comment length');
    const id = uuid();
    const created_at = this.now();
    this.state.comments[id] = { id, post: a.post, author: me, body, created_at, client_id: a.clientId };
    this.changed();
    return { comment_id: id, created_at };
  }

  getComments(user: string | null, post: string, limit = 50): CommentRow[] {
    const me = this.requireUser(user);
    const p = this.visiblePost(me, post); // get_comments raises P0002 like the server (0011)
    return Object.values(this.state.comments)
      .filter((c) => c.post === post && !c.deleted && this.canSeeReply(me, p!, c.author))
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
      .slice(0, Math.min(limit, 200))
      .map((c) => ({
        comment_id: c.id,
        author_id: c.author,
        author_name: this.state.users[c.author]?.name ?? '',
        body: c.body,
        created_at: c.created_at,
      }));
  }

  registerPushToken(user: string | null, token: string, platform: PushPlatform): void {
    const me = this.requireUser(user);
    if (!/^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)) throw new ApiError('23514', 'not an Expo push token');
    if (!['ios', 'android', 'web'].includes(platform)) throw new ApiError('23514', 'unknown platform');
    (this.state.pushTokens ??= {})[token] = { user: me, platform };
    this.changed();
  }

  /** Same as request_account_deletion: out of every space (a sole owner keeps the space), content hidden. */
  requestAccountDeletion(user: string | null): void {
    const me = this.requireUser(user);
    for (const c of Object.values(this.state.comments)) if (c.author === me) delete this.state.comments[c.id];
    this.state.hearts = this.state.hearts.filter((h) => h.user !== me);
    for (const t of Object.keys(this.state.pushTokens ?? {}))
      if (this.state.pushTokens![t]!.user === me) delete this.state.pushTokens![t];
    this.state.members = this.state.members.filter(
      (m) =>
        m.user !== me ||
        (m.role === 'owner' &&
          !this.state.members.some((o) => o.space === m.space && o.role === 'owner' && o.user !== me)),
    );
    this.state.circleMembers = this.state.circleMembers.filter((cm) => cm.user !== me);
    this.changed();
  }

  myProfile(user: string | null): MyProfile {
    const me = this.requireUser(user);
    const u = this.state.users[me]!;
    return { user_id: me, display_name: u.name, name_set: u.nameSet !== false };
  }

  setMyName(user: string | null, name: string): void {
    const me = this.requireUser(user);
    if (!validName(name)) throw new ApiError('23514', 'a name is 1-40 characters, not an email address');
    const u = this.state.users[me]!;
    u.name = name.trim();
    u.nameSet = true;
    this.changed();
  }

  /** Same rules as the SQL: fixed-shape fields only, so no user content can get in. */
  reportClientError(r: ClientErrorReport): void {
    const ok =
      /^[0-9A-Za-z.+-]{1,20}$/.test(r.appVersion) &&
      /^(ios|android|web)( [0-9.]{1,12})?$/.test(r.os) &&
      /^[A-Za-z0-9_/[\]-]{1,40}$/.test(r.screen) &&
      /^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(r.kind) &&
      (r.code === undefined || /^[A-Za-z0-9_]{1,20}$/.test(r.code));
    if (!ok) throw new ApiError('23514', 'error reports take fixed fields only');
    (this.state.clientErrors ??= []).push({ ...r });
    this.changed();
  }

  setNotificationPrefs(user: string | null, space: string, p: NotificationPrefs): void {
    const me = this.requireUser(user);
    if (!this.member(space, me)) throw new ApiError('P0002', 'not found');
    if (typeof p.push !== 'boolean' || !['off', 'daily', 'weekly'].includes(p.emailDigest)) {
      throw new ApiError('23514', 'email choice must be off, daily or weekly');
    }
    (this.state.notifyPrefs ??= {})[`${me}:${space}`] = { push: p.push, emailDigest: p.emailDigest };
    this.changed();
  }

  markSeen(user: string | null, post: string): void {
    const me = this.requireUser(user);
    this.visiblePost(me, post);
    if (!this.state.seen.some((s) => s.post === post && s.user === me)) {
      this.state.seen.push({ post, user: me });
      this.changed();
    }
  }

  invitePreview(user: string | null, code: string): InvitePreview {
    const key = `preview:${user ?? 'anon'}`;
    if (this.rateLimited(key)) throw new ApiError('54000', 'rate limited');
    const inv = this.findInvite(code);
    if (!this.inviteUsable(inv)) this.fail(key);
    // UX-G7: refused like redeem, naming the inviter
    if (!this.invitePlaces(inv)) throw new ApiError('22023', 'invalid invite', this.state.users[inv.created_by]?.name);
    // BETA-SMS-9 (0026): how to sign in, never the target
    const how =
      inv.target_phone || inv.channel === 'sms'
        ? 'phone'
        : inv.target_email || inv.channel === 'email'
          ? 'email'
          : 'either';
    return {
      inviter_name: this.state.users[inv.created_by]?.name ?? '',
      space_name: this.state.spaces[inv.space]!.name,
      sign_in_with: how,
    };
  }

  redeemInvite(user: string | null, code: string): string {
    const me = this.requireUser(user);
    const key = `redeem:${me}`;
    if (this.rateLimited(key)) throw new ApiError('54000', 'rate limited');
    const inv = this.findInvite(code);
    if (!this.inviteUsable(inv)) this.fail(key);
    const email = this.state.users[me]?.email.toLowerCase();
    if (inv.target_email && inv.target_email.toLowerCase() !== email) this.fail(key);
    if (inv.target_phone && this.state.users[me]?.phone !== inv.target_phone) this.fail(key); // BETA-SMS-8
    if (this.member(inv.space, me)) this.fail(key);
    if (!this.invitePlaces(inv)) throw new ApiError('22023', 'invalid invite');
    this.retireEmptyStarted(me, inv.space); // 0024 BETA-START-7
    inv.uses += 1;
    this.state.members.push({ space: inv.space, user: me, role: inv.role, invited_by: inv.created_by });
    const u = this.state.users[me];
    if (u && inv.name && u.nameSet === false) {
      u.name = inv.name;
      u.nameSet = true;
    } // JOIN-1
    // PRIV-G2 / GRP-12: Everyone only if named, or (an invite made before 0013) a household is named
    const places = [...inv.circles];
    const everyone = Object.values(this.state.circles).find(
      (c) => c.space === inv.space && c.kind === 'everyone' && !c.deleted,
    );
    if (everyone && inv.householdMeansEveryone && inv.circles.some((c) => this.state.circles[c]?.kind === 'household'))
      places.push(everyone.id);
    for (const c of places)
      if (!this.inCircle(c, me)) this.state.circleMembers.push({ circle: c, user: me, at: new Date().toISOString() });
    this.changed();
    return inv.space;
  }

  createInvite(user: string | null, a: CreateInviteArgs): { code: string; link: string } {
    const me = this.requireUser(user);
    if (!this.isPoster(a.space, me)) throw new ApiError('42501', 'only posters invite');
    if (a.role !== 'viewer' && this.member(a.space, me)?.role !== 'owner')
      throw new ApiError('42501', 'only owners invite adults');
    if (!a.circleIds.length) throw new ApiError('23514', 'at least one circle');
    if (a.circleIds.some((c) => this.state.circles[c]?.space !== a.space))
      throw new ApiError('23514', 'circle not in space');
    // BETA-AUD-19: a relative's invite says whether they see past photos. GRP-12 (0013): it may name several groups.
    if (a.role === 'viewer' && a.history !== 'all' && a.history !== 'new')
      throw new ApiError('23514', 'choose all or new for past photos');
    if (a.name != null && !validName(a.name))
      throw new ApiError('23514', 'a name is 1-40 characters, not an email address');
    if (
      a.name != null &&
      this.state.members.some(
        (m) => m.space === a.space && this.state.users[m.user]?.name.toLowerCase() === a.name!.trim().toLowerCase(),
      )
    ) {
      throw new ApiError('23514', 'someone in this family already has that name'); // no impersonation, like the SQL
    }
    // BETA-SMS-8 (0026): a phone target is stored as E.164; a non-US number is refused, never echoed
    const phone = a.targetPhone == null ? null : usE164(a.targetPhone);
    if (a.targetPhone != null && !phone) throw new ApiError('23514', 'please use a US mobile number');
    const code = randomCode(10, CODE_ALPHABET);
    const days = Math.min(30, a.ttlDays ?? 30);
    this.state.invites[code] = {
      code,
      space: a.space,
      role: a.role,
      circles: [...a.circleIds],
      created_by: me,
      target_email: a.targetEmail?.toLowerCase() ?? null,
      expires_at: new Date(Date.now() + days * 864e5).toISOString(),
      max_uses: a.maxUses ?? 1,
      uses: 0,
      revoked: false,
      name: a.name?.trim() || null,
      history: a.role === 'viewer' ? (a.history ?? null) : null,
      householdMeansEveryone: false,
      target_phone: phone,
      channel: a.channel ?? 'link',
    };
    this.changed();
    return { code, link: JOIN_LINK_BASE + code };
  }

  renameCircle(user: string | null, circle: string, name: string): void {
    const me = this.requireUser(user);
    const c = this.state.circles[circle];
    if (!c || c.deleted || !this.isPoster(c.space, me)) throw new ApiError('P0002', 'not found');
    const n = name.trim();
    if (n.length < 1 || n.length > 60) throw new ApiError('23514', 'name length');
    if (
      Object.values(this.state.circles).some(
        (o) => o.id !== circle && o.space === c.space && !o.deleted && o.name === n,
      )
    )
      throw new ApiError('23514', 'name taken');
    c.name = n;
    this.changed();
  }

  // ---------------- Start a family (0024, SPEC-START-FAMILY) ----------------
  /** Families the user is in that are live (not retired). */
  liveFamilies(user: string): string[] {
    return this.state.members
      .filter((m) => m.user === user && !this.state.spaces[m.space]?.deleted)
      .map((m) => m.space);
  }
  private recentStarts(user: string): number[] {
    const now = Date.now();
    const list = (this.state.startEvents?.[user] ?? []).filter((t) => now - t < START_WINDOW_MS);
    (this.state.startEvents ??= {})[user] = list;
    return list;
  }

  canStartFamily(user: string | null): boolean {
    if (!user) return false;
    return (
      !!this.state.featureFlags?.start_family_open &&
      this.liveFamilies(user).length === 0 &&
      this.recentStarts(user).length < START_MAX
    );
  }

  /** public.start_family: every refusal is a fixed message, never a name, side, email or id (BETA-START-13). */
  startFamily(user: string | null, clientId: string, name: string, sides: string[]): string {
    if (!user) throw new ApiError('42501', 'not signed in');
    const again = this.state.startedFamilies?.find((f) => f.by === user && f.client_id === clientId);
    if (again) return again.space;
    if (!this.state.featureFlags?.start_family_open) throw new ApiError('42501', 'starting a family is closed');
    if (this.liveFamilies(user).length > 0) throw new ApiError('23505', 'already in a family');
    if (this.recentStarts(user).length >= START_MAX) throw new ApiError('54000', 'too many starts');
    const n = (name ?? '').trim();
    if (n.length < 1 || n.length > 60) throw new ApiError('23514', 'family name must be 1 to 60 characters');
    if (!Array.isArray(sides) || (sides.length !== 0 && sides.length !== 2))
      throw new ApiError('23514', 'sides must be none or two');
    const s = sides.map((x) => (x ?? '').trim());
    // create_level's rules, checked up front so a refusal leaves nothing behind (BETA-START-6)
    if (s.some((x) => x.length < 1 || x.length > 60) || (s.length === 2 && s[0] === s[1]) || s.includes('Everyone')) {
      throw new ApiError('23514', 'side names must be two different names');
    }
    const space = uuid();
    const at = this.now();
    this.state.spaces[space] = { id: space, name: n };
    this.state.members.push({ space, user, role: 'owner', invited_by: null });
    const everyone = uuid();
    this.state.circles[everyone] = {
      id: everyone,
      space,
      name: 'Everyone',
      created_by: user,
      deleted: false,
      kind: 'everyone',
      comment_mode: 'private',
    };
    this.state.circleMembers.push({ circle: everyone, user, at });
    for (const side of s) {
      const id = uuid();
      this.state.circles[id] = {
        id,
        space,
        name: side,
        created_by: user,
        deleted: false,
        kind: 'group',
        comment_mode: defaultMode('group'),
      };
    }
    (this.state.startedFamilies ??= []).push({ space, by: user, client_id: clientId, at });
    this.recentStarts(user).push(Date.now());
    this.changed();
    return space;
  }

  /** 0024 redeem_invite: an empty family the caller started (only member, no posts, drafts included) is retired. */
  private retireEmptyStarted(user: string, invitedTo: string): void {
    for (const f of this.state.startedFamilies ?? []) {
      const sp = this.state.spaces[f.space];
      if (f.by !== user || f.space === invitedTo || !sp || sp.deleted) continue;
      const alone = this.state.members.filter((m) => m.space === f.space).every((m) => m.user === user);
      const noPosts = !Object.values(this.state.posts).some((p) => p.space === f.space);
      if (alone && noPosts && this.member(f.space, user)) sp.deleted = true;
    }
  }

  // ---------------- groups v2 (0013) ----------------
  /** private.managed_circle: live, and in a family the caller is a parent of; else "not found". */
  managedCircle(user: string | null, circle: string): CircleRow {
    const me = this.requireUser(user);
    const c = this.state.circles[circle];
    if (!c || c.deleted || !this.isPoster(c.space, me)) throw new ApiError('P0002', 'not found');
    return c;
  }
  historyChoice(h: unknown): void {
    if (h !== 'all' && h !== 'new') throw new ApiError('23514', 'choose "all" or "new" for past photos');
  }

  createLevel(user: string | null, space: string, kind: string, name: string): string {
    const me = this.requireUser(user);
    if (!this.isPoster(space, me)) throw new ApiError('P0002', 'not found');
    if (kind !== 'group' && kind !== 'household' && kind !== 'event') throw new ApiError('23514', 'kind');
    const n = (name ?? '').trim();
    if (n.length < 1 || n.length > 60) throw new ApiError('23514', 'name length');
    if (Object.values(this.state.circles).some((o) => o.space === space && o.name === n))
      throw new ApiError('23514', 'name taken');
    const id = uuid();
    this.state.circles[id] = {
      id,
      space,
      name: n,
      created_by: me,
      deleted: false,
      kind,
      comment_mode: defaultMode(kind),
    };
    this.changed();
    return id;
  }

  setCommentMode(user: string | null, circle: string, mode: CommentMode): void {
    const c = this.managedCircle(user, circle);
    if (c.kind === 'everyone') throw new ApiError('23514', "Everyone's setting stays Private");
    if (!MODES.includes(mode)) throw new ApiError('23514', 'comment setting');
    c.comment_mode = mode;
    this.changed();
  }

  /** The fake keeps one membership list, so placing a person is adding them (history is checked, not modelled). */
  placePerson(user: string | null, group: string, person: string, history: ShareHistory): void {
    const c = this.managedCircle(user, group);
    this.historyChoice(history);
    if (c.kind === 'everyone') throw new ApiError('23514', 'people join Everyone through an invite');
    if (!this.member(c.space, person)) throw new ApiError('23514', 'not a member of this family');
    if (!this.inCircle(group, person))
      this.state.circleMembers.push({ circle: group, user: person, at: new Date().toISOString() });
    this.changed();
  }

  addPeopleFrom(user: string | null, target: string, source: string, history: ShareHistory): void {
    const t = this.managedCircle(user, target);
    const s = this.managedCircle(user, source);
    this.historyChoice(history);
    if (t.space !== s.space) throw new ApiError('23514', 'both must be in the same family');
    if (t.kind === 'everyone') throw new ApiError('23514', 'people join Everyone through an invite');
    for (const u of this.circleMemberIds(source)) {
      if (this.member(t.space, u)?.role === 'viewer' && !this.inCircle(target, u))
        this.state.circleMembers.push({ circle: target, user: u, at: new Date().toISOString() });
    }
    this.changed();
  }

  /** space_members + profiles under RLS: parents see everyone; others themselves and the parents. */
  familyPeople(user: string | null, space: string): Person[] {
    const me = this.requireUser(user);
    const parent = this.isPoster(space, me);
    return this.state.members
      .filter((m) => m.space === space && (parent || m.user === me || m.role === 'owner' || m.role === 'adult'))
      .filter(() => !!this.member(space, me))
      .map((m) => ({ user_id: m.user, name: this.state.users[m.user]?.name ?? '?', role: m.role }));
  }

  // ---------------- life calendar (0029, CAL-*) ----------------
  private datesIn(space: string): FamilyDateRow[] {
    // CAL-8: a member-linked date goes when that member leaves (the SQL's cascade).
    return (this.state.familyDates ??= []).filter(
      (d) => d.space === space && (!d.member || !!this.member(space, d.member)),
    );
  }
  /** public.can_see_profile, minus the reply branch: yourself, a family shared where either of you is a parent, or a
   *  live group shared. */
  private seesProfile(me: string, them: string): boolean {
    if (me === them) return true;
    const parent = (r?: string) => r === 'owner' || r === 'adult';
    const sharedFamily = this.state.members.some(
      (a) =>
        a.user === me &&
        this.state.members.some((b) => b.space === a.space && b.user === them && (parent(a.role) || parent(b.role))),
    );
    return (
      sharedFamily ||
      this.state.circleMembers.some(
        (a) => a.user === me && !this.state.circles[a.circle]?.deleted && this.inCircle(a.circle, them),
      )
    );
  }
  /** private.may_see_family_date (PRIV-R2): a member's birthday follows who may see that member's name; a date with
   *  no member goes to the family's parents and its Everyone group only. */
  private seesDate(me: string, d: FamilyDateRow): boolean {
    if (this.state.spaces[d.space]?.deleted || !this.member(d.space, me)) return false; // PRIV-R2: live families only
    if (this.isPoster(d.space, me)) return true;
    if (d.member) return this.seesProfile(me, d.member);
    return Object.values(this.state.circles).some(
      (c) => c.space === d.space && c.kind === 'everyone' && !c.deleted && this.inCircle(c.id, me),
    );
  }
  private roomForDate(space: string): void {
    if (this.datesIn(space).length >= MAX_FAMILY_DATES)
      throw new ApiError('UNKNOWN', 'this family already has 200 dates');
  }

  /** list_family_dates: every date in the family the caller may see (PRIV-R2), month then day, ties by id. */
  familyDates(user: string | null, space: string): FamilyDate[] {
    const me = this.requireUser(user);
    if (!this.member(space, me)) return [];
    return this.datesIn(space)
      .filter((d) => this.seesDate(me, d))
      .sort((a, b) => a.month - b.month || a.day - b.day || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((d) => ({
        id: d.id,
        kind: d.kind,
        label: d.label,
        month: d.month,
        day: d.day,
        member_id: d.member,
        member_name: d.member ? (this.state.users[d.member]?.name ?? null) : null,
      }));
  }

  /** set_my_birthday: any member, their own; both null clears. */
  setMyBirthday(user: string | null, space: string, month: number | null, day: number | null): void {
    const me = this.requireUser(user);
    if (!this.member(space, me)) throw new ApiError('P0002', 'not found');
    const rows = (this.state.familyDates ??= []);
    const mine = rows.find((d) => d.space === space && d.member === me);
    if (month === null && day === null) {
      if (mine) this.state.familyDates = rows.filter((d) => d !== mine);
    } else {
      checkMonthDay(month, day);
      if (mine) Object.assign(mine, { month, day });
      else {
        this.roomForDate(space);
        rows.push({
          id: uuid(),
          space,
          kind: 'birthday',
          label: null,
          month: month!,
          day: day!,
          member: me,
          created_by: me,
          created_at: this.now(),
        });
      }
    }
    this.changed();
  }

  /** save_family_date: parents only; id null adds; a member's birthday is one per member per family. */
  saveFamilyDate(user: string | null, a: SaveFamilyDateArgs): string {
    const me = this.requireUser(user);
    if (!this.isPoster(a.space, me)) throw new ApiError('P0002', 'not found');
    const rows = (this.state.familyDates ??= []);
    const existing = a.id ? rows.find((d) => d.id === a.id && d.space === a.space) : undefined;
    if (a.id && !existing) throw new ApiError('P0002', 'not found');
    if (a.memberId && !this.member(a.space, a.memberId)) throw new ApiError('P0002', 'not found');
    if (!DATE_KINDS.includes(a.kind)) throw new ApiError('22023', 'pick a kind');
    let label = a.label?.trim() || null;
    if (a.memberId) {
      if (a.kind !== 'birthday') throw new ApiError('22023', 'only a birthday belongs to a member');
      label = null;
    } else if (!label || label.length > 60) throw new ApiError('22023', 'a name of 1 to 60 letters');
    checkMonthDay(a.month, a.day);
    const target =
      existing ?? (a.memberId ? rows.find((d) => d.space === a.space && d.member === a.memberId) : undefined);
    if (target) {
      Object.assign(target, { kind: a.kind, label, month: a.month, day: a.day, member: a.memberId });
      this.changed();
      return target.id;
    }
    this.roomForDate(a.space);
    const id = uuid();
    rows.push({
      id,
      space: a.space,
      kind: a.kind,
      label,
      month: a.month,
      day: a.day,
      member: a.memberId,
      created_by: me,
      created_at: this.now(),
    });
    this.changed();
    return id;
  }

  /** delete_family_date: parents any date; anyone their own birthday; otherwise "not found". */
  deleteFamilyDate(user: string | null, id: string): void {
    const me = this.requireUser(user);
    const rows = (this.state.familyDates ??= []);
    const d = rows.find((x) => x.id === id);
    if (!d || !this.seesDate(me, d) || !(this.isPoster(d.space, me) || d.member === me))
      throw new ApiError('P0002', 'not found');
    this.state.familyDates = rows.filter((x) => x !== d);
    this.changed();
  }

  /** private.feature_on for each known feature: global switch AND family switch AND can(capability); a missing row is the default. */
  myFeatures(user: string | null, space: string): string[] {
    const me = this.requireUser(user);
    return Object.keys(FEATURE_CAPABILITY)
      .filter((f) => {
        const def = FEATURE_DEFAULT_ON.has(f);
        return (
          (this.state.featureFlags?.[f] ?? def) &&
          (this.state.spaceFeatures?.[`${space}:${f}`] ?? def) &&
          this.isPoster(space, me)
        );
      })
      .sort();
  }

  /** space_features writes (0013 RLS): the owner only (can(space, 'family_settings')); anyone else gets 42501. */
  setFamilyFeature(user: string | null, space: string, feature: string, enabled: boolean): void {
    const me = this.requireUser(user);
    if (this.member(space, me)?.role !== 'owner')
      throw new ApiError('42501', 'new row violates row-level security policy');
    this.state.spaceFeatures = { ...this.state.spaceFeatures, [`${space}:${feature}`]: enabled };
    this.changed();
  }

  // ---------------- sign-media ----------------
  signUpload(user: string | null, post: string, items: UploadItemSpec[]): UploadGrant {
    const me = this.requireUser(user);
    if (!Array.isArray(items) || items.length < 1 || items.length > 20) throw new ApiError('23514', 'items 1..20');
    if (items.some((i) => i?.exif_stripped !== true)) throw new ApiError('EXIF', 'exif_not_stripped');
    const p = this.authorPost(me, post);
    // 0034: no media on a news, event or saying post (the media_items trigger)
    if ((p.kind ?? 'photos') !== 'photos') throw new ApiError('23514', 'a news, event or saying post has no photos');
    const base = Object.values(this.state.media).filter((m) => m.post === post).length;
    const out = items.map((it, idx) => {
      const id = uuid();
      const dek = toBase64(randomBytes(32));
      const prefix = `s/${p.space}/p/${p.id}/m/${id}`;
      this.state.media[id] = {
        id,
        post,
        position: base + idx,
        kind: it.kind,
        mime: it.mime_type,
        width: it.width,
        height: it.height,
        duration_ms: it.duration_ms ?? null,
        byte_size: it.byte_size,
        thumb_byte_size: it.thumb_byte_size,
        status: 'pending',
        dek,
        display_key: `${prefix}/display`,
        thumb_key: `${prefix}/thumb`,
        uploader: me,
      };
      return {
        media_id: id,
        item_index: idx,
        dek,
        enc_scheme: 'aes-256-gcm-chunked-v1',
        display_put_url: this.signUrl('put', `${prefix}/display`),
        thumb_put_url: this.signUrl('put', `${prefix}/thumb`),
        required_headers: { 'content-type': 'application/octet-stream' },
      };
    });
    this.changed();
    return { post_id: post, expires_in: TTL_MS / 1000, items: out };
  }

  putObject(url: string, bytes: Uint8Array, headers: Record<string, string>): void {
    const key = this.parseUrl(url, 'put');
    if (headers['content-type'] !== 'application/octet-stream') throw new ApiError('42501', 'signed header mismatch');
    this.state.objects[key] = toBase64(bytes);
    this.changed();
  }

  finalizeMedia(user: string | null, ids: string[]): FinalizeResult[] {
    const me = this.requireUser(user);
    const out: FinalizeResult[] = [];
    for (const id of ids) {
      const m = this.state.media[id];
      if (!m || m.uploader !== me || m.status !== 'pending') continue;
      const d = this.state.objects[m.display_key];
      const t = this.state.objects[m.thumb_key];
      const ok = !!d && !!t && fromBase64(d).length === m.byte_size && fromBase64(t).length === m.thumb_byte_size;
      m.status = ok ? 'ready' : 'failed';
      out.push({ media_id: id, ok });
    }
    this.changed();
    return out;
  }

  signView(user: string | null, post: string): ViewGrant {
    const me = this.requireUser(user);
    this.visiblePost(me, post);
    const items = Object.values(this.state.media)
      .filter((m) => m.post === post && m.status === 'ready')
      .sort((a, b) => a.position - b.position)
      .map((m) => ({
        id: m.id,
        position: m.position,
        kind: m.kind,
        mime_type: m.mime,
        width: m.width,
        height: m.height,
        duration_ms: m.duration_ms,
        byte_size: m.byte_size,
        enc_scheme: 'aes-256-gcm-chunked-v1',
        dek: m.dek,
        display_url: this.signUrl('get', m.display_key),
        thumb_url: this.signUrl('get', m.thumb_key),
      }));
    return { post_id: post, expires_in: TTL_MS / 1000, items };
  }

  getObject(url: string): Uint8Array {
    const key = this.parseUrl(url, 'get');
    const b = this.state.objects[key];
    if (!b) throw new ApiError('P0002', 'no object');
    return fromBase64(b);
  }

  // ---------------- auth ----------------
  userByEmail(email: string): UserRow {
    const e = email.trim().toLowerCase();
    let u = Object.values(this.state.users).find((x) => x.email === e);
    if (!u) {
      const id = uuid();
      const local = e.split('@')[0] ?? e;
      u = { id, email: e, name: local, nameSet: false }; // like the SQL trigger: email prefix, not set
      this.state.users[id] = u;
      this.changed();
    }
    return u;
  }

  /** BETA-SMS: a text sign-in's account, by its E.164 number. Like 0026's trigger: no email, never the number as a name. */
  userByPhone(phone: string): UserRow {
    let u = Object.values(this.state.users).find((x) => x.phone === phone);
    if (!u) {
      const id = uuid();
      u = { id, email: '', phone, name: 'Member', nameSet: false };
      this.state.users[id] = u;
      this.changed();
    }
    return u;
  }
}

/** Same rule as private.valid_name (migration 0007). */
const validName = (n: string) => {
  const t = n.trim();
  return t.length >= 1 && t.length <= 40 && !/[@<>\r\n\t]/.test(t);
};

/** HearthApi bound to one caller. All results are copies, like a real network call. */
export class FakeApi implements HearthApi {
  private ownUser: string | null;
  private readonly runner: FakeRunner;
  constructor(
    private be: FakeBackend,
    userId: string | null,
    private opts: { trackAppSession?: boolean; latencyMs?: number } = {},
  ) {
    this.ownUser = userId;
    this.runner = createFakeRunner(be, { latencyMs: opts.latencyMs });
  }

  /** The app-mode client follows the persisted session; test clients keep their own. */
  private get userId(): string | null {
    return this.opts.trackAppSession ? this.be.state.appSession : this.ownUser;
  }
  private set userId(v: string | null) {
    if (this.opts.trackAppSession) this.be.state.appSession = v;
    else this.ownUser = v;
  }

  private run<T>(f: () => T): Promise<T> {
    return this.runner.run(f);
  }

  async getSession(): Promise<Session | null> {
    return this.run(() => {
      const u = this.userId ? this.be.state.users[this.userId] : undefined;
      return u ? { userId: u.id, email: u.email, ...(u.phone ? { phone: u.phone } : {}) } : null;
    });
  }
  sendCode(email: string): Promise<void> {
    return this.run(() => {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) throw new ApiError('23514', 'bad email');
    });
  }
  verifyCode(email: string, code: string): Promise<Session> {
    return this.run(() => {
      if (code.trim() !== FAKE_OTP) throw new ApiError('BAD_OTP');
      const u = this.be.userByEmail(email);
      this.userId = u.id;
      if (this.opts.trackAppSession) {
        this.be.state.appSession = u.id;
        this.be.changed();
      }
      return { userId: u.id, email: u.email };
    });
  }
  sendTextCode(phone: string): Promise<void> {
    return this.run(() => {
      if (usE164(phone) !== phone) throw new ApiError('23514', 'not a US number');
    });
  }
  verifyTextCode(phone: string, code: string): Promise<Session> {
    return this.run(() => {
      if (code.trim() !== FAKE_OTP) throw new ApiError('BAD_OTP');
      const e164 = usE164(phone);
      if (!e164) throw new ApiError('BAD_OTP');
      const u = this.be.userByPhone(e164);
      this.userId = u.id;
      if (this.opts.trackAppSession) {
        this.be.state.appSession = u.id;
        this.be.changed();
      }
      return { userId: u.id, email: '', phone: e164 };
    });
  }
  signOut(): Promise<void> {
    return this.run(() => {
      this.userId = null;
      if (this.opts.trackAppSession) {
        this.be.state.appSession = null;
        this.be.changed();
      }
    });
  }

  mySpaces = () => this.run(() => this.be.mySpaces(this.userId));
  myCircles = (space: string) => this.run(() => this.be.myCircles(this.userId, space));
  getFeed = (a: FeedArgs) => this.run(() => this.be.getFeed(this.userId, a));
  getTimeline = (a: TimelineArgs) => this.run(() => this.be.getTimeline(this.userId, a));
  getTimelineYears = (space: string, tz?: string) => this.run(() => this.be.getTimelineYears(this.userId, space, tz));
  searchPosts = (a: SearchArgs) => this.run(() => this.be.searchPosts(this.userId, a));
  createPost = (a: CreatePostArgs) => this.run(() => this.be.createPost(this.userId, a));
  publishPost = (p: string) => this.run(() => this.be.publishPost(this.userId, p));
  deletePost = (p: string) => this.run(() => this.be.deletePost(this.userId, p));
  editPostWords = (p: string, title: string | null, caption: string | null) =>
    this.run(() => this.be.editPostWords(this.userId, p, title, caption));
  toggleHeart = (p: string) => this.run(() => this.be.toggleHeart(this.userId, p));
  setReaction = (p: string, emoji: Reaction) => this.run(() => this.be.setReaction(this.userId, p, emoji));
  reactionSummary = (posts: string[]) => this.run(() => this.be.reactionSummary(this.userId, posts));
  postViewers = (posts: string[]) => this.run(() => this.be.postViewers(this.userId, posts));
  addComment = (a: AddCommentArgs) => this.run(() => this.be.addComment(this.userId, a));
  getComments = (p: string, limit?: number) => this.run(() => this.be.getComments(this.userId, p, limit));
  markSeen = (p: string) => this.run(() => this.be.markSeen(this.userId, p));
  registerPushToken = (t: string, platform: PushPlatform) =>
    this.run(() => this.be.registerPushToken(this.userId, t, platform));
  reportClientError = (r: ClientErrorReport) => this.run(() => this.be.reportClientError(r));
  replyReaders = (p: string) => this.run(() => this.be.replyReaders(this.userId, p));
  setReplyAudience = (s: string, choice: ReplyAudience) =>
    this.run(() => this.be.setReplyAudience(this.userId, s, choice));
  requestAccountDeletion = () => this.run(() => this.be.requestAccountDeletion(this.userId));
  myProfile = () => this.run(() => this.be.myProfile(this.userId));
  setMyName = (n: string) => this.run(() => this.be.setMyName(this.userId, n));
  setNotificationPrefs = (space: string, p: NotificationPrefs) =>
    this.run(() => this.be.setNotificationPrefs(this.userId, space, p));
  redeemInvite = (c: string) => this.run(() => this.be.redeemInvite(this.userId, c));
  invitePreview = (c: string) => this.run(() => this.be.invitePreview(this.userId, c));
  createInvite = (a: CreateInviteArgs) => this.run(() => this.be.createInvite(this.userId, a));
  signUpload = (p: string, items: UploadItemSpec[]) => this.run(() => this.be.signUpload(this.userId, p, items));
  putObject = (url: string, bytes: Uint8Array, headers: Record<string, string>) =>
    this.run(() => this.be.putObject(url, bytes, headers));
  finalizeMedia = (ids: string[]) => this.run(() => this.be.finalizeMedia(this.userId, ids));
  signView = (p: string) => this.run(() => this.be.signView(this.userId, p));
  getObject = (url: string) => this.runner.runRaw(() => this.be.getObject(url).slice());
  renameCircle = (c: string, name: string) => this.run(() => this.be.renameCircle(this.userId, c, name));
  createLevel = (space: string, kind: Exclude<CircleKind, 'everyone'>, name: string) =>
    this.run(() => this.be.createLevel(this.userId, space, kind, name));
  setCommentMode = (c: string, mode: CommentMode) => this.run(() => this.be.setCommentMode(this.userId, c, mode));
  placePerson = (g: string, u: string, h: ShareHistory) => this.run(() => this.be.placePerson(this.userId, g, u, h));
  addPeopleFrom = (t: string, f: string, h: ShareHistory) =>
    this.run(() => this.be.addPeopleFrom(this.userId, t, f, h));
  familyPeople = (space: string) => this.run(() => this.be.familyPeople(this.userId, space));
  myFeatures = (space: string) => this.run(() => this.be.myFeatures(this.userId, space));
  canStartFamily = () => this.run(() => this.be.canStartFamily(this.userId));
  familyDates = (space: string) => this.run(() => this.be.familyDates(this.userId, space));
  setMyBirthday = (space: string, month: number | null, day: number | null) =>
    this.run(() => this.be.setMyBirthday(this.userId, space, month, day));
  saveFamilyDate = (a: SaveFamilyDateArgs) => this.run(() => this.be.saveFamilyDate(this.userId, a));
  deleteFamilyDate = (id: string) => this.run(() => this.be.deleteFamilyDate(this.userId, id));
  startFamily = (a: StartFamilyArgs) => this.run(() => this.be.startFamily(this.userId, a.clientId, a.name, a.sides));
  setFamilyFeature = (space: string, feature: string, enabled: boolean) =>
    this.run(() => this.be.setFamilyFeature(this.userId, space, feature, enabled));
  chatList = (space: string) => this.run(() => this.be.chatList(this.userId, space));
  chatPublishDevice = (k: string, kps: string[]) => this.run(() => this.be.chatPublishDevice(this.userId, k, kps));
  chatKeyPackageCount = () => this.run(() => this.be.chatKeyPackageCount(this.userId));
  chatStart = (c: string) => this.run(() => this.be.chatStart(this.userId, c));
  chatRoster = (c: string) => this.run(() => this.be.chatRoster(this.userId, c));
  chatClaim = (c: string, users: string[]) => this.run(() => this.be.chatClaim(this.userId, c, users));
  chatSend = (c: string, kind: ChatRowKind, epoch: number, body: string, recipient?: string) =>
    this.run(() => this.be.chatSend(this.userId, c, kind, epoch, body, recipient));
  chatFetch = (c: string, after: number, limit?: number) =>
    this.run(() => this.be.chatFetch(this.userId, c, after, limit));
}
