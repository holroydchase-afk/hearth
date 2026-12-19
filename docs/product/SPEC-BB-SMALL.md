# SPEC-BB-SMALL: the last small pieces move to Building Blocks

Status: Nov 29 (R129, follows SPEC-BB-IMPORT). Codes BBI-10..BBI-15. No screen, word or data flow changes; behaviour stays identical, so no persona check. Four small `app/**` PRs, each waits for Chase's merge word (DEC-48).

| PR | Hearth files | Becomes | Pinned in Hearth |
|---|---|---|---|
| A | `ui/format`, `platform/saveToPhone(.web)` | re-exports of BB `/app-kit` format; `createSaveToPhone({ library, extension: 'jpg' })`; `people`/`photos` stay as Hearth words over BB `count` | BBI-10, BBI-11 |
| B | `platform/secureSession(.web)` | `createSecureSessionStorage` with prefix `h` (blob `hs_`, key `hk_`), web database `hearth.session`, legacy pattern `sb-*-auth-token`/`chat.*` | BBI-12 |
| C | `platform/uploadStore(.web)`, `uploadStoreTypes` | `createUploadStore` with db `hearth.uploads`, scheme `hearth-q:`, seal prefix unchanged | BBI-13 |
| D | `ui/typing`, `ui/tabBarSpace` | re-exports of BB `/native` | BBI-14, BBI-15 |

## Acceptance
- **BBI-10** Hearth's format helpers (shortDate, andList, initialOf, relativeTime, longDay, month lists) are BB's; `people()` keeps its no-break space, `photos()` keeps its plain space.
- **BBI-11** `saveToPhone` is `createSaveToPhone` (phone: `expo-media-library/legacy`; web: BB's download twin); the file is still `<name>.jpg`, permission refused gives `denied`.
- **BBI-12** Stored sessions and messenger values written before the switch still open: the same AsyncStorage names (`hs_<item>`), the same Keychain names (`hk_<item>`), the same web names (`hs.<item>`, database `hearth.session`). Item names hold no `_` (BB escapes it; none of Hearth's do, pinned in a test).
- **BBI-13** Queued web uploads written before the switch are still found (`hearth.uploads`, `hearth-q:`).
- **BBI-14/15** `useTyping`, `useTypingField`, `SHOW_AGAIN_MS`, `TabBarSpaceContext`, `TAB_BAR_FLOAT_SPACE`, `useTabBarSpace` are BB's, same identity.
- Manual (Chase or a phone, as BBI-5): a returning visitor with a saved session and a queued photo opens the app after B and C and is still signed in with the photo queued.

## Not doing
Theme, tokens, kit, ErrorBoundary (their own spec); mediaStore and videoFiles; the media pipeline (another thread).
