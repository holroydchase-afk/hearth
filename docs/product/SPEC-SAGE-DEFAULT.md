# SPEC-SAGE-DEFAULT: white-and-sage default theme and Building Blocks bump plan
Code: SAGE. Intakes #256 (theme, demo birthday), #255 (themes and Easy view leaving BB core), #253 folded in. Status: todo. Date: Dec 5, 2026.

## Chase's calls (Dec 4-5)
1. Sage becomes the default for new users and existing users who have not picked a theme. Warm paper stays selectable, unchanged.
2. Leave the demo birthday banner alone (stale intake item, already handled).
3. Bump Building Blocks from pin `6b8c07f` to palette-slot commit `283379d` (464 commits between): Chase's card pending, staff-pm recommends bump.

## Critical path
- M2 BUMP (1 session): pin to `283379d`, fix breakage, #253 Easy view size review.
- M3 SAGE-THEME (1 session, after M2): palette via the new `palette` slot, default flip, tests.
Done when each PR is green 3x and qa-tdd verdict is in the PR body.

## Demo birthday banner: out of scope
Chase (Dec 5): leave the demo's birthday banner alone; the intake item was stale (already handled in #257, #258). Nothing in `app/src/demo` changes.

## SAGE-THEME (after bump, M3)
Palette from #256 (page `#FBFCFA`, card `#F1F6F2`, tint `#E4EEE6`, ink `#1B2A22`, muted `#4B5E54`, sage `#3F6B52`, emerald `#0B7A4B`, border `#7C9A87` decorative only). Dark: page `#0F1A14`, accent about `#4CC38A`, recomputed.
| ID | Type | Given / When / Then |
|---|---|---|
| SAGE-THEME-1 | auto | Given no saved theme (new or existing user), when the app starts, then the theme is Sage, light and dark. |
| SAGE-THEME-2 | auto | Given a user who saved Paper (or any fruit theme), then their choice is kept; Paper values are byte-identical to today. |
| SAGE-THEME-3 | auto | Given Sage in light, dark, and each high-contrast set, then ink on page is 7:1 or more, accent text on page and on card is 4.5:1 or more, muted text 4.5:1 or more, white on emerald 4.5:1 or more. Border `#7C9A87` is never used for text (grep/test). |
| SAGE-THEME-4 | auto | Given Sage and Easy view, then every text style is 17 or more and every tappable is 48 pt or more (existing Easy view and `typeScale` tests run over Sage). |
| SAGE-THEME-5 | auto | Given the Theme picker, then Sage is listed first and marked as the standard look, Paper is listed and selectable, each row has a swatch and a plain name (FRUIT-6, FRUIT-7). |
| SAGE-THEME-6 | auto | Given Delete and error/status colors in Sage, then each meets 4.5:1 on page and keeps its word and confirm (FRUIT-12). |
| SAGE-THEME-7 | auto | Given a viewer (grandparent), then they get no Theme row and see the default; reconcile FRUIT-9 ("viewers always see Paper") to "viewers see the default", and test it. Decision below. |
| SAGE-THEME-8 | manual | Phone check, light and dark, Easy view on and off, Gallery/Share/Feed/More: before/after screenshots attached to #256 and the PR. |

## BUMP (switch-over plan, #255 and #253)
| ID | Type | Given / When / Then |
|---|---|---|
| BUMP-1 | auto | Given `app/package.json` pinned to `283379d` (full SHA), when `npm ci`, typecheck, lint and `npm test` run, then all pass; every break is fixed in Hearth's adapter, not by copying BB code back (rule: BB is the source). |
| BUMP-2 | auto | Given the 464 commits, then a short list of changed exports Hearth uses (theme, Easy view, messenger, visibility, native) is in the PR body, each with a test or "unchanged". |
| BUMP-3 | auto | Given PR 123 is additive, then no Hearth import of `THEME_NAMES`, `paletteFor` or `./easy-view` breaks at `283379d`. |
| BUMP-4 | auto | Hearth's theme and Easy view imports (`themes.test.ts`, `bbThemeHelper.test.tsx`, `bbDesignTokens.test.ts`, `typeScale.test.tsx`, `src/ui`) go through one Hearth module (`app/src/ui/hearthTheme.tsx` or a sibling), so the later package move is a one-file change. |
| BUMP-5 | auto | #253: given Easy view at `283379d`, then a table of each style's size in Easy view is reviewed and every one is 17 or more; any change from today is listed and approved. |
| BUMP-6 | manual | After the move: Hearth takes themes and Easy view from the new package only on Chase's go, with its own spec (SAGE-MOVE); not before BB cuts a tag. |
| BUMP-7 | manual | Comment on #255 with the plan; comment on #256 with PR and screenshots; close #253 as folded. |

Plan if Chase holds the bump: build Sage as a Hearth-local theme (more work, throwaway). Staff-pm recommends bump, since the `palette` slot is exactly what Sage needs.

## Persona check
Required before SAGE-THEME is final: `docs/product/decisions/2026-12-05-sage-default.md` (one Green/Red row per persona; `scripts/check-persona-checks.sh`). Expected Reds to resolve there:
- LG and AG: viewers' look changes under them with no choice; mitigate with SAGE-THEME-3/4 and a phone check, and tell the family before the next beta build.
- PA: the picker order changes; mitigated by SAGE-THEME-5.
- GG, CU, FA, SG, TR: expected Green (look only, no data change).

## Not doing
- Removing the life calendar from the real app. - Changing Paper values. - Dark-mode design beyond recompute and 7:1/4.5:1 check. - A custom-palette editor (`paletteFromCustom`). - Taking the new theme/Easy-view package (BUMP-6).

## Biggest risk
Default flip changes the look under least-savvy viewers (LG) without warning, and a 464-commit bump hides breakage. Handled by BUMP-1/2 before SAGE-THEME and SAGE-THEME-4/8.

## Decisions for Chase
1. Viewers see Sage too (recommend yes; one default for everyone, SAGE-THEME-7 reconciles FRUIT-9).
2. Bump to `283379d` (recommend yes).
3. Keep the "Grandpa Hollis in 9 days" demo line (recommend remove if it ever reads "today", else keep).

## TRACKER row text
`| SAGE | White-and-sage default theme; BB bump to 283379d (SPEC-SAGE-DEFAULT, #256, #255, #253) | P1 | M | ○ M2 BUMP, M3 SAGE-THEME; persona check due |`

## Handoffs
- qa-tdd: failing tests for BUMP-1..5, then SAGE-THEME-1..7. Done when red then green 3x.
- engineer: build after red. - grandparent-ux: Sage values, picker words, viewer change (SAGE-THEME-7/8). - privacy-security: not needed (colors only). - story-keeper: DEC for Chase's three calls.
