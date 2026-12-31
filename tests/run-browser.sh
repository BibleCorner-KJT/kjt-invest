#!/bin/sh
# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs every browser check. From the project folder:  sh tests/run-browser.sh [port] [only names with this in them]
# (the old checks have fixed ports and paths inside: they are adapted in a temporary copy)
PORT=${1:-8871}; TREE=$(pwd); T=$(mktemp -d); OLD=$((PORT+1)); export PORT TREE
# some checks compare with the version before: 3.31 from the project's history (BEFORE=another commit)
mkdir "$T/before"; git archive "${BEFORE:-2b696c2}" src/www | tar x -C "$T/before"; cp -r tests/mmex "$T/"; base64 -w0 tests/android-phone/data.sqlite > "$T/db.b64"
(cd src/www && exec python3 -I -m http.server "$PORT" >/dev/null 2>&1) & S=$!
(cd "$T/before/src/www" && exec python3 -I -m http.server "$OLD" >/dev/null 2>&1) & S2=$!; trap 'kill $S $S2' EXIT; sleep 1; bad=0
for f in tests/variants-*.js tests/compare-*.js; do n=$(basename "$f" .js); case $n in *${2:-}*) ;; *) continue;; esac
  sed -E "s/open\(87(66|71)\)/open($OLD)/g; s/open\(87(65|69)\)/open($PORT)/g; s/localhost:87[0-9][0-9]/localhost:$PORT/g; s/PORT \|\| [0-9]+/PORT || $PORT/g; s#'/tmp/w328t/db-3.25.b64'#'$T/db.b64'#g" "$f" > "$T/$n.js"
  timeout 240 node "$T/$n.js" > "$T/$n.log" 2>&1; x=$?; p=$(grep -cE '^ *PASS|^([0-9]+)/\1 passed' "$T/$n.log"); q=$(grep -cE '^ *FAIL|PAGEERRORS' "$T/$n.log")
  if [ $x -ne 0 ] || [ "$q" -ne 0 ] || [ "$p" -eq 0 ]; then bad=$((bad+1)); echo "LOOK $n exit=$x pass=$p fail=$q"; grep -E 'FAIL|PAGEERRORS|Error' "$T/$n.log" | cut -c1-300 | head -6; else echo "ok   $n $p"; fi; done
echo "suites to look at: $bad"; exit $bad
