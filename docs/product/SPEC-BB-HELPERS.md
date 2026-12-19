# SPEC-BB-HELPERS: switch the small helpers to Building Blocks (PR5 of SPEC-BB-IMPORT)

Plan (qa-tdd, Nov 29). Chase, Nov 28: Building Blocks all MIT, no live users, so no shims for old stored data.
BB pin 49c7e14 already has every export below (`/app-kit`, `/platform`). Sources read: BB `src/app-kit`, `src/platform/push.ts`, docs/app-kit/*.md.

## Hearth file to BB export (call per file)
| Hearth file | BB export | Call |
|---|---|---|
| `ui/emailSuggest.ts` | `suggestEmail`, `DEFAULT_EMAIL_DOMAINS` (same 17 domains, same algorithm) | Delete. `EmailCodeFlow` imports BB. |
| `ui/greeting.ts` | `greeting(now, name, words?)` (default words identical) | Delete. `GalleryTop` imports BB. |
| `share/dayPicker.ts` | `dayPicker` functions (identical code; adds nothing Hearth lacks) | Delete. `DaySheet`, `ShareKinds` import BB. |
| `state/dataPrefs.ts` | `createDataPrefs({kv,key})`, `autoplayOn`, `DataPrefs`, `defaultDataPrefs` | Keep as wrapper: `DATA_PREFS_KEY`, `loadDataPrefs(kv)`, `saveDataPrefs(kv,p)` bind the key; the rest re-exported. Keep because kv arrives per call from AppContext and 4 test files pin these names. |
| `share/audienceMemory.ts` | `createLastPicks({kv,keyPrefix})` | Keep as wrapper (`loadLastAudience`/`saveLastAudience`, keyPrefix `hearth.lastAudience.v1`); 7 test files and ShareScreen use these names and pass kv per call. |
| `notify/latency.ts` | `createArrivalLog({kv,keyPrefix,max})`, `timingReport` | Keep as wrapper (keyPrefix `hearth.latency.v1`, title `Hearth notice timing`). `Arrival` becomes `{id, arrived_at}`; `timingReport(arrivals, posts)` still takes `post_id` posts and maps them to `id`. |
| `notify/push.ts` | `createPush({projectId, platformOs, notifications, dataKey:'post_id'})` | Keep as wrapper, same four exports (`registerForPush`, `pushStatus`, `listenForArrivals`, `useNotificationTaps`). `jest.setup.js` mocks this path and 4 tests import it. Hearth keeps `expo-notifications` and `expo-constants` as its own peers and passes them in. |

## Differences, with a call each
- Report line `Posts measured: N` becomes `Measured: N`. Accepted (Chase named it). Updates `latency.test.ts` and `timing.test.tsx`.
- Report goal line `not enough posts yet (need 10)` becomes `not enough samples yet (need 10)`. Accepted, same reason; updates `latency.test.ts`.
- Stored arrivals use `id` not `post_id`. Accepted: no live users, no shim; old entries are simply ignored. Updates the two `timing.test.tsx` seeds.
- BB `timingReport` skips unparseable publish dates and also treats zero samples as "not enough". Accepted: stricter, same results for real data.
- BB push reads `data.post_id` only when `dataKey: 'post_id'` is passed (default is `id`). Test pins it (BBH-8), so a server payload is never silently missed.
- `suggestEmail`, `greeting`, day picker, `autoplayOn`, last picks: no behaviour difference (diffed line by line).

## Risks
- Metro/jest must transform BB's `.ts` (already in `transformIgnorePatterns` since PR1).
- BB default `push` lazily `require`s expo modules; Hearth uses `createPush` with its own imports so the web build and `jest.setup.js` mock are unchanged.
- Privacy: no new network, no new keys; storage keys stay `hearth.*` and carry no ids beyond the user id Hearth already used.
- Docs: `docs/architecture/` unaffected (storage keys and what is stored are unchanged apart from the `id` field name).

## Tests (BBH-n, `app/src/__tests__/bbHelpers.test.ts`)
BBH-1 three files deleted; BBH-2 importers read BB (email, greeting, day picker); BBH-3 dataPrefs re-exports BB's `autoplayOn`/`defaultDataPrefs` and builds on `createDataPrefs`; BBH-4 audienceMemory builds on `createLastPicks`, key unchanged; BBH-5 latency builds on `createArrivalLog`, stores `id`, title kept; BBH-6 report wording; BBH-7 push builds on `createPush`, no direct `expo-notifications` calls; BBH-8 `dataKey` is `post_id`.
