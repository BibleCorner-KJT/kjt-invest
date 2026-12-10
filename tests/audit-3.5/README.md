# KJT Finance 3.5 audit — reproducibility

This archive contains the complete 95-case inherited banking suite and 57 new financial-reporting, ledger and valuation cases, their recorded results, and the developer audit. No personal records are required. The application binary is not included.

1. Extract `kjt-finance-linux-3.5.zip` separately. Its `kjt-invest-linux/www` directory contains `app.js`, `sql-wasm.js`, and `sql-wasm-b64.js`.
2. Use Node.js (with built-in `vm`, `crypto.webcrypto`, `atob`, `btoa` and `TextDecoder` support; tested with the container's Node runtime). No npm install is required.
3. Run from this audit directory:
   ```sh
   node harness.cjs /absolute/path/to/kjt-invest-linux/www > prior-rerun.jsonl
   node report-harness.cjs /absolute/path/to/kjt-invest-linux/www > report-rerun.jsonl
   ```
4. Compare to `previous-results.jsonl` and `report-results.jsonl`. The latter begins with the test clock record, not an assertion.

The harness loads the actual packaged JavaScript, suppresses UI startup, stubs DOM/native lifecycle and uses the actual bundled WASM SQLite runtime. Each case builds a fresh synthetic database. Tests exercise calculation and database functions rather than UI click paths; some directly insert scenario data. Do not point the harness at a personal database. Dates are fixed test fixtures in November 2026, with the audit reference date frozen to 2026-12-10 for the `today()` helper on reruns. The originally recorded run used that same date on the test machine. Real-time import IDs still use Date.now(). Tests are requirements/controls, not a count of independent defects; a few older expectations use an inferred pending status and an unspecified decimal convention, and are discussed in the report.

Each report array `[income, spending, moneyIn, moneyOut]` uses CAD unless otherwise specified. The monthly overview array is `[income, costs, rent, other account income (hin)]`. Some reporting cases require actual cash-basis totals; an explicitly labeled accrual/forecast view may legitimately show different figures, but must not mix those amounts into actual cash. Dividend duplication uses two records representing one economic event. The application warns about this in the dividend entry form, but it still lacks robust prevention or matching.
