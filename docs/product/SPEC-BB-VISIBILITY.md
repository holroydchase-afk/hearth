# SPEC-BB-VISIBILITY: use Building Blocks' visibility layer, delete Hearth's copy

Status: planned (Nov 29, 2026). Issue #233. Chase, Nov 28: Building Blocks is all MIT, anything from Hearth moves in full, no live users. Tests: `app/src/__tests__/bbVisibility.test.ts` (BBV-1..9).

## What changes
- **Deleted:** all of `packages/visibility/` (core/supabase.sql, core/test.sql, core/no_product_words_test.sh, README.md, LICENSE, package.json) and its `.github/dependabot.yml` entry.
- **Pin:** `app/package.json` `@holroyd/building-blocks` moves from 49c7e14 to `7ddf797de09f33decb988e5533d231353129e62b` (git+https, lockfile updated, clean `npm ci`). That commit has `src/visibility/{supabase.sql,test.sql,no-product-words.sh}`.
- **Where each check reads from** (`V=app/node_modules/@holroyd/building-blocks/src/visibility`):
  - `backend/tests/run.sh` and `run_supabase.sh`: `$V/test.sql` and `bash $V/no-product-words.sh` (paths relative to `backend/`, so `../app/node_modules/...`).
  - `backend/tests/vis_core_copy_test.sh` (ARCH-VC-R1): `PKG` default becomes `../app/node_modules/@holroyd/building-blocks/src/visibility/supabase.sql`. It must fail (not skip) when the file is missing.
- **Docs and tooling:** CLAUDE.md layout line, `docs/eng/STACK.md` row, `docs/REUSE.md` row (now a Building Blocks use, MIT), `docs/architecture/07-visibility-model.md` (rule 6, bump "Last checked"), a DEC entry and TRACKER row. `tracker/build_seed.py` and `tracker/seed/` only hold dated run notes: leave them. No nightly workflow references the path (checked `.github/workflows`).
- **Untouched:** migration 0031 (applied; not one byte changes), 0032, `backend/tests/vis_*` SQL tests, root LICENSE.

## Migration copy test must compare normalised SQL
I diffed 0031 (below its header) against BB's `supabase.sql`: only three comment-level lines differ. Line 1 SPDX (AGPL vs MIT), line 4 title comment (`@holroyd/visibility` vs `@holroyd/building-blocks/visibility`), line 7 test path comment. No executable SQL differs. A byte-for-byte diff would stay red forever, and 0031 cannot change. **The engineer must change `same_copy` to compare SQL with comments stripped** (drop `--` line comments and blank lines, trim whitespace; no `/* */` blocks exist now, handle them anyway) and say so in the test header. Keep the three self-test bites: a scratch change to executable SQL on either side fails; a missing file fails. Add a fourth: a comment-only change passes.

## What stays AGPL
Hearth, including migrations 0031/0032 (they are Hearth's files; BB's copy is MIT by its owner's choice). Root LICENSE unchanged. The deleted package's AGPL/LICENSE goes with it; `check-spdx` must still pass.

## Risks
- BB pin is a git dependency: `npm ci` must run before backend tests. CI backend jobs already run `npm ci --ignore-scripts` in `app` (PR #236); local `bash backend/tests/run.sh` needs `cd app && npm ci` first. Add a clear error message in run.sh if the file is missing.
- A later BB edit to executable SQL (not comments) fails the copy test by design: Hearth then ships a new migration.
- Local clone showed BB main at 227de87 until a fetch; 7ddf797 is the merge of PR #43 (verified present after fetch).
- Dependabot: `/packages/visibility` entry would error once the folder is gone; remove it.
