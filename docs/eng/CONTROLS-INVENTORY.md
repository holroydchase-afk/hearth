# Controls inventory (read-only)

Dec 10, 2026. For the Abundance Town shared-controls plan (intake #276). Nothing here changes app code, and nothing moves until Chase says go. Building Blocks ("BB") is pinned at `85e42c9` (`app/package.json`).

How to read it: **Origin** is BB (imported as-is), BB-copy (a seeded copy BB now also has), or Hearth (hand-made here). Paths are under `app/src/`. Every setting below that is "device" lives only on this phone, in the key-value store (`platform/kv`), and never goes to the server.

## Settings people choose

| # | Control | Where | Origin | Stored | Must keep | Call |
|---|---|---|---|---|---|---|
| 1 | **Easy view** On / Off: bigger words and a word under each tab. Default On for viewers, Off for parents | `screens/Preferences.tsx` `EasyView`; opened from `MoreScreen.tsx` `MorePreference` | Rows are BB `Choice` radio; the preset (type sizes, 48 pt targets) is BB's; Hearth's wrapper is `ui/hearthTheme.tsx` `hearthPreset` | Device: `hearth.prefs.v1.<userId>`, field `easyView` (an old saved name still loads, RD-75) | Every text style 17 or more; 48 pt targets (BB's base is 44); role-based default (`defaultPrefs`); tests `easyView*.test.tsx`, `state/__tests__/easyView.test.ts` | Leave here: the wording and role default are Hearth's. The preset is already BB |
| 2 | **Light or dark screen**: same as phone / light / dark | `Preferences.tsx` `LightOrDark` | BB `Choice` radio rows; `SCREEN_LOOKS` is BB's | Device: same key, field `look` (default `system`) | Wording is Hearth's; `look.test.tsx` | Move with changes: a generic "appearance picker" (id, title, detail list in, value out) would serve any product. Words stay as options |
| 3 | **Theme**: Sage (standard), Paper and nine fruits, each with a three-part swatch (page, fill, accent). Owner only | `Preferences.tsx` `ThemePicker`; `ui/sageTheme.ts`, `ui/designTokenOptions.ts` | Hearth-made rows; palettes from BB `paletteFor`, `THEME_NAMES`; Sage is Hearth's custom palette passed through BB's `palette` slot | Device: same key, field `theme`. Only the owner's saved value counts; everyone else gets Sage (`savedTheme`) | Swatch has a hairline edge so light pages read (GUX-R19/R30); radio role with `aria-checked`; 48+ pt rows; themes keep ink 7:1 and accent 4.5:1 (BB sweeps); `guxThemePicker`, `themes`, `sageTheme` tests | Move with changes: the swatch row is generic once the theme list and "who may pick" are passed in. Hearth keeps the Sage palette and the owner-only rule |
| 4 | **Play videos as I scroll** (switch) | `Preferences.tsx` `VideosAndData` | BB `Choice kind="switch"` | Device: `hearth.dataPrefs.v1`, field `autoplay` (logic in BB `createDataPrefs`) | Shows Off and can't be tapped while Save data is on or the phone says reduce motion; the saved choice survives underneath (DEC-87); `videosAndData`, `saveData` tests | Leave here as the screen; the storage and rules are already BB |
| 5 | **Save data** (switch) | `Preferences.tsx` `VideosAndData` | BB `Choice kind="switch"` | Device: `hearth.dataPrefs.v1`, field `saveData` | Smaller photos until opened; videos wait for Play | Same as 4 |
| 6 | **Data question** (first run: "Yes, use less data" / "No, my plan is fine") | `screens/DataQuestion.tsx` | BB `Button` x2, Hearth layout | Device: same `dataPrefs` key | Neither button filled or pre-picked (DS-9); 56 pt tall | Leave here: it is a Hearth onboarding step |
| 7 | **How to tell you about new photos**: sound / evening email / Sunday email | `Preferences.tsx` `HowToTell` | BB `Choice` radio | Both: device field `notify` in the prefs key, plus the server (`set_notification_prefs`, `serverPrefs()` in `state/prefs.ts`). Only shows "Saved" once the server has it, otherwise reverts (HARD-11) | Phone-only accounts see no email choices (BETA-SMS-14) | Leave here: it is tied to Hearth's backend |
| 8 | **Who reads what family members write** (owner): parents plus household / everyone | `Preferences.tsx` `ReplyAudience` | BB `Choice` radio | Database: `space.reply_audience` through `api.setReplyAudience`; reverts on failure | Never shows to non-owners; the words explain the privacy effect | Leave here (product rule) |
| 9 | **Photo helpers** (owner, two switches: repeats, screenshots and blurry) | `Preferences.tsx` `PhotoHelpers`; `share/helpers.ts` | BB `Choice` switch | Database: family features (`setFamilyFeature`), applies to everyone | Owner only; a busy lock while saving; `helperSwitch.test.tsx` | Leave here |
| 10 | **Past photos**: share all / only new (nothing pre-picked) | `screens/InviteCard.tsx` `PastPhotosChoice` | BB `Choice` radio | None: held in the invite flow until sent | Neither picked until the parent picks one (BETA-AUD-19) | Leave here |
| 11 | **Contrast and motion** follow the phone (no in-app control) | `state/AppContext.tsx` `usePhoneA11y` | Hearth reads the phone, passes `highContrast` and `reduceMotion` to BB `ThemeProvider` | None: read live from the phone | Live updates when the phone setting changes; reduce motion turns off the reaction pop and blocks autoplay | Move as-is: a "follow the phone's accessibility settings" hook is generic |
| 12 | **Text size** follows the phone's text size (no in-app slider; Easy view is the only in-app step) | BB `Txt` and type scale | BB | None | Text scales with the phone; no `allowFontScaling={false}` anywhere | Already BB |

## Controls inside screens

| # | Control | Where | Origin | Stored | Must keep | Call |
|---|---|---|---|---|---|---|
| 13 | **Tab bar** (Gallery, Share, Feed, More): native bar on iPhone with Easy view Off, fixed bar with words with Easy view On | `screens/TabBar.tsx` `HearthTabBar` | Hearth-made (BB has `AppTabBar`, not used for this) | None (active tab only) | Icon-only unless Easy view; spoken names kept; 48 pt; `role="tablist"`/`tab` with `aria-selected` on web; `glassTabBar.test.tsx` | Leave here for now. Gap: check whether BB `AppTabBar` can take over once it handles the native bar |
| 14 | **Search filters**: From (Anyone or one sender), Taken in (year) | `screens/SearchScreen.tsx` | BB `Button` with `selected`, Hearth rows | None (reset each search) | Each button's spoken label is a full sentence ("Only photos from ..."); filter row hidden when there is only one choice | Move with changes: BB `ButtonGroup` or `Select` could replace the hand-wrapped rows. Needs a check that they keep the full spoken labels |
| 15 | **Event person filter** (Everyone or one person) | `screens/EventsScreen.tsx` | BB `Button` with `selected` | None | Buttons, not gestures (EVT-8) | Same as 14 |
| 16 | **Share kinds** tiles: Photos, Event, News, Saying | `screens/ShareKinds.tsx` `KindsRow` | Hearth-made | None; behind the `post_kinds` family switch, parents only | Three equal tiles; one per row in Easy view; word under each icon | Leave here |
| 17 | **Chips** (add a place, day, age, and so on, then show the value) | `ShareKinds.tsx` `Chip` | BB-copy: BB `Chip` (`kit.tsx`) has the same shape. Hearth's keeps 48 pt (60 in Easy view) and never uses BB's size | None | 48 pt (60 in Easy view); label up to two lines | Delete the Hearth copy and use BB's `Chip` once BB's roomy preset gives the same sizes. A one-test check, no new feature |
| 18 | **Who gets it** (groups, checkbox rows) | `screens/BatchReview.tsx`, `screens/ShareScreen.tsx` (`toggle`) | BB `Choice` checkbox | None until posted (audience is the data) | Nothing pre-picked; group names visible only to parents (Chase, Nov 4); 3 across (2 in Easy view) | Leave here (product rule) |
| 19 | **Group member pickers** (tick relatives, "also in" groups) | `screens/GroupsScreen.tsx` | BB `Choice` checkbox and radio | Database (groups) | Names of who is in a group, never the title, to non-parents | Leave here |
| 20 | **Month then day picker** (birthday, no year) | `screens/Birthdays.tsx` `MonthDayPicker` | Hearth-made, built from BB `Button` with `selected` | Database (family dates) | 12 worded months, then numbered days; never a year or age (PRIVACY text) | Leave here. Gap: BB `DatePicker` needs a no-year mode first |
| 21 | **Calendar day grid** (pick a day when sharing an event) | `screens/DaySheet.tsx` | Hearth-made | None | `selected` state on each day; 44 pt min cell; today ringed | Move with changes: BB has `_internal/CalendarGrid` and `DatePicker`. Check they can match these labels and sizes |
| 22 | **Reaction buttons** (emoji, one per person, pick again to undo) | `screens/PostCard.tsx` `ReactionButton` | Hearth-made | Database (reactions) | 2 pt accent outline, no filled oval (DEC-76); count slot keeps its width; no pop animation when reduce motion is on; `reactEmoji.test.tsx` | Leave here |
| 23 | **Viewer strip** (pick a photo from the bottom strip) | `screens/ViewerScreen.tsx` | Hearth-made | None | `selected` plus `aria-selected`; label "Photo n of m, from <name>" | Leave here |
| 24 | **Demo toolbar**: Grandma Jo view / back, Reset demo (asks first) | `demo/DemoBar.tsx`, `demo/DemoDrawer.tsx` | Hearth-made, demo build only | Device (browser) | Never in the real app; Reset asks first | Leave here |

## Gaps noticed

- **No sort or view toggles exist.** Gallery order (months, newest first) and the Feed have no sort, density, grid-size or list/grid switch. Nothing to move.
- **No font choice, spacing or density setting.** Font is fixed (Atkinson Hyperlegible Next) and the only size step is Easy view. A shared control list should not assume a picker exists.
- **Settings storage has two shapes.** Theme, look, Easy view and notify share one JSON blob per user (`hearth.prefs.v1.<userId>`); data prefs use their own BB-managed key with no user id. A shared version should pick one pattern. Per-user matters only for a shared phone.
- **Theme is saved on the owner's phone only** (phase 1), so a second phone shows Sage. This is a known limit, not a bug to fix in a move.
- **Hearth uses `Choice` for switches, not BB `Switch`.** BB now has `Switch`, `ButtonGroup`, `Select`, `Slider`, `Tabs` and `DatePicker`; none of them are used here yet. If the shared base prefers those, rows 4, 5, 9 and 14 need a label and 48 pt check first.
- **Easy view default depends on role** (viewer On, others Off). A shared version needs this as a function the product passes in, not a hard-coded rule.
- **Not checked:** I read the code and BB's export list at the pinned commit. I did not run the app, the tests or a phone, so spoken labels and sizes above come from the code and test names only.

## Part 2: design-tester controls (the tools we use to decide a look together)

Added Dec 10 after Chase clarified the ask: he meant the little live tools built so he and Claude can try UI options together (the air-between slider, the background colours across five mocks), not only the app's settings. They are the "physical UI": one list of the knobs and switches a shared tester needs, so a new tester is assembled from parts instead of rewritten. All are single `.html` files with inline CSS and JS, no network, made-up photos only. Only `share-start.html` is in this repo (`docs/design/testers/`); the rest live in the project files folder (`design/`) and as private artifacts, so the file path below is the project-files copy.

| # | Tester (date) | Controls it has | What each does | Reuse call |
|---|---|---|---|---|
| T1 | Paper page colour and bottom bar picker (Nov 18) `paper-and-bar-picker-2026-11-18.html` | Hex text box with "Try a hex", "Copy hex", swatch buttons, light/dark pair | Recolours the page and the bar across the mock screens at once | Move as-is: **colour field with swatches and live recolour** |
| T2 | Avocado layer tester (Nov 20) `avocado-hass-tester-2026-11-20.html` | Light/Dark buttons (`bL`, `bD`); mock role buttons (Page, Fields and pills, Words, Accent); palette list | Maps each fruit layer to a screen role and shows light and dark side by side | Move with changes: **role-to-colour mapper** (roles come from `docs/design/tokens.json`) |
| T3 | Cut-Open Palettes (Nov 20) `fruit-palettes-2026-11-20/cut-open-palettes.html` + `palettes-v2.json` | Colour inputs per layer and per role, "Link to layer", Light/Dark, "All 9" fruits, "This fruit", "Reset this fruit", "Copy" (CSS, tokens) | Edit every hex, link roles to layers, check readability, export | Move as-is: it is already the generic one. Its readability checks mirror BB's ink 7:1 and accent 4.5:1 |
| T4 | Font tester (Nov 21) `font-tester-2026-11-21.html` | Font buttons plus a text box for "Any other font (by name)", **text size slider** (15 to 28, step 1, default 17), Easy view On/Off, theme buttons (Paper, Avocado, Pomegranate), Light/Dark, "Try it" | Shows the phone mock in any font, size, theme and Easy view | Move with changes: **size slider** and **Easy view switch** become shared parts. Theme list passed in |
| T5 | Share start testers (Nov 20 to 24) `share-redo-2026-11-19/share-tester.html`, `share-start-2026-11-20/*.html`, repo `docs/design/testers/share-start.html` | Option cards A, B and C or B+, viewer switch (Chase parent, Grandma Jo Easy view), Light, Dark, "Same as my phone", "Start over", Next and Cancel inside the mock | Compare whole flows, as a parent and as an Easy-view grandparent, in light and dark | Move with changes: **who-is-looking switch** (role plus Easy view), **appearance switch**, **reset** |
| T6 | Gallery spacing tester (Dec 7) `gallery-spacing-tester-2026-12-07.html` | Five option tabs (A Today, B More space, C Hairline + space, D Bigger month title, E Tinted band), **spacing slider** "Air above and below the line" (8 to 40, step 4, default 24), Light/Dark | Changes the air around a divider live in the mock | Move as-is: **spacing slider** and **option tabs**. Default and range are options |
| T7 | Where New for you lives (Dec 7) `new-for-you-home-tester-2026-12-07.html` | Four option tabs (A to D), Dark switch | Compares where a block sits in the app | Move as-is: **option tabs** and **Dark switch** |

### The shared parts these add up to

1. **Option tabs** (A, B, C, ...): T5, T6, T7. One labelled button per option, one selected.
2. **Slider with a live number**: T4 (text size), T6 (spacing). Needs min, max, step, default, a visible value and a reset.
3. **Light, Dark and "Same as my phone" switch**: T2 to T7.
4. **Colour field**: hex box, native colour input, swatches, "Copy": T1, T3.
5. **Role-to-colour mapper with readability checks**: T2, T3.
6. **Who-is-looking switch** (parent, or grandparent in Easy view): T4, T5.
7. **Easy view switch** inside a mock: T4, T5.
8. **Reset and Copy/Export** (CSS, tokens, JSON): T1, T3.
9. **Phone frame** that holds the mock at 390 wide: every tester.

### Gaps in Part 2

- **Not shared today.** Each tester repeats its own CSS and JS. Nothing imports a common file, so fixing one control means editing seven.
- **Not in the repo.** Six of the seven live outside it, so agents reading only the repo can't see them. Copying them to `docs/design/testers/` (after a names, faces and emails scan) is the cheap first step, and needs a go.
- **Controls aren't built from Building Blocks.** The testers use plain HTML controls, not BB's, so a tester can look different from the real app. A web build of the shared parts above would close that.
- **No saved picks.** A tester forgets its settings on reload; the decision is recorded in the decision log by hand.
- **Checked:** I read file names, control tags and labels with a script. I did not open the testers in a browser, and I did not read the private artifact versions, which may have a few extra controls.
