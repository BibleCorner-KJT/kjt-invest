# KJT Finance 3.8 audit and regression tests
Extract the original Linux 3.8 ZIP separately. Run Node.js with no additional npm packages, pointing at the extracted www folder:

```
node harness.cjs /path/to/www > banking.jsonl
node report-harness.cjs /path/to/www > reporting.jsonl
node followup-harness.cjs /path/to/www > followup.jsonl
node new-harness.cjs /path/to/www > reports37.jsonl
node edge38-harness.cjs /path/to/www > edge38.jsonl
```

All five harnesses use actual packaged JavaScript and its bundled SQLite WASM. Startup and native UI are stubbed. Date fixed to 2026-12-10. Synthetic data only, never a personal database. 252 assertions, 223 passed, 29 failed, no harness exceptions; three inherited failed assertions are superseded policy tests. Two suites emit clock metadata; exclude these from counts. See audit.md for classification and repair guidance. `*.38.jsonl` and `edge38.jsonl` are actual 3.8 results; `previous-results/` contains 3.7 results. `changes.diff` compares actual Linux app.js from 3.7 and 3.8. No application code or user data needed in this bundle; the diff is supplied solely for developer review.
