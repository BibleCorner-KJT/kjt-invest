# KJT Finance 3.7 audit and regression tests
Extract the Linux ZIP separately. Run with Node.js 22 or compatible, no npm dependencies. Use the path to its extracted www folder:

```
node harness.cjs /path/to/www > banking.jsonl
node report-harness.cjs /path/to/www > reporting.jsonl
node followup-harness.cjs /path/to/www > followup.jsonl
node new-harness.cjs /path/to/www > new.jsonl
```

Actual packaged app.js and bundled SQLite WASM are executed in an isolated synthetic database; never use a personal database. The harness disables startup, stubs DOM/native lifecycle and fixes the reference date to 2026-12-10. Results are JSONL; two suites include a clock metadata line, not a test. All 222 named tests ran. For new report cases, `moneyVal` parses exported plain numeric strings, blank/unknown to null; booleans test particular display/consistency properties. Tests include accounting-policy requirements and controls; consult audit.md before changing code to satisfy them. Source diff compares the supplied 3.6 and 3.7 app.js only. No application source is required in this ZIP beyond the user's original release package.
