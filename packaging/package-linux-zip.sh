#!/bin/sh
# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
# Makes the Linux zip (kjt-invest-linux-<version>.zip). Usage: tools/package.sh <version>
set -e
VER="$1"; ROOT="$(cd "$(dirname "$0")/.." && pwd)"; T="$ROOT/build/pkg"; D="$T/kjt-invest-linux"
rm -rf "$T"; mkdir -p "$D/icons" "$ROOT/dist"
cp -r "$ROOT/www" "$ROOT/linux/kjt_invest.py" "$ROOT/linux/install.sh" "$ROOT/LICENSE.txt" "$D/"
cp "$ROOT/icons/icon-256.png" "$ROOT/icons/icon-512.png" "$ROOT/icon.svg" "$D/icons/"
rm -f "$ROOT/dist/kjt-invest-linux-$VER.zip"
(cd "$T" && zip -q -r -X "$ROOT/dist/kjt-invest-linux-$VER.zip" kjt-invest-linux)
echo "Packaged $VER"
