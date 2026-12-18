# KJT Finance 3.26 — financial repair candidate (not approved for publication)

This is the full 3.25 project supplied by the owner, with the first financial repair and second-stage safeguards integrated into src/www/app.js. Android manifest candidate version is 3.26 / 3926; verify that version code is unused before building. Application ID and database schema version are unchanged. No signing key or personal financial data is included. Channel metadata and release workflows have not been updated or executed. Do not publish this candidate to the update channel.

## Findings and changes
- The first repair addresses unknown balances, transfers in transit, currency precision, investment and metal valuations, date cutoffs, ownership, loan payment edits/deletions, and transaction rollback. Cross-currency loan payments are outside the release scope by the owner’s decision; direct repayment forms in 3.27 revision 2 offer same-currency accounts only and preserve the validation guard.
- Second-stage changes: atomic imports, rollback for any failed import row, refusal to use a closing statement balance with unreadable transaction lines, recurring posting with atomic schedule advance and duplicate prevention, currency-specific transfer/split precision, no invented historical FX settlements, sync link suffix and split preservation, attachment remapping, database health checks and avoidance of overwriting unreadable remote copies.
- Post-import bank comparison is a separate explicit decision. The dialog shows the statement date, bank reported balance, app cleared estimate, unexplained difference, unconfirmed entries and today's book balance. Default is Decide later. App-is-right preserves all records and keeps the discrepancy visible. Bank-is-right adds a visible balance correction only, never deletes entries or automatically replaces an opening balance. Pending entries are retained. It refuses reconciliation if an opening balance or settlement amount is unknown, or if a correction cannot reconcile the check. Card sign reversal is previewed and atomic. Preview rolls back its changes, including temporary categories; correction is idempotent for an unchanged check. Multi-account apply is atomic. Legacy opening-balance and manual correction workflows remain available separately.
- Old browser tests that expect default deletion of suspected entries or fallback to a new bank anchor express superseded behavior and must be updated; do not reinstate those behaviors to make them pass. Legacy explicit balance setting and bulk-correction workflows require further device testing.

## Reproduce tests
From project root, using Node.js (SQLite WASM bundled):

```
node --check src/www/app.js
for f in tests/audit-3.8/*harness.cjs; do node "$f" src/www; done
node tests/financial-rc2/repair-harness.cjs
node tests/financial-rc2/stage2-harness.cjs
```

Check every JSON result for pass=true, not just process exit. The final run recorded 296 existing checks + 37 first-repair checks + 28 additional checks = 361 passing checks. See audit-stage2/final-test-count.txt and rc2-*.log. These exercise the actual JS engine and bundled SQLite with synthetic data; counts are assertions, not independent end-to-end cases. Six attempted browser suites could not navigate to localhost (ERR_BLOCKED_BY_ADMINISTRATOR); see browser logs. No Android device tests or actual bank data were used. No live feeds or cross-device end-to-end sync tested. No APK built or signed here.

## Signing and acceptance
1. Make an independent backup of actual app database, export it, verify restoration on an isolated test device. Do not uninstall the production app. Preserve original signing certificate and application ID.
2. Have the original build owner compile and sign a private test APK with the existing key. Verify signature and version. Do not publish or trigger channel workflows.
3. Test import from actual supported bank formats on a COPY of the data, both bank/app choices, pending entries, card signs, repeat imports, reversals, failed imports and undo. Compare bank closing balance on the statement date AND today's book balance; reconcile known pending transactions and subsequent movements. Never add a correction to hide a known missing entry. Verify exact totals across overview, accounts and historical report.
4. Run browser/device UI, migration from a real 3.25 backup, sync conflict/deletion/concurrency and restore tests, live quotes/FX checks, and all outstanding feature acceptance tests. Update older UI tests for the new safer choice semantics. Review opening balance and bulk adjustment flows. Cross-currency loan settlement must be implemented if required for production use.
5. Prior bugs may already have damaged balances. This candidate does not silently rewrite historical records or guarantee that legacy records were correct. Reconcile against bank statements and correct identified causes with owner approval. Retain backups. Only publish after the above tests and accounting review pass.
