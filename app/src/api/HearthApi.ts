// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
import {
  ApiError as BbApiError,
  isApiError as bbIsApiError,
  isRetryable as bbIsRetryable,
} from '@holroyd/building-blocks/app-kit';
import type {
  ReplyAudience,
  CircleKind,
  CommentMode,
  Person,
  ShareHistory,
  MyProfile,
  ClientErrorReport,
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
  ReactionState,
  ReactionSummary,
  PostViewers,
  Session,
  Space,
  UploadGrant,
  UploadItemSpec,
  ViewGrant,
  TimelineArgs,
  TimelinePost,
  TimelineYear,
  SearchArgs,
  ChatMember,
  ChatRow,
  ChatRowKind,
  ChatSummary,
  ClaimedKeyPackage,
  FamilyDate,
  SaveFamilyDateArgs,
} from './types';

export * from './types';

/** start_family's arguments: the name (1 to 60 after trim) and no sides or exactly two. */
export interface StartFamilyArgs {
  clientId: string;
  name: string;
  sides: [] | [string, string];
}

/**
 * Error codes: the PostgREST codes from API.md, plus a few app-side codes for things
 * that are not database errors (network down, wrong sign-in code, sign-media HTTP statuses).
 */
export type ApiErrorCode =
  | '23514' // rule violated
  | '42501' // not allowed
  | 'P0002' // not found or not visible
  | '22023' // invalid invite or code
  | '23505' // already taken (MSG-5: another phone changed the chat's keys first)
  | '54000' // rate limited
  | 'BAD_OTP' // wrong or old 6-digit sign-in code
  | 'SMS_OFF' // BETA-SMS-6: the server can't send texts now (switched off or the provider failed); offer email
  | 'EXIF' // sign-media 422: metadata not stripped; or the phone couldn't read the photo it made
  // MEDIA-3: the on-phone verifier found a field group the media policy strips (SPEC-MEDIA 1.1)
  | 'META_LOCATION'
  | 'META_DATETIME'
  | 'META_CAMERA'
  | 'META_ORIENTATION'
  | 'META_SOFTWARE'
  | 'META_MAKERNOTE'
  | 'META_XMP'
  | 'META_ICC'
  | 'META_FACES'
  | 'META_OTHER'
  | 'VIDEO_CAP' // sign-media 402
  | 'VIDEO_TOO_LONG' // pipeline: > 60 s
  | 'FAMILY_FULL' // HF001 (0024, BETA-START-12): a family started in the app reached 500 photos or 2 GB
  | 'MISSING' // CAL-17: the life calendar's RPCs only: PGRST202 / 42883, the server has no 0029 yet (the app hides it)
  | 'AUTH' // not signed in / session expired
  | 'NETWORK' // no connection, timeout, 5xx
  | 'UNKNOWN';

/** Hearth's ApiError: the package's error with the code narrowed to Hearth's union (FAKE-BB-2). */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- type-only narrowing of the inherited code; no runtime field
export class ApiError extends BbApiError {
  /** UX-G7: only invite_preview's 22023 sets this (the inviter's name, for "Ask Chase for a new one."). */
  constructor(code: ApiErrorCode, message?: string, inviter?: string) {
    super(code, message, inviter);
  }
  get inviter(): string | undefined {
    return this.detail;
  }
}

// Type-only narrowing of the inherited string code (no runtime field, so Babel needs no 'declare').
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the class above
export interface ApiError {
  readonly code: ApiErrorCode;
}

export const isApiError = (e: unknown): e is ApiError => bbIsApiError(e);

/** Errors worth retrying later (the upload queue keeps waiting on these): the package default, NETWORK, UNKNOWN, 54000. */
export const isRetryable = bbIsRetryable;

/**
 * Mirrors API.md. Every method maps 1:1 to an RPC or a sign-media call, except the auth
 * helpers (Supabase Auth email OTP) and the byte transfer helpers (presigned URLs).
 */
export interface HearthApi {
  // --- auth (Supabase Auth, email or text 6-digit code; no passwords, no magic links) ---
  getSession(): Promise<Session | null>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<Session>;
  /** BETA-SMS (SPEC-SMS-SIGN-IN): a 6-number code by text to a US number in E.164 (+1XXXXXXXXXX). Server can't send: SMS_OFF. */
  sendTextCode(phone: string): Promise<void>;
  /** Same codes as verifyCode (BAD_OTP, 54000, NETWORK). A phone account's session has email ''. */
  verifyTextCode(phone: string, code: string): Promise<Session>;
  signOut(): Promise<void>;

  // --- RPCs ---
  mySpaces(): Promise<Space[]>;
  myCircles(space: string): Promise<Circle[]>;
  getFeed(args: FeedArgs): Promise<FeedPost[]>;
  /** BETA-TIME-2/3 (migration 0010): by date taken; same visibility as getFeed. */
  getTimeline(args: TimelineArgs): Promise<TimelinePost[]>;
  /** BETA-TIME-4 "Jump to year". timeZone = the phone's IANA zone. */
  getTimelineYears(space: string, timeZone?: string): Promise<TimelineYear[]>;
  /** SEARCH-1..14 (0025): find posts you can see by words, sender and capture dates. Never AI. 22023 if nothing to search for. */
  searchPosts(args: SearchArgs): Promise<TimelinePost[]>;
  createPost(args: CreatePostArgs): Promise<string>;
  publishPost(post: string): Promise<void>;
  deletePost(post: string): Promise<void>;
  /** CAP-6..8 (0021): the sender changes the title and caption together; blank means none. Returns the "Edited" time.
   *  Others get 42501, posts you can't see P0002, too long 23514. No notice goes out. */
  editPostWords(post: string, title: string | null, caption: string | null): Promise<string>;
  toggleHeart(post: string): Promise<HeartState>;
  /** REACT-1: the same reaction again takes it back; another switches to it. */
  setReaction(post: string, emoji: Reaction): Promise<ReactionState>;
  /** REACT-2: my reaction and per-kind counts; posts I can't see are left out. */
  reactionSummary(posts: string[]): Promise<ReactionSummary[]>;
  /** WHO-1..3 (0022): who can see each post, by name (never a group's name); posts I can't see are left out. */
  postViewers(posts: string[]): Promise<PostViewers[]>;
  addComment(args: AddCommentArgs): Promise<{ comment_id: string; created_at: string }>;
  getComments(post: string, limit?: number): Promise<CommentRow[]>;
  markSeen(post: string): Promise<void>;
  redeemInvite(code: string): Promise<string>;
  /** Callable signed out (anon). */
  invitePreview(code: string): Promise<InvitePreview>;
  createInvite(args: CreateInviteArgs): Promise<{ code: string; link: string }>;

  // --- sign-media edge function ---
  signUpload(post: string, items: UploadItemSpec[]): Promise<UploadGrant>;
  putObject(url: string, bytes: Uint8Array, headers: Record<string, string>): Promise<void>;
  finalizeMedia(mediaIds: string[]): Promise<FinalizeResult[]>;
  signView(post: string): Promise<ViewGrant>;
  getObject(url: string): Promise<Uint8Array>;

  // --- notifications (AE-2) ---
  registerPushToken(token: string, platform: PushPlatform): Promise<void>;
  setNotificationPrefs(space: string, prefs: NotificationPrefs): Promise<void>;

  // --- who reads replies (BETA-AUD-10, REPLY-11; the AUD-9 group switch is gone in 0011) ---
  setReplyAudience(space: string, choice: ReplyAudience): Promise<void>;
  /** REPLY-11: the names of everyone who will read the caller's reply on this post; null = not found. */
  replyReaders(post: string): Promise<string[] | null>;

  // --- account deletion (BETA-JOIN-7) ---
  requestAccountDeletion(): Promise<void>;

  // --- names (BETA-NOTIFY-7, JOIN-1) ---
  myProfile(): Promise<MyProfile>;
  setMyName(name: string): Promise<void>;

  // --- our own error reports (BETA-OPS-1); callable signed out ---
  reportClientError(r: ClientErrorReport): Promise<void>;

  // --- rename_circle (API.md) ---
  renameCircle(circle: string, name: string): Promise<void>;

  // --- groups v2 (SPEC-GROUPS v2, migration 0013; parents only, relatives get P0002) ---
  /** create_level: a group starts Private, an event Shared on this group's photos. Returns the new id. */
  createLevel(space: string, kind: Exclude<CircleKind, 'everyone'>, name: string): Promise<string>;
  /** set_comment_mode (GRP-9/17). Everyone or an unknown value: 23514. */
  setCommentMode(circle: string, mode: CommentMode): Promise<void>;
  /** place_person (GRP-10): any live group; a share-history choice is required (23514). */
  placePerson(group: string, user: string, history: ShareHistory): Promise<void>;
  /** add_people_from (GRP-11): copies the relatives now in source into target, once (not linked). */
  addPeopleFrom(target: string, source: string, history: ShareHistory): Promise<void>;
  /** The family's people with ids (space_members + profiles under RLS): parents get everyone; a relative only
   *  herself and the parents. Only the Groups screen (parents) calls it. */
  familyPeople(space: string): Promise<Person[]>;
  /** my_features (FLAG-5): the features on for the caller in this family. Default none. */
  myFeatures(space: string): Promise<string[]>;
  /** space_features (HELP-R6): the family's owner turns a feature on or off for the family (RLS: family_settings,
   *  owner only, 42501). Hearth's global switch still wins, so re-read myFeatures after. */
  setFamilyFeature(space: string, feature: string, enabled: boolean): Promise<void>;

  // --- Start a family (0024, SPEC-START-FAMILY, DEC-55) ---
  /** can_start_family: signed in, the server switch on, in no live family, under 3 starts in 24 hours. Boolean only. */
  canStartFamily(): Promise<boolean>;
  /** start_family: the caller becomes Owner of a new family with Everyone, plus two Private groups for Two sides.
   *  Idempotent on clientId. Switch off 42501; already in a family 23505; 3 starts in 24 h 54000; bad name or sides 23514. */
  startFamily(a: StartFamilyArgs): Promise<string>;

  // --- Life calendar (0029, SPEC-LIFE-CALENDAR): month and day only, family-wide. Labels are never logged (CAL-18). ---
  /** list_family_dates: every date in the family, month then day. Not a member: []. */
  familyDates(space: string): Promise<FamilyDate[]>;
  /** set_my_birthday: any member, their own; both null clears it. Bad date 22023, not a member P0002, 200 dates P0001. */
  setMyBirthday(space: string, month: number | null, day: number | null): Promise<void>;
  /** save_family_date: parents only (others P0002); returns the id. Bad date or label 22023. */
  saveFamilyDate(a: SaveFamilyDateArgs): Promise<string>;
  /** delete_family_date: parents any date; anyone their own birthday; otherwise P0002. */
  deleteFamilyDate(id: string): Promise<void>;

  // --- messenger relay (SPEC-MESSENGER, 0015): opaque base64 MLS bytes ---
  chatList(space: string): Promise<ChatSummary[]>;
  chatPublishDevice(signatureKey: string, keyPackages: string[]): Promise<void>;
  chatKeyPackageCount(): Promise<number>;
  chatStart(circle: string): Promise<boolean>;
  chatRoster(circle: string): Promise<ChatMember[]>;
  chatClaim(circle: string, users: string[]): Promise<ClaimedKeyPackage[]>;
  chatSend(circle: string, kind: ChatRowKind, epoch: number, body: string, recipient?: string): Promise<number>;
  chatFetch(circle: string, after: number, limit?: number): Promise<ChatRow[]>;
}
