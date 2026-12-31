# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
"""On a real Android (emulator): the update from the version before keeps every record; the real app says "Genuine";
the same app signed by somebody else shows the warning. Usage: emulator.py OLD.apk NEW.apk FAKE.apk DATABASE.sqlite OUTDIR"""
import re, sqlite3, subprocess, sys, time, os
OLD, NEW, FAKE, DATA, OUT = sys.argv[1:6]
APP = 'today.knowingjesus.invest'; F = f'/data/data/{APP}/files/portfolio.sqlite'; bad = []
def adb(*a, ok=True):
    r = subprocess.run(['adb', *a], capture_output=True, text=True, timeout=240)
    if ok and r.returncode: print('adb', a, r.stdout, r.stderr)
    return r.stdout
def sh(c): return adb('shell', c, ok=False)
def check(n, c, i=''): print('PASS' if c else 'FAIL', n, i, flush=True); None if c else bad.append(n)
def nodes():
    sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml'); x = sh('cat /sdcard/u.xml'); out = []
    for m in re.finditer(r'<node [^>]*>', x):
        g = lambda k: (re.search(k + r'="([^"]*)"', m[0]) or [0, ''])[1]
        b = list(map(int, re.findall(r'\d+', g('bounds')))); out.append(((g('text') + ' ' + g('content-desc')).strip(), b))
    return out
def find(p, tries=20):
    for _ in range(tries):
        for t, b in nodes():
            if re.search(p, t) and b and b[2] > b[0]: return t, b
            if re.search(r"isn.t responding|Wait", t) and t.strip() == 'Wait': sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}')
        time.sleep(3)
    return None
def tap(p):
    n = find(p)
    if n: sh(f'input tap {(n[1][0]+n[1][2])//2} {(n[1][1]+n[1][3])//2}'); time.sleep(2)
    return n
def shot(n):
    open(f'{OUT}/{n}.png', 'wb').write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
def start(): sh(f'am force-stop {APP}'); sh(f'am start -W -n {APP}/.MainActivity'); time.sleep(12)
def rows(tag):
    sh(f'am force-stop {APP}'); time.sleep(1); p = f'{OUT}/{tag}.sqlite'; adb('pull', F, p); c = sqlite3.connect(p); r = {}
    for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
        if t in ('settings', 'fx', 'fx_history', 'prices', 'price_history'): continue
        r[t] = sorted(map(repr, c.execute(f'SELECT * FROM "{t}"')))
    c.close(); os.remove(p); return r
def same(a, b):   # the ledger's own lines (journal, postings) are worked out again from the entries, a moment after the start: compared apart
    d = {t: (len(a.get(t, [])), len(b.get(t, []))) for t in sorted(set(a) | set(b)) if a.get(t) != b.get(t)}; own = [t for t in d if t not in ('journal', 'postings')]
    return not own, f'{sum(map(len, a.values()))} -> {sum(map(len, b.values()))} records; different: {d}'
def about(tag, want):
    start(); m = find('KJT Finance™'); check(f'{tag}: main screen shows KJT Finance™', m); shot(tag + '-main')
    tap('^Settings$')
    for _ in range(2): sh('input swipe 500 1700 500 500 300'); time.sleep(1)
    tap('About the app'); n = find(want, 8); shot(tag + '-about'); return n
os.makedirs(OUT, exist_ok=True); adb('root'); time.sleep(4); adb('wait-for-device'); print('Android', sh('getprop ro.build.version.release').strip(), 'WebView', re.findall(r'\((com\.[^)]*)\)', sh('dumpsys webviewupdate'))[:1])
print(adb('install', OLD).strip()); start(); sh(f'am force-stop {APP}'); own = sh(f'stat -c %U:%G /data/data/{APP}/files').strip()
adb('push', DATA, '/data/local/tmp/d'); sh(f'cp /data/local/tmp/d {F}; chown {own} {F}; chmod 600 {F}; restorecon {F}')
start(); shot('old-main'); a = rows('a'); start(); a = rows('a')
r = adb('install', '-r', NEW); check('the installed app accepts the update', 'Success' in r, r.strip())
GEN = 'f1d7df96b4d0c3d8cd3686a707882708e108afbe43d7038ed671914620916a42'
def probe():
    if len(sys.argv) < 7: return ''
    adb('install', '-r', sys.argv[6]); sh('logcat -c'); sh('am start -W -n t.probe/.P'); time.sleep(3); return ' '.join(re.findall(r'KJTPROBE\s*:\s*(.*)', sh('logcat -d -s KJTPROBE:I')))
r = probe(); check('Android itself reads our certificate', r.strip() == '1 ' + GEN, r)
if len(sys.argv) > 7:   # an Android whose old WebView cannot open the app: only what Android reads
    adb('uninstall', APP); adb('install', FAKE); r = probe(); check('…and somebody else\'s', re.fullmatch('1 [0-9a-f]{64}', r.strip()) and GEN not in r, r); print('RESULT', 'FAILED' if bad else 'all passed'); sys.exit()
start(); b = rows('b'); check('every record is kept', a == b and sum(map(len, a.values())) >= 60, f'{sum(map(len, a.values()))} records in {len(a)} tables {[t for t in a if a[t] != b.get(t)]}')
n = about('real', 'Genuine: signed by the KJT team'); check('real app: Genuine', n); check('real app: no warning', not any('not signed by' in t for t, _ in nodes()))
# ---- 3.32: what can lose data or leave it readable, on a real Android ----
D = f'/data/data/{APP}/files'; digest = lambda: sh(f'md5sum {F}').split(' ')[0]; pid = lambda: sh(f'pidof {APP}').strip()
def pin(p):
    B = {t: b for t, b in nodes() if re.fullmatch(r'\d|OK', t)}
    for d in p: b = B.get(d); b and sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(.35)
    b = B.get('OK'); b and sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(3)
def heads(): return dict(x.split(' ', 1) for x in sh(f'for f in {F} {D}/portfolio.backup.sqlite {D}/kept/*; do [ -f "$f" ] && echo "$(basename "$f" | tr " " _) $(head -c 6 "$f")"; done').strip().splitlines() if ' ' in x)
start(); p0 = pid(); sh('settings put system font_scale 1.3'); time.sleep(6)
check('larger text while the app is open: it goes on', pid() == p0 and p0 and find('KJT Finance™', 5)); sh('settings put system font_scale 1.0'); time.sleep(4)
sh(f'am force-stop {APP}'); h = digest(); sh(f'chmod 000 {F}; mv {F} {F}.x; mkdir {F}')   # a data file that exists but cannot be read
sh(f'am start -W -n {APP}/.MainActivity'); time.sleep(10); m = find('could not be read', 6); shot('unreadable'); sh(f'am force-stop {APP}; rmdir {F}; mv {F}.x {F}; chmod 600 {F}')
check('a data file that cannot be read: said so', m); check('…and it is not touched', digest() == h and len(h) == 32, h)
start(); check('…and opens again afterwards', find('KJT Finance™', 8)); c = rows('c'); check('every record is still there', *same(b, c))
start(); sh('input keyevent 4'); time.sleep(2); sh('input keyevent 4'); time.sleep(4); start(); c = rows('d'); check('Back closes the app and nothing is lost', *same(b, c))
start(); tap('^Settings$'); tap('Security')
for _ in range(8):
    if find('^Turn on passcode$', 1): break
    sh('input swipe 500 1600 500 700 300'); time.sleep(1)
tap('^Turn on passcode$'); time.sleep(2); PIN = '7391846205'; pin(PIN); pin(PIN); time.sleep(25); H = heads(); print(H)
check('passcode on: the data and every copy on the phone are encrypted', len(H) >= 2 and all(v == 'ITENC1' for v in H.values()), H)
start(); check('the app asks for the passcode', find('Enter your passcode', 8)); pin('1111111111'); check('a wrong one does not open it', find('Wrong passcode', 4) and not any('Net worth' in t for t, _ in nodes())); pin(PIN); time.sleep(6)
check('the right one opens it', find('KJT Finance™', 8))
crash = sh(f'logcat -d -b crash | grep -c "Process: {APP}"').strip(); check('the app never crashed', crash == '0', crash)
r = subprocess.run(['adb', 'install', '-r', FAKE], capture_output=True, text=True); check('Android refuses the other copy as an update', 'INCOMPATIBLE' in r.stdout + r.stderr)
adb('uninstall', APP); print(adb('install', FAKE).strip()); n = about('fake', 'not signed by the KJT team'); check('copy signed by somebody else: warning', n); check('…and never Genuine', not any('Genuine' in t for t, _ in nodes()))
print('RESULT', 'FAILED: ' + '; '.join(bad) if bad else 'all passed'); sys.exit(1 if bad else 0)
