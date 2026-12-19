# SPEC-BB-THEME: Hearth's theme, tokens and kit move to Building Blocks

Status: Nov 30 (R129, follows SPEC-BB-IMPORT and SPEC-BB-SMALL). Codes BBT-1..BBT-24. No screen, word or look changes: behaviour and pixels stay identical, so no persona check (a visible change is a bug). Chase's rules (Nov 25-26): Building Blocks (BB) is all MIT; anything from Hearth may move in full; no live users, so no migration shims or old-name aliases; Hearth is the source of truth and nothing generic stays in Hearth. BB source read: `/home/user/building-blocks/src/native` at `a448d07`.

**Answer:** BB's `/native` already holds Hearth's palettes (BASES and TYPE_TABLE are byte-identical apart from comments), type scale, `mix`, `contrast`, `paletteFor`, `portableTokens`, `themesCss`, a `ThemeProvider` and a kit that is a superset of Hearth's. What Hearth has that BB lacks is small (BBT-1..5). The real work is the API difference (BB one `ThemeProvider` and `easyView`; Hearth four contexts and `bigText`; BB specs carry `weight`, Hearth's carry `fontFamily`) and the 89 files that import `ui/*`. Slice: 2 BB PRs, then 4 small Hearth PRs.

## Scope
Hearth files: `app/src/ui/{tokens.ts, theme.ts, kit.tsx, ErrorBoundary.tsx}`. Already BB's (SPEC-BB-SMALL PRs A and D, not touched here): `typing.ts`, `tabBarSpace.ts`, `format.ts` (`people` and `photos` stay Hearth words). Not touched (other threads): fake backend, media pipeline, `saveToPhone`, `secureSession`, `uploadStore`.

## File by file

| Hearth | BB has | Hearth has, BB lacks (moves into BB) | Differs on purpose (stays in Hearth) |
|---|---|---|---|
| `tokens.ts` (`MATERIAL_ROLES`, `portableTokens`, `themesCss`) | same three, in `tokens.ts` | the product words: file header text, `data-hearth-theme`, "Hearth design tokens", font family line, `dialogIos/dialogAndroid` | Hearth passes its names in as options (BBT-3). BB uses `FONT_STACK` (system) unless given a font |
| `theme.ts` palette (`BASES`, `build`, `edge`, `highContrast`, `paletteFor`, `mix`, `contrast`, `SOFT`, `STATUS`) | all identical | nothing | none; Hearth's copy is deleted |
| `theme.ts` metrics (`MIN_TARGET`, `LABEL_SCALE_CAP`, `iconSize`, `SPACE`, `RADIUS`, `dialogRadius`, `sheetShouldClose`, `photoShadow`) | all | `pinchZoom` (BBT-1) | none |
| `theme.ts` type (`TYPE`, `TEXT_STYLES`, `TextStyleName`) | same sizes; spec has `weight`, not `fontFamily` | `textStyle()`, `STAMP_MARK`, `EMOJI_GLYPH` (BBT-2) | `VIEWER_TYPE` (full-screen viewer sizes) stays, rebuilt from BB `TYPE.standard` in the viewer file |
| `theme.ts` fonts (`FONT`, `FONT_FILES`, `FontWeightName`) | `Fonts` map via `ThemeProvider`, `FontWeightName` | nothing generic | `FONT`, `FONT_FILES` (the Atkinson files from `@expo-google-fonts`) stay in a new `ui/fonts.ts`: a product choice and bundled assets (DEC-78) |
| `theme.ts` look (`ScreenLook`, `SCREEN_LOOKS`, `isDark`, `statusBarStyle`, `nativeScheme`) | `dark` boolean only | all five (BBT-4) | which look the owner picked (Settings, DS-10) stays Hearth state |
| `theme.ts` contexts (`BigTextContext`, `LookContext`, `ThemeContext`, `PhoneA11yContext`) and `useTheme` | one `ThemeContext` holding the whole `Theme`; `ThemeProvider` | nothing | the four contexts are deleted (BBT-9); `AppProvider` renders BB's `ThemeProvider` |
| `kit.tsx` shared parts (Txt, Button, IconButton, BackButton, MenuRow, MenuLine, Choice, Field, Card, GroupedSection, Screen, Loading, Notice, ErrorState, EmptyState, AlertDialog, BottomSheet) | all, with extras (`Txt state`, `ErrorState testID/retryLabel`, `BottomSheet label/closeLabel`, `Field error`) | `Field strongLine`, `useWebFocusRing`, `noWebOutline` (BBT-5) | none |
| `kit.tsx` renamed parts | `AvatarTile` (= FaceTile; `faces`->`avatars`, `unit`), `AddCard` (= AddPhotoCard; `icon` required), `DateStamp` (= PostcardStamp), `AddTile` (+ `text`), `initialOf` in `/app-kit` (= `initial`) | none | callers move to the BB names (BBT-12); no aliases |
| `kit.tsx` `SystemIcon`, `Icon` | `IconProvider`, `Icon`, expo-symbols default | none | none |
| `ErrorBoundary.tsx` | `/app-kit` `ErrorBoundary` (`onError(SafeError, screen)`, `helper`, `title`, `message`, `retryLabel`) | nothing | Hearth's wrapper keeps only: the words ("Close Hearth and open it again..."), `recordProblem` (DBG-1) and `errorReport`/`ClientErrorReport` (BETA-OPS-1), passed as `onError` and `message` (BBT-15) |
| BB-only parts Hearth never had (ListRow, Badge, Chip, SearchField, ImageTile, Mosaic, ScreenHeader, Stack, Row) | yes | n/a | not adopted here; a Hearth screen using its own copy moves later (ideas log, not this spec) |

## Acceptance

### BB PRs (repo `holroydchase-afk/building-blocks`; the BB test suite must pass 3x, no product words in `src/`)
- **BBT-1** (auto, BB) Given a pinch ratio, When `pinchZoom(ratio, zoomed)` is called, Then 1.25 or more is true, 0.8 or less is false, between keeps `zoomed`. Exported from `/native`.
- **BBT-2** (auto, BB) `textStyle(name, easy, emphasized?)` returns BB's spec with the weight swapped to semibold when emphasized; `STAMP_MARK` is `{fontSize 17, lineHeight 18}`; `EMOJI_GLYPH` equals title2's standard size and leading. Neutral wording in the doc comments.
- **BBT-3** (auto, BB) `portableTokens({ name, font })` and `themesCss({ attribute, header })` take the product's name, font description and the theme attribute (`data-hearth-theme` for Hearth) as options; with Hearth's options the output equals today's `docs/design/tokens.json` and `themes.css` byte for byte; with none, no product word appears.
- **BBT-4** (auto, BB) `ScreenLook`, `SCREEN_LOOKS`, `isDark(look, phone)`, `statusBarStyle(dark)`, `nativeScheme(look)` behave as Hearth's today (system follows the phone; Light and Dark ignore it).
- **BBT-5** (auto, BB) `Field strongLine` draws its rule in `c.tabLine`; `useWebFocusRing(focused)` and `noWebOutline()` are exported and unchanged in behaviour.
- **BBT-6** (auto, BB) Given Hearth's own kit test files (the 1,863 lines under `app/src/ui/__tests__` that exercise Txt, Button, Choice, Field, BottomSheet and the rest), When run against BB's kit with a `ThemeProvider` set up as Hearth sets it up, Then every case passes, or each difference is listed in the PR and ruled deliberate (e.g. BottomSheet's required `label`). Ported into BB's tests, with neutral wording.
- **BBT-7** (auto, BB) Contrast (CL-7): for all 10 themes, light and dark, standard and high contrast, ink on bg and surface is 7:1 or better, muted 4.5:1 on bg and fill, accent 4.5:1 on bg, fill and accentSoft. Already in BB `themes.test.ts`; the PR shows it green and adds the Hearth fixture `fruit-palettes.json` as a golden file (BBT-8).
- **BBT-8** (auto, BB) Token parity: every one of the 10 themes x light/dark x high-contrast palettes equals Hearth's `app/src/ui/__tests__/fixtures/fruit-palettes.json` and `docs/design/tokens.json`. This is the gate against visual drift.

### Hearth PRs (each `app/**` PR waits for Chase's merge word, DEC-48)
- **BBT-9** (auto) `ui/theme.ts`, `ui/tokens.ts` and the four contexts are gone; `useTheme`, `paletteFor`, `TYPE`, `SPACE`, `RADIUS` and the rest come from `@holroyd/building-blocks/native`. A grep test fails if `app/src` imports `BigTextContext`, `LookContext`, `PhoneA11yContext` or `ui/theme`.
- **BBT-10** (auto) Given Hearth's root `AppProvider`, When the owner's theme, look, Easy view, the phone's Increase Contrast, Reduce Motion or dark mode change, Then BB's `ThemeProvider` gets `theme`, `dark` (via `isDark`), `easyView`, `highContrast`, `reduceMotion` and `fonts: FONT` and every screen re-renders in the new set. Existing `themes.test.ts`, `screenColors`, `redesignLook`, `a11ySweep` and `typeScale` tests pass unchanged except for the rename in BBT-11.
- **BBT-11** (auto) `bigText` becomes `easyView` in all 25 files that use it; `theme.type[x].fontFamily` (10 files) becomes `theme.text(x, emphasized)` or `theme.font('semibold')`. A type-lint test (extends `typeLint.test.ts`) fails on `bigText`, on a hard-coded `fontFamily`, and on `fontWeight`.
- **BBT-12** (auto) `FaceTile`, `AddPhotoCard`, `PostcardStamp`, `initial` are replaced by `AvatarTile`, `AddCard`, `DateStamp`, `initialOf` at every call site (5, 3, 3 and 4 files); the words on screen (`"N people"`, "Add photos", the stamp's date, "picked") are identical, pinned by the existing screen tests.
- **BBT-13** (auto) `ui/fonts.ts` holds only `FONT` and `FONT_FILES`; `font.test.tsx` still passes (every style resolves to one of the three bundled files; no Bold, Light or italics).
- **BBT-14** (auto) `ui/kit.tsx` is deleted; the 52 call sites import from `@holroyd/building-blocks/native`. Where BB needs a prop Hearth did not pass (`BottomSheet label`, `AddCard icon`), the call site passes the same words and icon it shows today.
- **BBT-15** (auto) `ui/ErrorBoundary.tsx` is a thin wrapper over BB `ErrorBoundary`: the sentence still reads "Close Hearth and open it again. If it keeps happening, call <helper>.", a render error still calls `recordProblem` (debug builds only, redacted) and `onReport(errorReport(...))`, a throwing reporter causes no second error, and nothing logged holds a message, caption, key or URL.
- **BBT-16** (auto) `docs/design/tokens.json` and `themes.css` regenerate from BB with Hearth's options and `designTokens.test.ts` shows no diff (`UPDATE_TOKENS=1` is not needed).
- **BBT-17** (auto) a11y contract holds in Hearth after the switch: every Pressable has a label and a visible word, 48 pt targets (`a11ySweep`), `allowFontScaling` is never false except the stamp (SPEC-TYPE), Easy view keeps every style at 17 or more.
- **BBT-18** (auto) The privacy and cost invariants are unchanged: no network call in `ui/*` or BB `/native`, no new dependency in Hearth (BB is already pinned), `package.json` pin bumped to the merged BB commit.
- **BBT-19** (manual, Chase or a phone, as BBI-5) On a phone, the same screens in Paper light, Paper dark, one fruit theme and Easy view look the same as before the switch (side by side with `ux-shots`), and Increase Contrast still takes effect.

### Docs
- **BBT-20** STACK.md line for UI base updated with the date checked against the vendor; `docs/architecture/` untouched (no data, storage or sharing change; say so in the PR).
- **BBT-21** TRACKER R129 row and HANDOFF updated in each PR; `docs/design/` regenerated files carry the new generator note.

## PR slicing

BB first (each its own PR, merge on green, oldest first, no publish):
1. **BB-A** BBT-1..BBT-5: `pinchZoom`, `textStyle`, `STAMP_MARK`, `EMOJI_GLYPH`, look helpers, `strongLine`, focus-ring helpers, product-name options for `portableTokens` and `themesCss`. Pure additions; no breaking change.
2. **BB-B** BBT-6..BBT-8: Hearth's kit tests ported, palette golden file, any kit fixes the port finds. Then bump the BB commit.

Hearth (small, stacked, each green on `bash test-all.sh` 3x):
3. **H1** bump pin; add `ui/fonts.ts`; `AppProvider` renders BB's `ThemeProvider` beside the old contexts (both live for one PR so the diff stays reviewable); BBT-10. This is not a migration shim: the old contexts are deleted in H2 in the same stack.
4. **H2** mechanical rename: `bigText` to `easyView`, `.fontFamily` to `theme.text/font`, delete the four contexts and `ui/theme.ts`/`ui/tokens.ts` (BBT-9, 11, 13, 16). A codemod, no hand edits to behaviour.
5. **H3** kit: replace `ui/kit.tsx` with BB imports; renames of FaceTile, AddPhotoCard, PostcardStamp, initial (BBT-12, 14).
6. **H4** `ErrorBoundary` wrapper (BBT-15); docs (BBT-20, 21); phone check (BBT-19).

Sessions: BB-A 1, BB-B 1, H1 1, H2 1, H3 1, H4 1 (about 6 one-hour sessions). Run qa-tdd red first on each; privacy-security glance on H4 only (it touches the error path).

## Risks
1. **89 files import `ui/*`** (kit 52, theme 71 import lines, ErrorBoundary 2). Mitigation: H2 and H3 are codemods with a grep test as the done-when; no hand-merging. A conflict with other open `app/**` PRs is likely; rebase H2 last and fast.
2. **Visual parity.** Palettes and the type table match today, but `useTheme` changes source: Hearth read `useColorScheme` itself; BB without a provider falls back to Paper, light, standard. A test or screen rendered outside `AppProvider` would silently go light. Mitigation: BBT-8 golden palettes, a shared test helper that wraps in `ThemeProvider`, and the phone check BBT-19.
3. **a11y 7:1 contrast.** The palettes are identical, so contrast cannot regress unless BBT-8 fails; BBT-7 reruns the full matrix in BB. The high-contrast set depends on `highContrast` reaching the provider (BBT-10): a dropped prop looks fine in standard sets, so BBT-10 tests it explicitly.
4. **Fonts.** If `fonts` is not passed, BB falls back to `fontWeight` and Android loses the weight. BBT-10 and `font.test.tsx` pin it.
5. **BB API drift.** BB's `BottomSheet label` and `AddCard icon` are required; a missed call site is a type error (TS strict), so it fails loudly.

## Not doing
- Adopting BB-only parts (ListRow, Badge, Chip, SearchField, ImageTile, Mosaic, ScreenHeader, Stack, Row) in Hearth screens: scope creep; ideas log.
- Aliases for old names, a compatibility layer, or keeping `ui/kit.tsx` as a re-export: no live users (Chase, Nov 26).
- Moving `FONT`, `FONT_FILES` or `VIEWER_TYPE` into BB: Hearth's product choices.
- `typing`, `tabBarSpace`, `format` (done in SPEC-BB-SMALL), and the other threads' pieces listed under Scope.
- Publishing BB to npm or deploying Storybook: waits for Chase's go.

## Decisions for Chase
1. Delete the old contexts in the same PR stack rather than keep both (BBT-9)? Recommend yes.
2. Neutral BB names for the moved constants (`STAMP_MARK`, `EMOJI_GLYPH` kept as is)? Recommend yes; renaming them is churn.
3. H1..H4 as four small PRs, or one big one? Recommend four; each is reviewable on a phone.

## Handoffs
- qa-tdd: failing tests BBT-1..8 in BB, then BBT-9..18 in Hearth, per PR | red before each build, green 3x before ready.
- engineer: BB-A, BB-B, then H1..H4 in order | each PR green, merge word from Chase on `app/**`.
- ux-reviewer / grandparent-ux: BBT-19 side-by-side shots | no visible change.
- privacy-security: H4 error path | nothing logged beyond the error type.
- story-keeper: log the Nov 30 call (no shims, four contexts deleted) | DEC entry.
