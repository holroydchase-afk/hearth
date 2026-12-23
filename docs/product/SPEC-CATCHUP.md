# Catch-up sheet: the Gallery opens as a plain timeline (CATCHUP-*)

Chase, Dec 7 2026 (DEC-95): picked option C from the tester (`new-for-you-home-tester-2026-12-07.html`): "Let's start by going with the sheet, but I might also want the 'top of feed' as well, but let's start with the sheet." Amends DEC-58 (Nov 11) and the Gallery row of DEC-59. Docs only; the build follows this spec test-first. Persona check: in `decisions/2026-12-07-catch-up-sheet.md`. Source of the walk: `OneAtATime` in `app/src/screens/NewForYou.tsx`; last-visit logic: OPEN-1, OPEN-5 (`app/src/state/lastSeen.ts`, `app/src/feed/newForYou.ts`).

## The bet
Grandparents (LG, AG) get caught up without a permanent "New for you" row crowding the Gallery. It worked if, in the Dec tester and the first beta week, a relative finishes or dismisses the sheet with no help, never sees it twice in a row, and the Gallery shows no row.

## What a relative sees
1. Open Hearth: the Gallery is a plain timeline. No New for you row. TodayLine is untouched.
2. If others' posts arrived since the last visit, once, a bottom sheet rises: "4 new since Tuesday", "From Mom and Pawpaw", the first post, "1 of 4", a filled full-width **Next photo**, and a plain **Skip these**.
3. Last post: Next reads **Done**. Done or Skip these closes the sheet and marks those posts seen.
4. The Feed tab shows a small count of new posts not yet seen, until seen.

## Decisions taken as defaults (Chase may flip)
- "One photo at a time" walks **posts** (the full post card, as OPEN-7 does), and "1 of 4" counts posts, so a 3-photo post is 1 of 4, not 3.
- "Never shown twice in a row" means: if the sheet showed on the previous open, it is skipped on this one, and those posts count on the Feed tab instead.
- The old row stays built behind one constant, `NEW_FOR_YOU_PLACEMENT`: `'catch-up-sheet'` (default, this spec), `'gallery-row'` (today's behaviour). A later "top of Feed" section is a third value or a second consumer of the same selector; nothing is deleted.

## Shared pieces (so "top of Feed" is cheap later)
- One selector, `unseenNewPosts(posts, lastSeenBeforeLoad, seenThrough, me)` in `app/src/feed/newForYou.ts`, extends `newForYou`; the sheet, the Feed count and any future Feed section all call it. No screen filters posts itself.
- The sheet is its own component, `CatchUpSheet`, taking `posts`, `since`, `onNotNow`, `onDone`; it knows nothing about Gallery or Feed.
- Seen state is phone-only (nothing new leaves the phone, A3), one KV key per person: `hearth.catchUp.v1.<user>` = `{ seenThrough: ISO, lastShownOpen: boolean }`, loaded and saved like `lastSeen.ts` (damaged or missing value reads as "nothing seen yet, not shown last time").

## Criteria
Rounding and counting rule: every count is whole posts, never photos; the sheet heading is exact; the Feed count shows 1 to 9 and "9+" above that. Pinned clock in every auto test; seeds use dates as the app saves them (ISO with offset).

| ID | Type | Criterion |
|---|---|---|
| CATCHUP-1 | auto | Given `NEW_FOR_YOU_PLACEMENT` is `'catch-up-sheet'` and 4 others' posts are newer than last visit, when the Gallery renders, then there is no "New for you" row and the Gallery's first row is the same one it shows with nothing new (TodayLine output identical to the no-new case). |
| CATCHUP-2 | auto | Given lastSeen Mon 2026-12-07 00:00 local back to Tue 2026-12-01 and 4 posts from Mom and Pawpaw newer than it, when the Gallery first loads successfully, then the sheet shows heading "4 new since Tuesday" and "From Mom and Pawpaw". |
| CATCHUP-3 | auto | Given the same cohort at clock 2026-12-07, then headings read: 1 post sent that day "1 new today"; 1 post, last visit Dec 6 "1 new since yesterday"; last visit 8 days back "3 new since Nov 29" (`newSinceDay` rules, GUX-R5); 3 senders "From Mom, Pawpaw and Gammy" (`andList`). |
| CATCHUP-4 | auto | Given 4 new posts, then the sheet shows the oldest first (OPEN-8) with the full post card, the words "1 of 4", and a filled full-width "Next photo"; Next moves to "2 of 4" and the button does not change position or width. |
| CATCHUP-5 | auto | Given the sheet on "4 of 4", then the main button reads "Done" (spoken "Done, back to the Gallery"); Done closes the sheet; a second Done tap in the same frame closes once and saves once. |
| CATCHUP-6 | auto | Given the sheet on any step, then a "Skip these" button is on screen, at least 48 pt tall and wide, plain-word (not filled, not an icon), spoken label "Skip these, close and see the Gallery". Tapping it closes the sheet. |
| CATCHUP-7 | auto | Given Skip these or Done, then `seenThrough` is saved as the newest `published_at` in the cohort (not the clock), `lastShownOpen` is true, and the same posts never appear in the sheet or the Feed count again. A post arriving after the sheet opened stays unseen. |
| CATCHUP-8 | auto | Given first ever open (no lastSeen, OPEN-5), or a cohort of zero (only my own posts, OPEN-1), or a failed or offline load, then no sheet shows and nothing is saved. |
| CATCHUP-9 | auto | Given `lastShownOpen` is true from the previous open and 2 new posts arrived, when the Gallery opens, then no sheet shows, `lastShownOpen` becomes false, and the Feed tab count reads "2". The open after that shows the sheet only for posts still unseen and newer than that gap. |
| CATCHUP-10 | auto | Given 2 unseen new posts, then the Feed tab shows a small count "2" and its spoken label is "Feed, 2 new". With 12 unseen, the count reads "9+" and the spoken label "Feed, 12 new" (the heading is exact, the badge caps). With 0, no count and the label is "Feed". |
| CATCHUP-11 | auto | Given a count of 2 and the person opens the Feed tab, then the count clears and `seenThrough` moves to the newest post shown there; opening Feed twice changes nothing the second time. |
| CATCHUP-12 | auto | Given a post in the cohort is deleted or its audience narrowed so I cannot see it before the walk reaches it, then it behaves as "not found" and is skipped, the count in "N of M" and the heading shrink to what is visible, and if none remain the sheet closes without showing. |
| CATCHUP-13 | auto | Given the new-posts selector, then the sheet, the Feed count and the `'gallery-row'` placement all use `unseenNewPosts`, and a test calls it with the three inputs (4 posts, lastSeenBeforeLoad Tue, seenThrough null) and gets the same 4 ids oldest first from each consumer. |
| CATCHUP-14 | auto | Given `NEW_FOR_YOU_PLACEMENT` is `'gallery-row'`, then the Gallery shows today's New for you row and no sheet, and the existing OPEN-* and RD-19..21 tests pass unchanged. Nothing built is deleted. |
| CATCHUP-15 | auto | Given text size at the largest accessibility setting and Easy view on or off, then every sheet style is 17 or more with Easy view on (reading text Body 17), the sheet body scrolls, and "Next photo" and "Skip these" stay on screen at the bottom without scrolling, both 48 pt or more. |
| CATCHUP-16 | auto | Given the sheet is open, then every action works by tap (no swipe-only): Next, Done and Skip these are buttons with spoken labels; Android back and the iOS close action do what Skip these does. |
| CATCHUP-17 | auto | Given `lastSeen` is saved after the first successful load as in OPEN-5, then the sheet reads the value from before that save (`lastSeenBeforeLoad`), so the same open does not erase its own cohort; a second open with no new posts shows no sheet. |
| CATCHUP-18 | manual | On a real iPhone and an Android phone with Easy view on, open with 4 new posts: the sheet reads "4 new since <day>", a first-time viewer taps through to Done or taps Skip these with no help in under 60 seconds (signal: task success without help, goal G2). |
| CATCHUP-19 | manual | Check the sheet and the Feed count in all four Sage modes: ink 7:1 and accent text 4.5:1 (SAGE-THEME-3, SAGE-THEME-4); no privacy line is logged: no captions, names or URLs in logs (rule 2). |
| CATCHUP-20 | auto | Given the sheet is open on any post (first to last), then one plain line under "From …" reads exactly "Tap Next photo to see them." in Body 17 or more (GUX-R1). Also CATCHUP-15 covers the Feed count: 17 pt or more with Easy view on, pill wide enough for "9+" (GUX-R3). |
| CATCHUP-21 | auto | Given the web build's floating tab bar (`useTabBarSpace()` is 96), then the sheet panel ends that far above the bottom (and starts 12% from the top, no fixed height), so Next photo / Done and Skip these are on screen, 48 pt or more and not covered by the tab bar at 390x844 and 360x640 (a real pointer click on each lands on it). Where the bar is the phone's own or in flow (iPhone, Android, Easy view) the space is 0 and the sheet sits at the bottom as before; the bar is never hidden, so it is back the moment the sheet closes. |

## Edge cases named up front
Zero new; my own posts only; first ever open; failed or offline load (saves nothing, QA-R1); more than one page of posts (selector runs after `loadBackTo`, as `caughtUp` does in PhotosScreen); the same action twice (Done double tap, Feed opened twice); a pinned clock for "since Tuesday" at the first and last day of a month and across a time zone change; a damaged KV value.

## Done means (docs and code that this change makes stale)
- `SPEC-OPENING.md`: OPEN-1, OPEN-2, OPEN-3, OPEN-4, OPEN-7, OPEN-12 describe a row on Photos; add one line at the top: "Placement amended by SPEC-CATCHUP (DEC-95); the row is behind `NEW_FOR_YOU_PLACEMENT`". OPEN-5 and OPEN-8 stand.
- `SPEC-REDESIGN.md` RD-19..RD-21 (Gallery row), `DEMO-NEW-*` demo reset (the demo shows the sheet on every visit), `HANDOFF.md`, `TRACKER.md` R132, `DECISION-LOG.md` DEC-95.
- README and portfolio screenshots that show the New for you row; the beta guide text for relatives if it names the row.
- States, in `TRACKER.md` R132: merged, then tested on a phone, then Chase's tester check. The README may claim the sheet only after the phone check.
- Undo: flip `NEW_FOR_YOU_PLACEMENT` to `'gallery-row'` in one line.

## Build notes (engineer, Dec 7)
QA-R1..R3 were not written out anywhere in the repo, so these are the defaults taken; staff-pm to confirm.
- QA-R1 (failed or offline load saves nothing): the decision waits for `fetchedAt` (a network success), so a failed load never decides or saves.
- Sheet closing because none of its posts are visible (CATCHUP-12) runs Skip these, so it saves like Skip these; a cohort of zero never reaches the sheet and saves nothing.
- Feed marks seen only what the selector says is unseen, up to the newest of those; while the sheet is open the Feed count reads 0 and a Feed visit closes the sheet.
- The sheet is an overlay in Gallery, not a modal: no `accessibilityViewIsModal` (it hides Gallery from the test queries). Phone check CATCHUP-18 should confirm VoiceOver does not wander behind it.
- Test fixes: `GAMMY` and the own-posts case post as an adult (fixture viewers cannot post); the late post in CATCHUP-7 is seeded after the pinned open (09:30, not 08:30, which was before the saved last visit); sheet test reads the sender in `card-head-` (`who-` lists who can see it) and the Sage accent; the refresh stand-in calls `RefreshControl.onRefresh`; `jest.setup.js` gains `BackHandler.mockPressBack`. Eight older suites that test the row now mock `NEW_FOR_YOU_PLACEMENT` as `'gallery-row'` (CATCHUP-14); RD-7's lint allows the sheet's one filled button.

## Not in this spec
"Top of Feed" New for you section (Chase may want it later; ideas log). A server-side seen state, push badge on the app icon, per-photo (not per-post) counting, swipe between posts.

- Dec 7, Chase: the close button reads "Skip these" (spoken "Skip these, close and see the Gallery"), replacing "Not now" (GUX-R2).
