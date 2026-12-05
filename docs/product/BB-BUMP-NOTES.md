# Building Blocks bump: pin 6b8c07f to 85e42c9

What a person or a screen reader sees differently after the bump (SPEC-SAGE-DEFAULT, BUMP-3). Hearth's standard keeps a 48 pt
target through `hearthPreset` in `app/src/ui/hearthTheme.tsx`; Easy view is Building Blocks' own preset. No rule in
CLAUDE.md rule 3 is broken: Easy view stays at 17 or more, targets are 48 pt, text scales, no `allowFontScaling={false}`.

Building Blocks now names a button after its visible words when the label does not contain them (WCAG 2.5.3 label in
name). Hearth's labels were changed so each one contains its visible words and keeps the longer spoken detail.

## Spoken and visible changes

| Screen | Before | After | Why |
|---|---|---|---|
| Demo bar, switch viewer | spoken "See the photos as Grandma Jo sees them", shown "See it as Grandma Jo" | spoken "See it as Grandma Jo, the photos she sees" | label in name |
| Gallery "older photos" card | spoken "See Chase's older photos by date", shown "See them" | spoken "See them: Chase's older photos by date" | label in name |
| Photos by date, year list | spoken "See 2024, 3 photos", shown "2024 · 3 photos" | spoken "2024 · 3 photos, see them" | label in name |
| Photos by date, found post | spoken "Open Chase's post to love it or write back", shown "Open this post" | spoken "Open this post by Chase, to love it or write back" | label in name |
| Photos by date, newest first (2 places) | spoken "Show the newest photos first", shown "Show the newest first" | spoken "Show the newest first, photos by date" | label in name |
| New for you walk, forward | spoken "Next new photo", shown "Next photo" | spoken "Next photo, the next new one" | label in name |
| A post's photos, forward and back | spoken "Next photo" / "Previous photo", shown "Next ▶" / "◀ Back" | spoken "Next ▶, next photo" / "◀ Back, previous photo" | label in name; the arrow is now read aloud (see open question) |
| Video card, play with sound | spoken "Play video with sound", shown "Play with sound" | spoken "Play with sound, this video" | label in name |
| Upload queue, retry | spoken "Try sending again", shown "Try again" | spoken "Try again to send this" | label in name |
| Problem details, show and hide | spoken "Show problem details" / "Hide problem details", shown "Show details" / "Hide details" | spoken "Show details of this problem" / "Hide details of this problem" | label in name |
| Problem details, copy | spoken "Copy problem details for Claude", shown "Copy for Claude" | spoken "Copy for Claude, the problem details" | label in name |
| Search results, back | spoken "Back to the search", shown "Back to search" | spoken and shown "Back to search" | label in name |

## Look changes from Building Blocks itself

| Where | Before | After | Why |
|---|---|---|---|
| Dark themes, danger fill | one red, #E8605A (Paper) shared by every theme | nudged per theme (Avocado dark #ED807B); black words on it stay 4.5:1 | Building Blocks lifts the red until its words keep contrast |
| Switch, Off track | the muted grey | lifted until it is 3:1 against the page and the thumb (light #928E87) | WCAG 1.4.11, both neighbours |
| Dialog buttons ("Stay signed in", "Sign out") | explicit transparent background | no background set | same look, not filled |
| Text size cap for icons and tab words | stop at 1.5x (tab icon 28 to 42) | stop at 2x (tab icon 28 to 56) | WCAG 1.4.4, 200% text; larger for people who set the biggest text |
| Scrim (behind sheets) | 0.4 light, 0.6 dark | 0.45 both | Building Blocks token |
| Group tiles | tile at the row width | tile in a width wrapper | same 2-across and 1-across (Easy view) rule |
| docs/design tokens.json, themes.css | no `target.base` | `target.base` 44 added; danger, onDanger, scrim as above | regenerated from the generator |

## Easy view sizes (intake #253)

Text styles are unchanged by the bump (compared in tokens.json before and after). Sizes in points before the phone's own
text size multiplies them.

| Text style | Standard before | Standard after | Easy view before | Easy view after |
|---|---|---|---|---|
| largeTitle | 34 / 41 | 34 / 41 | 38 / 46 | 38 / 46 |
| title1 | 28 / 34 | 28 / 34 | 32 / 39 | 32 / 39 |
| title2 | 22 / 28 | 22 / 28 | 26 / 32 | 26 / 32 |
| title3 | 20 / 25 | 20 / 25 | 24 / 30 | 24 / 30 |
| headline | 17 / 22 | 17 / 22 | 21 / 26 | 21 / 26 |
| body | 17 / 22 | 17 / 22 | 21 / 26 | 21 / 26 |
| callout | 16 / 21 | 16 / 21 | 20 / 25 | 20 / 25 |
| subheadline | 15 / 20 | 15 / 20 | 19 / 24 | 19 / 24 |
| footnote | 13 / 18 | 13 / 18 | 17 / 22 | 17 / 22 |
| caption1 | 12 / 16 | 12 / 16 | 17 / 22 | 17 / 22 |
| caption2 | 11 / 13 | 11 / 13 | 17 / 22 | 17 / 22 |

| Measure | Standard before | Standard after | Easy view before | Easy view after |
|---|---|---|---|---|
| Tap target (min) | 48 | 48 (Hearth preset) | 48 | 48 |
| Back button height | 48 | 48 | 60 | 48 (Building Blocks: 48 in the roomy preset) |
| Add-photo disc (empty share card) | 52 | 52 | 60 | 60 |
| Add-photo symbol in the disc | 26 (cap 39) | 26 (cap 52) | 30 (cap 45) | 30 (cap 60) |
| Group tile count line | subheadline 15 | subheadline 15 | body 21 | body 21 |
| Tab icon (28) at the biggest text | 42 | 56 | 42 | 56 |

The Easy view minimum text stays 17 (footnote, caption1, caption2). The back button row to 48 is the one place a
Hearth Easy view target got smaller; it still meets the 48 pt rule. Dark danger and switch values are checked by the
existing contrast sweeps (ink 7:1, accent 4.5:1, per theme, mode and high-contrast set).

## Open question for Chase

Because Building Blocks wants the spoken name to contain the visible words, the arrows in "Next ▶" and "◀ Back" are now
spoken. Cleaner fix is in Building Blocks (ignore symbols when comparing), after which Hearth can go back to
"Next photo" and "Previous photo".
