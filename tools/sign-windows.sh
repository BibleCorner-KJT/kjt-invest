#!/bin/sh
# SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
# The KJT signature of a Windows installer, for latest.json ("sig"). Same key as the Android app. Nothing of the key is written to the disk.
# sh tools/sign-windows.sh VERSION SETUP.EXE KEYSTORE PASSFILE
set -eu
SHA=$(sha256sum "$2" | cut -d' ' -f1); M=$(mktemp); trap 'rm -f "$M"' EXIT
printf 'KJT Finance windows\n%s\n%s\n' "$1" "$SHA" > "$M"
openssl pkcs12 -in "$3" -passin "file:$4" -nocerts -nodes 2>/dev/null | openssl dgst -sha256 -sign /dev/stdin "$M" | base64 -w0; echo
