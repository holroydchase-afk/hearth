#!/usr/bin/env bash
# ARCH-VC-R1 (P1, architect review of the visibility core, Nov 24, 2026; repointed by SPEC-BB-VISIBILITY, Nov 29):
# migration 0031_vis_core.sql must be Building Blocks' visibility template
# (app/node_modules/@holroyd/building-blocks/src/visibility/supabase.sql) below its header (the header ends at the first blank line).
# The comparison is on NORMALISED SQL: -- line comments, /* */ blocks and blank lines are stripped and whitespace is trimmed,
# because 0031 is applied and cannot change, and it differs from the template only in comments (SPDX line, title, test path).
# Executable SQL must match exactly. A drift in either file fails the build; a missing file fails (never skips).
# The self-test proves the check bites on a scratch drift each way, fails on a missing file, and passes a comment-only change.
# Usage (from anywhere): bash backend/tests/vis_core_copy_test.sh   (needs `cd app && npm ci` first)
#   VIS_MIGRATION / VIS_PACKAGE override the two paths (used by the self-test, and to show it red on purpose).
set -uo pipefail
cd "$(dirname "$0")/.."
MIG=${VIS_MIGRATION:-supabase/migrations/0031_vis_core.sql}
PKG=${VIS_PACKAGE:-../app/node_modules/@holroyd/building-blocks/src/visibility/supabase.sql}
pass=0; fail=0
ok()  { echo "ok      $1"; pass=$((pass+1)); }
bad() { echo "NOT OK  $1"; fail=$((fail+1)); }

# body <file>: the file below its header (first blank line), normalised: comments and blank lines gone, whitespace trimmed.
body() {
  awk 'f{print} !f && /^$/{f=1}' "$1" | awk '
    { line = $0; out = ""
      while (length(line) > 0) {
        if (inblock) { i = index(line, "*/"); if (i == 0) { line = ""; break } line = substr(line, i + 2); inblock = 0; continue }
        a = index(line, "--"); b = index(line, "/*")
        if (b > 0 && (a == 0 || b < a)) { out = out substr(line, 1, b - 1); line = substr(line, b + 2); inblock = 1; continue }
        if (a > 0) { out = out substr(line, 1, a - 1); line = ""; break }
        out = out line; line = ""
      }
      gsub(/^[ \t]+|[ \t]+$/, "", out); if (out != "") print out }'
}
# the package file has no header, so its whole text is the body: normalise it the same way after a blank first line.
pkgbody() { { echo; cat "$1"; } > "$T/p.sql"; body "$T/p.sql"; }

T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

# same_copy <migration> <package>: 0 when the normalised migration body equals the normalised package.
same_copy() {
  [ -f "$1" ] && [ -f "$2" ] || return 2
  diff -q <(body "$1") <(pkgbody "$2") >/dev/null
}

if [ ! -f "$PKG" ]; then
  bad "ARCH-VC-R1 $PKG is missing: run 'cd app && npm ci' first (Building Blocks visibility layer)"
elif same_copy "$MIG" "$PKG"; then
  ok "ARCH-VC-R1 $MIG below its header is $PKG (normalised SQL, comments ignored)"
else
  bad "ARCH-VC-R1 $MIG below its header is $PKG (normalised SQL, comments ignored)  [$(diff <(body "$MIG") <(pkgbody "$PKG") 2>&1 | head -4 | tr '\n' ' ')]"
fi

# Self-test: only on the real files (so an override shows plain red), and only when the control passes.
if [ -z "${VIS_MIGRATION:-}${VIS_PACKAGE:-}" ] && [ -f "$PKG" ]; then
  cp "$PKG" "$T/pkg.sql"; echo "select 'a scratch change in the package only';" >> "$T/pkg.sql"
  cp "$MIG" "$T/mig.sql"; sed -i '0,/vis.can_see/s//vis.can_see_drifted/' "$T/mig.sql"
  cp "$PKG" "$T/pkg_comment.sql"; printf -- '-- a scratch comment\n/* a scratch block\n   comment */\n\n' >> "$T/pkg_comment.sql"
  if same_copy "$MIG" "$PKG" && ! same_copy "$MIG" "$T/pkg.sql"; then
    ok "ARCH-VC-R1 bites: a scratch change to the package alone fails the check"
  else bad "ARCH-VC-R1 bites: a scratch change to the package alone fails the check"; fi
  if same_copy "$MIG" "$PKG" && ! same_copy "$T/mig.sql" "$PKG"; then
    ok "ARCH-VC-R1 bites: a scratch edit to migration 0031 alone fails the check"
  else bad "ARCH-VC-R1 bites: a scratch edit to migration 0031 alone fails the check"; fi
  if ! same_copy "$T/missing.sql" "$PKG"; then ok "ARCH-VC-R1 a missing migration fails the check, not passes it"
  else bad "ARCH-VC-R1 a missing migration fails the check, not passes it"; fi
  if same_copy "$MIG" "$PKG" && same_copy "$MIG" "$T/pkg_comment.sql"; then
    ok "ARCH-VC-R1 a comment-only change to the package passes the check"
  else bad "ARCH-VC-R1 a comment-only change to the package passes the check"; fi
fi

echo "VIS CORE COPY RESULT: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
