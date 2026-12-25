#!/bin/sh
# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
# Packs the website version of the practice game: dist/kjt-practice-game-<version>.zip (folder kjt-practice-game/ inside)
set -e; V="$1"; [ -n "$V" ] || { echo "usage: build-web-game.sh <version>"; exit 1; }
D=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); G="$T/kjt-practice-game"; mkdir -p "$G/img"
sed -i "s/const VERSION = '[^']*'/const VERSION = '$V'/" "$D/web-game/kjt-game.js"; sed -i "s/define('KJT_GAME_VERSION', '[^']*')/define('KJT_GAME_VERSION', '$V')/" "$D/web-game/kjt-practice-game.php"
sed -i "s/(game [0-9.]*)/(game $V)/" "$D/web-game/README-for-the-website-chat.md"
# the script as plain ASCII (\u escapes), so it works whatever character set a server sends it with
python3 -c "import sys;s=open(sys.argv[1],encoding='utf-8').read();open(sys.argv[2],'w').write(''.join(c if ord(c)<128 else ''.join('\\\\u%04x'%u for u in __import__('struct').unpack('<'+'H'*(len(c.encode('utf-16-le'))//2),c.encode('utf-16-le'))) for c in s))" "$D/web-game/kjt-game.js" "$G/kjt-game.js"
cp "$D/web-game/kjt-game.css" "$D/web-game/kjt-practice-game.php" "$D/web-game/README-for-the-website-chat.md" "$G/"; cp "$D/web-game/img/"*.webp "$G/img/"
rm -f "$D/dist/kjt-practice-game-$V.zip"; (cd "$T" && zip -qr "$D/dist/kjt-practice-game-$V.zip" kjt-practice-game); rm -rf "$T"; echo "Packed dist/kjt-practice-game-$V.zip"
