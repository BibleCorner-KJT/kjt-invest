#!/usr/bin/env python3
"""Fail closed on nonzero exit, failed/missing assertion, count mismatch or timeout. Run from any directory."""
import concurrent.futures, json, pathlib, subprocess, sys
root=pathlib.Path(__file__).resolve().parents[2]
logs=root/'audit-stage3'/'final'; logs.mkdir(parents=True,exist_ok=True)
suites=[('audit-3.8/harness.cjs',95),('audit-3.8/report-harness.cjs',57),('audit-3.8/new-harness.cjs',48),('audit-3.8/fuzz-harness.cjs',40),('audit-3.8/edge38-harness.cjs',30),('audit-3.8/followup-harness.cjs',26),('financial-rc2/repair-harness.cjs',37),('financial-rc2/stage2-harness.cjs',28),('financial-rc3/harness.cjs',87),('financial-rc3/migration.cjs',7)]
subprocess.run(['node','--check','src/www/app.js'],cwd=root,check=True)
def run(item):
    rel,expect=item; name=rel.replace('/','-').replace('.cjs',''); cmd=['node','tests/'+rel]
    if 'audit-3.8/' in rel:cmd.append('src/www')
    try:
        r=subprocess.run(cmd,cwd=root,capture_output=True,text=True,timeout=300); out=r.stdout+r.stderr; code=r.returncode
    except subprocess.TimeoutExpired as e:
        out=(e.stdout or b'').decode(errors='replace') if isinstance(e.stdout,bytes) else (e.stdout or '');out+='\nTIMEOUT';code=124
    (logs/(name+'.log')).write_text(out);(logs/(name+'.exit')).write_text(str(code)+'\n')
    checks=[]
    for line in out.splitlines():
        try:x=json.loads(line)
        except ValueError:continue
        if isinstance(x,dict) and 'name' in x:checks.append(x)
    passed=sum(x.get('pass') is True for x in checks); ok=code==0 and len(checks)==expect and passed==expect
    return dict(suite=rel,expected=expect,observed=len(checks),passed=passed,exit=code,ok=ok)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool: results=list(pool.map(run,suites))
summary={'passed':sum(x['passed'] for x in results),'expected':sum(x['expected'] for x in results),'success':all(x['ok'] for x in results),'suites':results}
(logs/'summary.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary,indent=2));sys.exit(0 if summary['success'] else 1)
