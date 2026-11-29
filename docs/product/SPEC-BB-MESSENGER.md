# SPEC-BB-MESSENGER: Hearth's messenger runs on Building Blocks' /messenger

Status: scoped Nov 29 (qa-tdd plan). Codes: BBM-1..BBM-6. Tracker: R129 (later PR). Persona check: not needed (no screen, word or data flow changes). Anchors: A1 (no visible change), A3 (relay still ours, still US), A4 ("shared, tested engine").

## Why
Chase, Nov 28: Building Blocks (BB) is all MIT and anything from Hearth may move in full. BB `/messenger` (PRs #21, #32, pin `49c7e14`) already holds the engine, crypto, relay SQL and tests. Hearth drops its copy and imports `@holroyd/building-blocks/messenger`. No live users, so no data-migration shims.

## What I compared (today)
- Engine and crypto: identical to Hearth's `packages/messenger/src` apart from names (`Line` is `MessengerLine`, `View` is `MessengerView`), the base64 import (BB takes it from `/platform`) and comments.
- Relay SQL and `test.sql`: identical but for the licence line and 8 comment lines. BB owns it.
- BB `MessengerOptions.keyPrefix` defaults to `'chat'`, so Hearth keeps `chat.identity.<user>` and `chat.group.<user>.<circle>` with no option.

## API mapping
| Hearth now (`@holroyd/messenger`) | BB `/messenger` |
|---|---|
| `Messenger`, `memoryStore`, `MessengerOptions` | same names |
| `messengerCiphersuite`, `MESSENGER_SUITE`, `RandomBytes` | same names |
| `EpochConflict`, `Relay`, `RelayRow`, `Roster`, `RosterMember`, `Store`, `ClaimedKeyPackage` | same names |
| `Line`, `View` | `MessengerLine`, `MessengerView` (client.ts already aliases them as `ChatLine`, `ChatView`) |
| `toBase64`, `fromBase64` | not exported; Hearth uses `app/src/crypto/base64` (no importer outside the package) |

## Deletes
- `packages/messenger/` whole (src, tests, README, LICENSE, relay SQL). Its 6 engine tests live on in BB (7 there).
- `app/package.json`: the `@holroyd/messenger` file dependency and jest `roots` entry `../packages/messenger`; lockfile entries.
- `app/metro.config.js`: the `watchFolders` line and its comment.
- `scripts/check-spdx.sh` roots, `scripts/tests/check_spdx_test.sh` LIC-2 text, `.github/dependabot.yml` block; `app/package.json` keeps `ts-mls` and `@noble/*` pins (BB needs them to dedupe).
- Backend: `backend/tests/run.sh` and `run_supabase.sh` run BB's `test.sql` from `app/node_modules/@holroyd/building-blocks/src/messenger/relay/test.sql` (needs `npm ci` first; CI already does it).

## Stays
- `app/src/messenger/` (client.ts, mlsCrypto.ts, newMessages.ts): the adapter (relay and roster over migration 0015's RPCs, sign-out stop, Hearth names). Only the import lines change.
- **Migration 0015 stays.** It is Hearth's own `chat_*` tables and rules (circle members plus parents, event chats), already applied on the hosted project. BB's template (`messenger_*`, one `messenger_people` hook) is for new products; Hearth does not migrate to it. 0031/0032 mention 0015 only in comments.

## Behaviour diff
None intended. Same code, same suite, same keys. Only risks below can change it.

## Risks
1. BB's engine imports base64 from `/platform` (barrel pulls AsyncStorage, expo modules). Check jest and the web build still resolve it; if not, ask BB for a leaner import.
2. Metro: with the sibling folder gone, the engine must resolve `ts-mls` and `@noble/*` from `app/node_modules` (`scripts/check-expo-go.sh`, rule 8).
3. SQL test path depends on an installed `node_modules`.
4. Docs: `docs/architecture/06-messenger.md`, `docs/eng/STACK.md`, `docs/REUSE.md`, `HANDOFF.md`, TRACKER R129 need the new source named (rule 6).
5. App change: merges on Chase's word (DEC-48).

## Tests (app/src/messenger/__tests__/bbMessenger.test.ts)
BBM-1 adapter imports BB, not `@holroyd/messenger`. BBM-2 `packages/messenger` gone. BBM-3 no dependency or lock entry. BBM-4 metro, jest roots and tsconfig clean. BBM-5 scripts, CI and dependabot clean. BBM-6 behaviour pinned: Hearth's suite and `memoryStore` are BB's, keys still `chat.*`.
