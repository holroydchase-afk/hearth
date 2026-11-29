# SPEC-BB-UPLOAD: switch the upload queue to Building Blocks (PR2 of SPEC-BB-IMPORT)

Plan (qa-tdd, Nov 29). Chase, Nov 28: no live users, so no migration shim for old stored queue data.
Why: BB's security review found two bugs in Hearth's queue: UPL-BB-1 remove() of a job mid-upload still publishes it
(create in flight); UPL-BB-2 a lost "published" reply plus a "not ready" retry restarts, so the first post is deleted and
a new one is made. BB's `publishing` flag and `removed` set fix both.

## Adapter shape (`app/src/upload/queue.ts` stays the one Hearth import path)
- `UploadQueue extends` BB `UploadQueue` (from `@holroyd/building-blocks/upload`). `open(d: QueueDeps)` keeps Hearth's
  deps (HearthApi) and calls BB `open` with `storageKey: STORAGE_KEY`, `api` = HearthApi-to-`UploadApi` port
  (createPost to createDraft, deletePost, signUpload to sign, putObject, finalizeMedia to finalize, publishPost to publish),
  `classify` (toApiError + isRetryable), `notReady` (code 23514), `onFailure` (recordProblem + errorReport), `store`.
- Hearth fields `space, caption, title, circleIds, takenAt` move into BB `meta`; the adapter's `enqueue(EnqueueInput)` and
  `enqueueBatch(EnqueueBatchInput)` map to BB `enqueue` / `enqueueBatch(entries)`. `batchProgress`/`activeBatches` stay if BB lacks them.
- Keeps exported names: `UploadQueue, backoffMs, batchLabel, jobLabel, STORAGE_KEY, SEND_CONCURRENCY, QueueItem, Prepared, Job, JobState, QueueDeps, EnqueueInput, EnqueueBatchInput`.

## What moves to BB / what stays
- Moves: state machine, persistence, backoff, restart, grants in memory, remove-while-running, store sweep. The Hearth
  copies of `platform/uploadStore*` go only if BB's `QueueStore` / `queueStoreFrom` cover web byte saving (engineer to confirm; else keep and pass as `store`).
- Stays: HearthApi port mapping, Hearth words if they differ from BB `defaultWords`, problem-log and report wiring,
  `share/bulk.ts` planning, media `prepare`.

## Existing Hearth tests that assert behaviour BB deliberately changes (update, with reason)
- `queue.test.ts:103` reads stored job top-level `caption`: BB keeps it under `meta` (app data is opaque to the queue).
- `queue.test.ts` / `webQueue.test.ts` `photoGone`, `postId`, `Job.space/caption/circleIds`: renamed `itemGone`, `draftId`, `meta.*`.
- Restart tests (`an expired upload grant after a kill restarts cleanly`, finalize-not-ok): same outcome; the 23514
  restart now happens only before publish was sent (BB `firstPublish`), so any test that restarts after a publish is lost must expect a retry of publish instead.
- `webQueue.test.ts` release/sweep expectations: confirm against BB `QueueStore.release(job)` (job shape changes).
- `errorCode` is a string (BB) not `ApiErrorCode`; `jobLabel(job)` takes the BB job.
No test asserting "remove then publish" or "restart after sent publish" exists; the new tests below are additive.

## New tests (`app/src/upload/__tests__/bbSwitch.test.ts`)
- UPL-BB-1 remove mid-send leaves no live post (green today, guard). UPL-BB-1b remove while `createPost` is in flight: red today, the post appears and is published.
- UPL-BB-2 publish ran, answer lost, retry answered 23514: red today (second post created), green after (one createPost, one live post).
- UPL-BB-3 `UploadQueue.open` returns a BB `UploadQueue` and the export names above remain: red until the adapter exists.
