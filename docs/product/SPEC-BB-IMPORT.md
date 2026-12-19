# SPEC-BB-IMPORT: Hearth's app imports generic code from Building Blocks

Status: scoped Nov 28 (staff-pm). Codes: BBI-1..BBI-9. Tracker: R129. Persona check: not needed (no screen, word or data flow changes; behaviour must stay identical).

## Why
Chase, Nov 26: Hearth is the source of truth, but nothing generic stays in Hearth. Building Blocks (BB, `holroydchase-afk/building-blocks`, main `c48ba63`, MIT) took Hearth's generic code and hardened it. Hearth now deletes its copies and imports the library, so one fix lands once. Anchors: A1 (no visible change), A4 (the white paper can say "shared, tested base").

## Mechanism (proposal)
- `app/package.json`: `"@holroyd/building-blocks": "github:holroydchase-afk/building-blocks#<full sha>"`. Pinned to a sha, bumped on purpose in its own PR. Subpaths `./native`, `./platform`, `./app-kit` ship TS source, so no build step.
- `app/metro.config.js`: nothing extra if the package sits in `node_modules`; check `.web` resolution of `./platform` (the package exports point at `index.ts`, which re-exports `./bytes`, `./storage`...: Metro must still pick `bytes.web.ts`).
- `app/package.json` jest `transformIgnorePatterns`: add `@holroyd/building-blocks` to the allow-list (the pattern is a negative lookahead; TS source must be transformed).
- BB's `dependencies` list `expo`, `react`, `react-native` etc. (same versions as Hearth). They must dedupe, not nest. Peers (async-storage >=2.2.0, expo-crypto, expo-file-system, expo-haptics, expo-secure-store ~58) are already Hearth deps; verify.

## Candidates
Diff counts are changed lines (`diff | grep -c '^[<>]'`), checked by me today. "API" = Hearth call sites compile unchanged.

| Hearth file | BB file | Diff | Risk | PR |
|---|---|---|---|---|
| platform/bytes(.web), kv, storage(.web), haptics | platform/same | 4 to 17 lines: licence AGPL to MIT, readBytes HTTP check, lazy AsyncStorage, haptics try/catch | Low; API identical | PR1 |
| platform/webStorage | platform/webStorage | 27 lines: adds "unsaved" set | Low | PR1 |
| platform/secureSession(.web) | platform/secureSession(.web) | 135 / 50 lines: BB takes a `KV` and key prefix as options instead of importing AsyncStorage/SecureStore and the `hk_` prefix | **Medium: sessions. Key prefix must stay `hk_` and the AsyncStorage key unchanged or every signed-in relative is logged out.** Needs a wrapper in Hearth | PR2 |
| platform/saveToPhone(.web) | same | 45 / 33 lines: BB takes the media library as an argument (`MediaLibraryLike`) | Low; Hearth passes `expo-media-library/legacy` in a 3-line wrapper | PR3 |
| platform/uploadStore(.web), uploadStoreTypes | same | 18 / 141 / 57 lines: generic `UploadStore<Item,P>`; db name, uri scheme, which items kept and the clean check become options | **Medium: web upload bytes. Options must be `hearth.uploads`, `hearth-q:` (HRT-WEB.3) or queued photos vanish** | PR4 |
| ui/format.ts | app-kit/format | licence, `count(n, one, many)` replaces `people()`/`photos()` | Low; Hearth keeps two one-line wrappers `people`, `photos` | PR5 |
| ui/ErrorBoundary | app-kit/ErrorBoundary | `onError` gets only `{name, code}` | Medium: Hearth's `onReport` builds a `ClientErrorReport`; adapter must keep BETA-OPS-1 | later (own spec) |
| ui/{theme,tokens,kit,typing,tabBarSpace} | native/* | tokens 69 vs 312 lines, ten themes, product words as options; kit 595 vs 577 | **High: every screen.** typing and tabBarSpace are the same size, so first | PR6 typing + tabBarSpace; theme, tokens, kit need their own spec (owned by other threads) |
| platform/mediaStore, videoFiles | objectStore, fileFolder, blobUrls | Hearth-only today, BB has generic pieces | Not a swap | not now |

## Order of work (one small PR each, TDD, DEC-48: every `app/**` PR waits for Chase's merge word)
1. **PR1** mechanism plus the identical-API platform files (bytes, kv, storage, haptics, webStorage). Delete the Hearth copies, re-export or import from `@holroyd/building-blocks/platform`. Lockfile, Metro, jest changes live here.
2. **PR2** saveToPhone wrapper (smallest option change).
3. **PR3** format (wrappers keep `people`, `photos`).
4. **PR4** secureSession(.web) with Hearth's options.
5. **PR5** uploadStore(.web) with Hearth's options.
6. **PR6** typing and tabBarSpace. Stop; theme, tokens, kit, ErrorBoundary get their own spec.
Each PR: failing test first (a test that the Hearth module's exports are BB's), all suites 3x, `Agents:` line, TRACKER R129 updated.

## Acceptance criteria
- **BBI-1 (auto)** Given each PR, when `cd app && npm test && npm run typecheck` runs, then the existing Hearth tests pass unchanged (no test edited to fit, except import paths).
- **BBI-2 (auto)** Given the lockfile, when `npm ls react-native react expo` runs in `app/`, then each shows one version and no nested copy under the library.
- **BBI-3 (auto)** Given `build-demo.sh`, when the web export runs, then it builds and `bytes.web`, `storage.web`, `webStorage` resolve (the bundle holds no `expo-file-system` read of the native `bytes`).
- **BBI-4 (auto)** Given `npm run e2e:web` and `e2e:site:public`, when they run on the PR, then they pass.
- **BBI-5 (manual, Chase or a phone)** Given a returning visitor with a saved session and a queued upload from before the PR, when the app opens after PR4 and PR5, then they are still signed in and the queued photo is still there. Fresh visitor: sign-in and a first upload work.
- **BBI-6 (manual)** Given the live demo after PR1, when a fresh and a returning visitor open it, then it looks and behaves as before (checked on a phone, LESSONS rule 8).
- **BBI-7 (auto)** Given BB's repo test that greps `src/` for Hearth words, when a Hearth option (db name `hearth.uploads`, prefix `hk_`) is added, then it lives in Hearth's wrapper, never in BB.
- **BBI-8 (auto)** Given the Hearth pin, when CI runs, then the pinned sha is a full 40-character commit that exists on the public repo.
- **BBI-9 (auto)** Given each PR touching storage, when it merges, then `docs/architecture/` (encryption and keys) keeps its "Last checked" footer true or R129 names the stale section (rule 6).

## Not doing
ErrorState/EmptyState and kit gaps (PhotoTile, Chip, ListRow, SearchField, ScreenHeader, Badge, Row/Stack); the fake backend; parseStored/withTimeout; `/chat`; mediaStore and videoFiles; npm publishing; changing any behaviour, copy or key name; editing BB from a Hearth PR (fixes go to BB first, then bump the pin).

## Biggest risk
Silent loss of sessions or queued uploads (PR4, PR5) if a storage key, key prefix, IndexedDB name or uri scheme changes by one character. Mitigate: pin those as test constants in Hearth before the swap, and do BBI-5 on a returning profile. Next: a second copy of react-native from the library's own `dependencies` (BBI-2); the app would crash at start on a phone while jest stays green, so BBI-6 is a phone check.
