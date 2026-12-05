# Decision: Sage is Hearth's standard look, for everyone; Paper stays a pick
Date: Dec 5, 2026 · Status: Chase's · DEC-94 · `docs/product/SPEC-SAGE-DEFAULT.md`, SAGE-THEME-1..7 · Issue #256

Chase's calls (Dec 4 and Dec 5):
- **Dec 4:** "Make it the default." White-and-sage replaces warm Paper as the default theme for new users and for existing users who never picked one. Paper stays in the picker, unchanged.
- **Dec 5:** sage for everyone, viewers included. FRUIT-9 (viewers always see Paper) is retired: a viewer or adult always gets the default, and only the owner's pick changes it.
- **Dec 5:** the demo's "Grandma Jo's birthday" banner is left alone (already handled in #257/#258).

Palette (light): page `#FBFCFA`, card `#F1F6F2`, sage tint `#E4EEE6`, ink `#1B2A22`, muted `#4B5E54`, sage `#3F6B52`, emerald accent `#0B7A4B`, border `#7C9A87` (decorative only, never text). Dark: page `#0F1A14`, accent `#9BE6BF`, tuned until every contrast test passes. Sage reaches Building Blocks as a `palette`; Paper and the nine fruits stay named themes.

Over: keeping Paper as the default; leaving viewers on Paper; adding Sage to Building Blocks (it is Hearth's own look).
Because: Chase wants one calm look for every relative; the sage and emerald pair passes 4.5:1 for text and 7:1 for ink in all four modes.


| Persona | Green/Red | Why |
|---|---|---|
| GG Great-grandparent who won't install | Green | Never opens the app; nothing she sees or receives changes |
| LG Least-savvy grandparent | Red | Her screens change colour overnight without her asking |
| AG Android grandpa | Red | Same colour change on his phone, with no warning |
| SG Step or other-household grandparent | Green | Same layout and words; text contrast stays as strong |
| CU Cousin | Green | A calmer look; she can still ask the owner for Paper |
| PA Posting parent | Red | Viewers' screens now differ from the Paper he may keep |
| FA Far-away inviter | Green | Invites and setup are untouched |
| TR Tech reader | Green | One palette data file, contrast tested in four modes |

Resolution: LG mitigation: only colours change, never layout, words, targets or Easy view; every Sage text pair is tested at 4.5:1, ink 7:1 (SAGE-THEME-3, SAGE-THEME-4). Chase accepted this for viewers on Dec 5 ("sage for everyone").
Resolution: AG mitigation: same palette and tests on Android; the new look is colour only, so no step or word she or he relies on moves (SAGE-THEME-3, SAGE-THEME-4).
Resolution: PA mitigation: existing owners keep their saved theme and Paper is one tap in Theme; the owner sees Sage before any viewer does (SAGE-THEME-2, SAGE-THEME-5).


## Splash and app icon (coordinator call, Dec 5, easy to change)
The splash screen (light `#FBFCFA`, dark `#0F1A14`) and the Android adaptive-icon background (`#FBFCFA`) now match Sage's page, so the app doesn't flash warm paper before opening. Pinned by SAGE-THEME-9 (`sageSplash.test.ts`). Needs a new store/EAS build to show; the Expo Go preview is unaffected.
