#!/bin/bash
# SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
# A rehearsal of renaming the GitHub project, with a made-up app, a made-up key and a web server on this machine:
# does an installed Linux app still find its update at the old address, and move to the new one by itself?
set -eu
A=today.knowingjesus.MoveTest; W=$(mktemp -d); cd "$W"; export GNUPGHOME=$W/gpg; mkdir -m 700 gpg; mkdir -p www/kjt-invest www/kjt-finance
export XDG_DATA_HOME=$W/x HOME=$W; OLD=http://127.0.0.1:8899/kjt-invest/repo/; NEW=http://127.0.0.1:8899/kjt-finance/repo/; BAD=0
gpg --batch --passphrase '' --quick-gen-key 'Move test' rsa3072 sign 0 2>/dev/null; F=$(gpg --list-secret-keys --with-colons | awk -F: '$1=="fpr"{print $10;exit}'); gpg --export "$F" > key.gpg; S="--gpg-sign=$F --gpg-homedir=$GNUPGHOME"
ck() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1: wanted [$2], got [$3]"; BAD=1; fi; }
make() { rm -rf b; flatpak build-init b $A org.gnome.Sdk org.gnome.Platform 51 >/dev/null; mkdir -p b/files; echo "$1" > b/files/version; flatpak build-finish b >/dev/null 2>&1; flatpak build-export $S "$2" b stable >/dev/null 2>&1; }
redirect() { rm -rf old; ostree init --repo=old --mode=archive-z2; sleep 2; flatpak build-commit-from --src-repo=chan $S --no-update-summary old app/$A/$(flatpak --default-arch)/stable >/dev/null; flatpak build-update-repo --generate-static-deltas --prune --default-branch=stable --redirect-url=$NEW --gpg-import=key.gpg $S old >/dev/null; }
serve() { rm -rf www/$1/repo; [ -z "$2" ] || cp -r $2 www/$1/repo; }
make 1 chan; serve kjt-invest chan; (cd www; exec python3 -m http.server 8899 --bind 127.0.0.1 >/dev/null 2>&1) & P=$!; trap "kill $P" EXIT; sleep 1
new() { export FLATPAK_USER_DIR=$W/user-$1; flatpak --user remote-add --gpg-import=key.gpg kjt $OLD; flatpak --user install -y --noninteractive --no-deps kjt $A >/dev/null 2>&1; }
ver() { cat $FLATPAK_USER_DIR/app/$A/current/active/files/version; }; url() { flatpak --user remotes --columns=url | head -1; }
for w in cli software early; do serve kjt-invest chan; new $w; ck "$w: installed from the old address" "1 $OLD" "$(ver) $(url)"; done
make 2 chan; redirect   # the new version, at the new address; the small signed copy at the old one
# --- a normal update
serve kjt-invest old; serve kjt-finance chan; export FLATPAK_USER_DIR=$W/user-cli
flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true; flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true
ck "a normal update: the new version, and the new address" "2 $NEW" "$(ver) $(url)"
# --- as GNOME Software does it: look for updates, then install them, through libflatpak
cat > gs.py <<'P'
import gi, sys; gi.require_version('Flatpak','1.0')
from gi.repository import Flatpak, Gio
i = Flatpak.Installation.new_for_path(Gio.File.new_for_path(sys.argv[1]), True, None)
for r in i.list_remotes(None): i.update_remote_sync(r.get_name(), None)
L = i.list_installed_refs_for_update(None); print('updates found', len(L))
if L:
    t = Flatpak.Transaction.new_for_installation(i, None); t.set_disable_dependencies(True); t.set_disable_related(True); t.set_no_interaction(True)
    for r in L: t.add_update(r.format_ref(), None, None)
    t.run(None)
P
export FLATPAK_USER_DIR=$W/user-software; python3 gs.py $FLATPAK_USER_DIR; python3 gs.py $FLATPAK_USER_DIR
ck "the way of the Software app: the new version, and the new address" "2 $NEW" "$(ver) $(url)"
# --- the minutes in which the new address does not answer yet
serve kjt-finance ""; export FLATPAK_USER_DIR=$W/user-early
flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true; echo "meanwhile: $(ver) $(url)"; ck "too early: the app is still there" 0 "$(flatpak --user info $A >/dev/null 2>&1; echo $?)"
serve kjt-finance chan; flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true; flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true
ck "too early, and again later: the new version, and the new address" "2 $NEW" "$(ver) $(url)"
# --- and the version after that, for everybody, only at the new address
make 3 chan; serve kjt-finance chan
for w in cli software early; do export FLATPAK_USER_DIR=$W/user-$w; flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true; ck "$w: the next version comes too" 3 "$(ver)"; done
# --- somebody else's file at the old address is refused
gpg --batch --passphrase '' --quick-gen-key 'Somebody else' rsa3072 sign 0 2>/dev/null; G=$(gpg --list-secret-keys --with-colons | awk -F: '$1=="fpr"{x=$10}END{print x}')
serve kjt-invest chan; new wrong; S="--gpg-sign=$G --gpg-homedir=$GNUPGHOME"; rm -rf evil; make 9 evil; flatpak build-update-repo $S evil >/dev/null 2>&1; serve kjt-invest evil; flatpak --user update -y --noninteractive --no-deps >/dev/null 2>&1 || true
ck "an update signed by somebody else is refused" 3 "$(ver)"
[ $BAD = 0 ] && echo "RESULT all passed" || { echo "RESULT FAILED"; exit 1; }
