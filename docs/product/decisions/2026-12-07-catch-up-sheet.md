# Decision: the Gallery opens plain; a once-per-visit catch-up sheet replaces the New for you row
Date: Dec 7, 2026 · Status: Chase's · DEC-95 · `docs/product/SPEC-CATCHUP.md`, CATCHUP-1..19

Chase, Dec 7: picked option C from the tester ("Definitely save the doc with the slider adjusting the air." and "Let's start by going with the sheet, but I might also want the 'top of feed' as well, but let's start with the sheet").

Over: A-B-D options in the tester; keeping the row on Gallery; a Feed-only section first (kept as a later add).
Because: the Gallery stays calm (A1) and a grandparent can say "not now" with no guilt (A2); the same walk and last-visit logic are reused, so nothing built is lost.

| Persona | Green/Red | Why |
|---|---|---|
| GG Great-grandparent who won't install | Green | Never opens the app; nothing she receives changes |
| LG Least-savvy grandparent | Red | A sheet on open may feel like a pop-up she must handle |
| AG Android grandpa | Green | Android back acts as Skip these; same words and 48pt buttons |
| SG Step or other-household grandparent | Green | Sees only posts she can see; hidden posts behave as not found |
| CU Cousin | Green | Plain Gallery; catch-up is optional and once per visit |
| PA Posting parent | Green | His own posts never count as new for him |
| FA Far-away inviter | Green | Invites and setup are untouched |
| TR Tech reader | Green | Seen state stays on the phone; nothing new leaves it |

Resolution: LG mitigation: one plain-word "Skip these" always on screen, never twice in a row, no swipe needed, Done on the last post (CATCHUP-6, CATCHUP-9, CATCHUP-16, CATCHUP-18).

Chase, Dec 7: the button reads "Skip these" (was "Not now"), because it marks the photos seen and they do not come back (GUX-R2).
