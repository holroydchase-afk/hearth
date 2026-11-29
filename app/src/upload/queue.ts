// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Persistent upload queue (BETA-SHARE-4), now an adapter over Building Blocks' queue (SPEC-BB-UPLOAD, UPL-BB-3).
//
// The state machine (draft, uploading, finalizing, published, retry, restart), saving before every network call,
// grants in memory only, remove-while-running and the saved-copy sweep all live in `@holroyd/building-blocks/upload`.
// This file keeps what is Hearth's: the HearthApi-to-UploadApi port, Hearth's words, the post fields (kept in the job's
// opaque `meta`), the problem log and the code-only error report. Screens keep importing from here.
import {
  UploadQueue as BBUploadQueue,
  backoffMs,
  batchLabel as bbBatchLabel,
  jobLabel as bbJobLabel,
  SEND_CONCURRENCY,
  type Job as BBJob,
  type JobState,
  type Prepared as BBPrepared,
  type UploadApi,
  type UploadGrant as BBGrant,
  type UploadWords,
} from '@holroyd/building-blocks/upload';
import { ApiError, isRetryable, type HearthApi, type UploadItemSpec } from '../api/HearthApi';
import { toApiError } from '../errors/messages';
import { recordProblem } from '../errors/problemLog';
import { errorReport } from '../errors/report';
import type { KV } from '../platform/kv';

export const STORAGE_KEY = 'hearth.uploadQueue.v1';
export { backoffMs, SEND_CONCURRENCY };
export type { JobState };

export interface QueueItem {
  uri: string;
  kind: 'photo' | 'video';
  width?: number;
  height?: number;
  durationMs?: number | null;
  /** BETA-BULK-1: capture time read on the phone (ISO). */ takenAt?: string | null;
}
export interface Prepared {
  spec: UploadItemSpec;
  display: Uint8Array;
  thumb: Uint8Array;
}

/** Hearth's post fields, kept in the job's `meta` (the queue never reads, logs or reports them). */
export interface PostMeta {
  space: string;
  caption: string | null;
  /** CAP-1: the set's optional title; never logged (CAP-R3). */
  title?: string | null;
  circleIds: string[];
  /** BETA-BULK-1: when the post's photos were taken (earliest), read on the phone. Only this date is sent. */
  takenAt?: string | null;
}
export type Job = BBJob<QueueItem, PostMeta>;

export interface EnqueueInput {
  space: string;
  caption: string | null;
  title?: string | null;
  circleIds: string[];
  items: QueueItem[];
}

/** BETA-BULK-4: one bulk pick, already planned into posts (share/bulk.ts planBatch). */
/** CAP-9: one optional title for every post in the batch; captions stay empty. */
export interface EnqueueBatchInput {
  space: string;
  circleIds: string[];
  title?: string | null;
  posts: { takenAt: string | null; items: QueueItem[] }[];
}

const WORDS: Partial<UploadWords> = { noun: { one: 'photo', many: 'photos' } };

/** "Sending 12 of 48 photos…" across the whole batch; "Sent 48 photos" when done. */
export function batchLabel(p: { done: number; total: number }): string {
  return bbBatchLabel(p, WORDS);
}

/** Words the UI shows for a job. */
export function jobLabel(j: Pick<Job, 'state' | 'progress'>): string {
  return bbJobLabel(j, WORDS);
}

export interface QueueDeps {
  api: HearthApi;
  kv: KV;
  userId: string;
  /** Media pipeline: resize, strip, thumbnail. Returns plaintext bytes + the sign-media spec. */
  prepare: (item: QueueItem) => Promise<Prepared>;
  /** A1: defaults to the fastest AES-GCM the runtime has (crypto/aesGcm.ts). */
  encrypt?: (plain: Uint8Array, dek: string) => Uint8Array | Promise<Uint8Array>;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => () => void;
  uuid?: () => string;
  onPublished?: (job: Job) => void;
  /**
   * HRT-WEB.3: where a web job's photo bytes are saved (platform/uploadStore.web.ts). Absent on phones: no change.
   * open() sweeps records no unpublished job points at, then fails any such job whose copy is gone, before the first
   * send. release is called when a job publishes and from remove(), never otherwise.
   */
  store?: {
    has(uri: string): Promise<boolean>;
    release(job: Job): Promise<void> | void;
    sweep(liveUris: string[]): Promise<void>;
  };
}

/**
 * "Not ready" answers (23514) thrown by publish. Before publish was ever sent the queue starts over on one (notReady);
 * once it was sent the answer is ambiguous (the post may be live, UPL-BB-2), so classify sorts it as retryable and the
 * job only repeats publish.
 */
const fromPublish = new WeakSet<object>();

/** HearthApi as the queue's six-call port. */
function portOf(api: HearthApi): UploadApi<PostMeta> {
  return {
    createDraft: ({ clientId, meta, batch }) =>
      api.createPost({
        clientId,
        space: meta.space,
        caption: meta.caption,
        circleIds: meta.circleIds,
        ...(meta.takenAt ? { takenAt: meta.takenAt } : {}),
        ...(meta.title ? { title: meta.title } : {}),
        ...(batch ? { batchId: batch.id, batchSize: batch.size } : {}),
      }),
    deleteDraft: (id) => api.deletePost(id),
    sign: (draftId, specs) => api.signUpload(draftId, specs as UploadItemSpec[]) as Promise<BBGrant>,
    putObject: (url, bytes, headers) => api.putObject(url, bytes, headers),
    finalize: (ids) => api.finalizeMedia(ids),
    publish: async (id) => {
      try {
        await api.publishPost(id);
      } catch (e) {
        if (typeof e === 'object' && e !== null && toApiError(e).code === '23514') fromPublish.add(e);
        throw e;
      }
    },
  };
}

// BB's constructor is private (open() is its only door), so the subclass base is typed by hand. The two enqueue methods
// are left out of the base type because Hearth's take Hearth's inputs; they call BB's through its prototype.
type Base = Omit<BBUploadQueue<QueueItem, PostMeta>, 'enqueue' | 'enqueueBatch'>;
const Base = BBUploadQueue as unknown as new (...args: never[]) => Base;
const bbEnqueue = BBUploadQueue.prototype.enqueue as (
  this: Base,
  i: { meta: PostMeta; items: QueueItem[] },
) => Promise<Job>;
const bbEnqueueBatch = BBUploadQueue.prototype.enqueueBatch as (
  this: Base,
  e: { meta: PostMeta; items: QueueItem[] }[],
) => Promise<string>;

export class UploadQueue extends Base {
  static async open(d: QueueDeps): Promise<UploadQueue> {
    const ref: { q?: BBUploadQueue<QueueItem, PostMeta> } = {};
    const bb = await BBUploadQueue.open<QueueItem, PostMeta>({
      api: portOf(d.api),
      kv: d.kv,
      userId: d.userId,
      storageKey: STORAGE_KEY,
      prepare: d.prepare as (item: QueueItem) => Promise<BBPrepared>,
      ...(d.encrypt ? { encrypt: d.encrypt } : {}),
      ...(d.now ? { now: d.now } : {}),
      ...(d.setTimer ? { setTimer: d.setTimer } : {}),
      ...(d.uuid ? { uuid: d.uuid } : {}),
      ...(d.onPublished ? { onPublished: d.onPublished } : {}),
      ...(d.store ? { store: d.store } : {}),
      classify: (e) => {
        const a = toApiError(e);
        return {
          code: a.code,
          retryable: isRetryable(a) || a.code === 'AUTH' || (typeof e === 'object' && e !== null && fromPublish.has(e)),
        };
      },
      notReady: (e) => toApiError(e).code === '23514',
      onFailure: (f) => {
        const err = toApiError(f.error);
        // DBG-1: Chase's on-device problem log (debug builds only; redacted, caption scrubbed).
        const meta = ref.q?.jobs().find((j) => j.id === f.jobId)?.meta;
        recordProblem(err, `upload: ${f.step}`, { scrub: [meta?.caption ?? null, meta?.title ?? null], ref: f.jobId });
        // MEDIA-3 / BETA-OPS-1: one code-only report (type and code, never the message).
        try {
          d.api.reportClientError(errorReport(err, 'upload')).catch(() => {});
        } catch {
          /* never break the queue */
        }
      },
    });
    ref.q = bb;
    // open() has already started the loop; the subclass only adds Hearth's two enqueue shapes, so swapping the prototype is safe.
    Object.setPrototypeOf(bb, UploadQueue.prototype);
    return bb as unknown as UploadQueue;
  }

  enqueue(input: EnqueueInput): Promise<Job> {
    const meta: PostMeta = {
      space: input.space,
      caption: input.caption?.trim() || null,
      title: input.title?.trim() || null,
      circleIds: [...input.circleIds],
    };
    return bbEnqueue.call(this, { meta, items: input.items });
  }

  /** BETA-BULK-4/6: every post of a bulk pick under one batch id (1 to 100 posts); returns the batch id. */
  async enqueueBatch(input: EnqueueBatchInput): Promise<string> {
    const title = input.title?.trim() || null;
    const entries = input.posts
      .filter((p) => p.items.length > 0)
      .map((p) => ({
        meta: {
          space: input.space,
          caption: null,
          title,
          circleIds: [...input.circleIds],
          takenAt: p.takenAt ?? null,
        } as PostMeta,
        items: p.items,
      }));
    if (entries.length === 0 || entries.length > 100) throw new ApiError('23514', 'a batch is 1 to 100 posts');
    return bbEnqueueBatch.call(this, entries);
  }
}
