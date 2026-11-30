# SPEC-BB-MEDIA: switch crypto and the media cache to Building Blocks (PR4 of SPEC-BB-IMPORT)

Plan (qa-tdd, Nov 29). BB pin 49c7e14. Chase, Nov 28: BB is all MIT, no live users, so no data-migration shims.
This PR: `crypto/{aesGcm,media}` and `media/{cache,diskCache}`. The pipeline family is PR5 (below) because it renames
`photo` to `image` and `ApiError('EXIF')` to `MediaError`, which reaches the upload queue and the API contract.

## Candidates
| Hearth file | BB export | Verdict |
|---|---|---|
| crypto/aesGcm.ts | /crypto aesGcm (nobleAesGcm, webCryptoAesGcm, pickAesGcm, registerNativeAesGcm) | switch: `export * from` BB |
| crypto/media.ts | /crypto mediaSeal (ENC_SCHEME, CHUNK_SIZE, encryptedSize, encryptMedia, decryptMedia, +Async) | switch: re-export (about 25 importers keep their path) |
| crypto/base64.ts, random.ts | /platform base64, random | switch in PR5 (mechanical; importers are many) |
| media/diskCache.ts | /media-cache keptStore | switch: `MediaStore = KeptStore`, `memoryMediaStore = memoryKeptStore` |
| media/cache.ts | /media-cache MediaCache | switch: adapter class (below) |
| platform/mediaStore(.web), videoFiles(.web) | /platform createFileFolder, createBlobUrls | switch with PR5 (names `hearth-media`, `hearth-video`; accepts regex kept) |
| media/{clean,cleanVideo,pixels,captureDate,preview,pipeline,prepare}.ts | /media same names | PR5 switch via adapters (renames above; `buildUploadSpec` to `buildMediaSpec(p,{sizeOf: encryptedSize})`; `placeholderPoster` injected) |
| media/policy.ts | /media MEDIA_POLICY | PR5: BB default equals Hearth's; Hearth keeps SPEC-MEDIA rules and MEDIA-5 pin test, passes its policy as an option |
| media/expoManipulator.ts, expoPoster.ts | /media/expo | PR5 switch |
| media/pick.ts | /media/expo pickMany/pickSome | PR5 switch, thin Hearth wrapper (QueueItem, Hearth words) |
| media/videoPosterPlaceholder.ts | none (BB ships no bytes) | keep: Hearth asset |

## Adapter shape
- `crypto/aesGcm.ts`, `crypto/media.ts`: one-line re-exports from `@holroyd/building-blocks/crypto`; `base64`/`random` untouched here.
- `media/diskCache.ts`: `export type MediaStore = KeptStore; export const memoryMediaStore = memoryKeptStore`.
- `media/cache.ts`: `MediaCache extends` BB `MediaCache`; constructor takes `HearthApi` (satisfies `MediaSource`) and fills
  `notFound: () => new ApiError('P0002')` and `disk.keyPrefix: 'hearth.mediaKeys.v1'` (keychain entries keep their name; no cost).
  Re-exports `VideoFiles`, `DiskOptions` (without `keyPrefix`). Hearth deps and callers (`AppContext`, screens) unchanged.

## Behaviour differences (call on each; tests BBMED-8..10)
1. `clearDisk()` aborts videos still downloading or being written and drops in-memory grants and decoded items. Adopt: it closes a sign-out privacy gap (a download finishing after sign-out) and the next viewer is re-checked by the server.
2. A grant mime other than `image/*` or `video/*` becomes `application/octet-stream`. Adopt: a bad server value can no longer pick the data: URI type. Hearth only ever sends image/jpeg, image/heic, video/mp4, video/quicktime.
3. `clearVideos()` returns a promise (was void). Adopt: `AppContext` awaits it with `.catch(() => {})` so start-up files are gone before the first video plays.
Also free: a stored key map of the wrong JSON shape starts fresh; a failed video write is removed.

## Existing tests
Unchanged: `cache`, `diskCache`, `videoAbort*`, `mediaDisk`, `videoClear`, viewer/video screen tests, `crypto/*` (they import the Hearth paths).
`videoClear.test.tsx` may need `await` where it reads files after `clearVideos()`; no other test asserts a changed behaviour.

## Wiring
`AppContext.tsx:237` builds `new MediaCache(api, { disk, videoFiles })` as today; line 238 becomes `await media.clearVideos().catch(() => {})`. Sign-out already calls `clearDisk()`.

## Risks
- App duties in BB `docs/product/SPEC-MEDIA-KEYS.md` (one cache per session, keychain `keys`, clearVideos at start-up) already hold in Hearth; no new duty.
- Subclass hides BB's `notFound` option from callers: tests BBMED-6/7 pin ApiError identity and the key name.
- Jest transforms BB (already in `transformIgnorePatterns`); `@noble/ciphers` stays a BB dependency, Hearth's own import goes away (check `app/package.json`, drop if unused).
- The decrypt path moves from Hearth to BB code: the NIST vector and chunk tests run on BB's copy; Hearth's `crypto/__tests__` keep running against the re-export.

## Docs to update (rule 6)
`docs/architecture/` encryption and keys section: code now lives in Building Blocks `/crypto` and `/media-cache`, sign-out aborts in-flight videos, grant mime is sanitised; bump "Last checked". `docs/eng/STACK.md` media/crypto lines (date, vendor BB). TRACKER row, HANDOFF, DECISION-LOG only if Chase makes a call.

## Tests (red, BBMED ids)
`app/src/crypto/__tests__/bbSwitch.test.ts` BBMED-1..3; `app/src/media/__tests__/bbSwitch.test.ts` BBMED-4..10. BBMED-2 interop, 6 and 7 already pass and guard the switch.

---

# PR5: switch the media pipeline family (qa-tdd, Nov 29)

Pin: the installed Building Blocks already has `./media`, `./media/expo` and `./media/testing`; no bump needed here (PR #241 carries any later bump).
Calls (Chase's lead): (1) the wire, database and upload-queue word stays `photo`; (2) Hearth keeps `ApiError`; (3) `encryptedSize` is passed as `sizeOf`; (4) the placeholder poster stays in `videoPosterPlaceholder.ts`; (5) Hearth's MEDIA-5 policy pin test stays.

## Adapter notes
- Identity re-exports (`export { ... } from '@holroyd/building-blocks/media'`): `cleanImage`, `verifyClean`, `cleanVideo`, `verifyVideoClean`, `videoMimeType`, the `pixels` set, the `captureDate` set, `makePreviewBytes`, `MEDIA_POLICY` (same frozen object, deep-equal to the old one: BBMED-12), `fitLongEdge`, `hasExif`, constants.
- Wrapped at the boundary, where the word and the error change: `pipeline.ts` (`processPhoto` = BB `processImage`, `ProcessedPhoto` with `kind: 'photo'`, `buildUploadSpec(p)` = `buildMediaSpec(p, { sizeOf: encryptedSize })` with `kind` mapped to `photo`, `checkVideo`, `processPoster`, `processVideo`) and `prepare.ts` (`prepareItem(item, deps?)` fills Hearth's default deps, injects `placeholderPoster`, maps `spec.kind`). One small `toApiError` maps `MediaError`: `UNREADABLE` and `UNSUPPORTED_POLICY` to `ApiError('EXIF')`, `META_*` and `VIDEO_TOO_LONG` to the same code. The thrown text carries no uri.
- `expoManipulator.ts`, `expoPoster.ts`: re-exports of `/media/expo`. `pick.ts`: `pickPhotos` and `pickBulk` call BB `pickSome({ limit })` and `pickMany({ limit: BULK_PICK_LIMIT, ... })` and map items to `kind: 'photo'`; `pickedDurationMs` is BB's. No `expo-*` import is left outside these three files.
- `src/test/jpeg.ts`, `src/test/mp4.ts`: re-export `@holroyd/building-blocks/media/testing` (importers keep their paths).

## Known knock-on for the engineer
Identity `cleanImage`, `verifyClean`, `cleanVideo` and `grayFromJpeg` now throw `MediaError`, not `ApiError`. Their only app callers are the wrapped pipeline functions (errors mapped there). Direct assertions in `clean.test.ts` (about line 63, `toBeInstanceOf(ApiError)`) and `cleanVideo.test.ts` must relax to the `code` check (same codes `META_*`); that is the one deliberate edit to existing tests. `UNREADABLE` as `EXIF` is only guaranteed at the pipeline boundary.

## Tests (red, `app/src/media/__tests__/bbPipelineSwitch.test.ts`)
| ID | What | Red now? |
|---|---|---|
| BBMED-11 | pure pieces are BB's (identity); files under 25 lines | red |
| BBMED-12 | `MEDIA_POLICY` deep-equal and same frozen object as BB's | red (identity half) |
| BBMED-13 | test builders re-export `/media/testing` | red |
| BBMED-14 | image through `prepareItem`: `spec.kind` `photo`, encrypted sizes | guard (passes now) |
| BBMED-15 | video through `prepareItem`: kind `video`, encrypted sizes, placeholder poster | guard |
| BBMED-16 | `prepareItem(item, deps?)` is an adapter with Hearth defaults | red |
| BBMED-17 | `processPhoto` and `buildUploadSpec` keep `photo`, `exif_stripped`, encrypted sizes | guard |
| BBMED-18 | `ApiError` at the boundary: `EXIF`, `VIDEO_TOO_LONG`, no uri in text | guard |
| BBMED-19 | Expo adapters are `/media/expo` | red |
| BBMED-20 | `pick.ts` thin wrapper over `pickSome`/`pickMany`, no expo import of its own | red |
| BBMED-21 | no `expo-*` import outside the three adapters; seeded logic gone | red |
| BBMED-22 | queue and API keep the word `photo` | guard |

The existing media tests (`clean`, `cleanVideo`, `pixels`, `captureDate`, `preview`, `pipeline`, `policy`, `pick*`, `video*`, `iosExifUpload`) and the upload and queue suites are the regression guard and stay unchanged apart from the knock-on above.
