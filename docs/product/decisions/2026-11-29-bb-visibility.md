# Decision: Building Blocks is all MIT; Hearth reads its visibility core from there
Date: Nov 29, 2026 · Status: built · `docs/product/SPEC-BB-VISIBILITY.md`, BBV-1..9

What changes: the generic visibility core moves out of Hearth into Building Blocks under MIT; Hearth's tests read it from the pinned dependency. Migrations, access rules and the app are unchanged.

| Persona | Green/Red | Why |
|---|---|---|
| GG Great-grandparent who won't install | Green | Never sees it; no screen or email changes |
| LG Least-savvy grandparent | Green | No screen, word or step changes |
| AG Android grandpa | Green | App behaviour is identical on Android |
| SG Step or other-household grandparent | Green | Who sees which post is unchanged; the same rules run |
| CU Cousin | Green | Nothing she sees changes |
| PA Posting parent | Green | Audience choices work exactly as before |
| FA Far-away inviter | Green | Invites and setup are untouched |
| TR Tech reader | Green | One MIT home for the core; a test still holds migration 0031 equal |
