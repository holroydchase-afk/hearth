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
