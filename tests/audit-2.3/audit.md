# KJT Finance 2.3 — Accounting audit

## Executive conclusion
All 42 prior regression tests pass (2.1: 3/18; 2.2: 22/42; 2.3: 42/42). Of 25 new cases, 3 pass and 22 fail their expected behavior: 45/67 overall. These are targeted edge cases, not a representative failure rate. Some encode stricter accounting requirements. Do not consider this a certification of financial accuracy. Linux ZIP and Android APK contain identical app.js. Flatpaks not independently extracted. No personal database, live sync, or full GUI automation tested.

## Findings and repair specifications

### P0: Undo can duplicate a transfer receipt or delete unrelated balances
`commitImport` (4672–4711), `undoBatch` (6584–6597). After an import joins an existing incoming transaction to a new outgoing transfer, editing that transfer makes undo preserve it but restore the incoming transaction independently: destination balance 100 -> 200. Treat linked changes as a dependency group; undo all or none, and require conflict review. `LOG.bal` contains only numeric IDs; undo unconditionally deletes them, including changed balances and reused IDs. Record UID, before/after snapshot and dependent changes for every balance and source record; block stale undo. Legacy undo also deletes balances by numeric IDs. Include all affected accounts in dry-run previews, and preserve source provenance when undo is partial. `startFresh` (6600+) now clears import history and generation setting, a source-verified improvement.

### P0: Bank sign corrections and contradictory references
`prepareImport` (4567–4584), `confirmLeg` (4643–4650). Absolute magnitude comparisons ignore direction: -100 to +100 with same FITID becomes duplicate; accepting a revised +200 after -100 leaves -200. Compare signed amounts and validate kind/leg. Conflicting repeats within one file also get marked duplicate by inFile Set; compare full contents and block contradictory identities. Never invent a suffix for conflicting real bank IDs without recording explicit resolution and durable identity mapping.

### P0: Confirmed MMEX/rent records can swallow a different bank transaction
`prepareImport` (4553–4603), `commitImport` (4643–4659). Source-leg lookup ignores nontransfer import_id2; ownLeg treats mmex/rent prefixes as unconfirmed even when bank_ok=2. Two distinct bank IDs for legitimate same-amount transactions can collapse into one. Store internal source identity and independent unique bank-leg identity; after confirmation do not match distinct IDs automatically. The simple repeated identical MMEX fixture passes but does not establish correct distinct-ref behavior.

### P0/P1: Estimates and remembered FX transfer rules
`txEffect` (3245–3254), `ledgerOf` (3270–3282), `reconPeriods0` (5234+), `commitImport` (4664–4694), edit form (3670–3689). Explicitly estimated receiving amounts (`to_est=1`) still count as actual balances; ledger and reconciliation projections omit the flag. The old no-amount rate fabrication is fixed. For a remembered cross-currency receiving transfer, bank line +70 USD creates a transfer with source amount 70 CAD and no to_amount, leaving destination balance unknown despite evidence of 70 USD. Store actual receiving amount, unknown source leg and separate estimates; avoid phantom entries in other accounts. Preserve to_est on unrelated edits (source concern: edit form resets flag if existing positive to_amount). Same-currency manual transfer merge still ignores actual differences below 0.005 (5289+).

### P1: Pending transactions / false reconciliation statuses
`reconPeriods0` (5234–5257) calculates against all postings, including known pending items. Example: 1000 opening +100 cleared deposit -50 pending withdrawal = book 1050, bank 1100; cleared difference should be 0, app shows +50. Separate book and cleared balances; show outstanding items distinctly, and never use these as automatic corrections. `pOff` (5233) does not flag `nostart`; summary (5483+) says all agree when no verified opening exists. Use explicit status and show unverified distinctly. Unknown FX and gap reporting should not imply verified zero. `lastReconText` (2020+) uses separate reconciliation path; unify and test.

### P1: Import validation and monetary precision
`moneyNum` (4424+) strips arbitrary letters: 12x34 becomes 1234. Blank amount rows not reported by `csvToTxs` (4488+). MT940 (6177+) accepts Feb 31, rounds amounts to two decimal places, and skips malformed lines; `stmtCheck` (6205+) validates only cents. CAMT (6150+) similarly rounds cents (source inspection only, XML parsing not exercised). Balance-only statement: commitImport requires nonempty dates to establish opening (4696+); import UI at 4807 rejects no-transaction files. `minorOf` (3263) handles some 3-decimal currencies but not zero-decimal currencies; `money` (455+) displays two decimals; `addCorrection` (5380+) rounds corrections to cents, so 0.003 becomes 0; fixPeriods (5397+) can repeatedly add zero corrections until its 2000 iteration cap (source inference, loop not run). Use strict locale-aware parser, explicit date/amount/rejection counts, ISO currency minor-unit rules, integer arithmetic from ingestion through display, and reject or explicitly normalize invalid precision. Preserve raw source files, file digest, row index, original signed text and currency; current bank_lines stores normalized fields, not original bytes.

### P1: Reference-free imports remain ambiguous
`prepareImport` (4567+) and `commitImport` (4663+): a no-reference match now requires a user decision in the single-file UI, a useful improvement. But adding a second real transaction appends a timestamp to its fingerprint; a later overlapping file with both occurrences only matches the first. Use stable occurrence IDs with original file hash and explicit duplicate-resolution mappings. Never assume that two similar rows are identical or that two separate files contain distinct transactions. Multi-account path preflights ambiguity before commits but recalculates during sequential commits (4755), so cross-part changes need validation; source concern not UI-tested.

### Architecture and synchronization
No separate balanced journal/posting schema found. Current register still uses account_id, to_account_id, amount, to_amount, kind. bank_lines and tx_sources are useful provenance records but are not immutable original files or a general ledger. `SYNC_TABLES` (5750+) excludes import_batches, bank_lines and tx_sources; cross-device audit trail and undo dependency safety not established. Need migration checks and actual statement-based end-to-end tests. New validation triggers (254+) enforce account existence for new transactions, and preserve legacy bad rows for review; database constraints should validate all ledger invariants. No existing personal data was examined or repaired.

## All regression results
| Case | Expected | Actual | Result |
|---|---|---|---|
| 1. basic signed ledger control | `1050` | `1050` | PASS |
| 2. credit balance control | `-90` | `-90` | PASS |
| 3. credit statement positive asset preserved | `50` | `50` | PASS |
| 4. same-day late imported transaction already included in closing balance | `900` | `900` | PASS |
| 5. compare-only first statement mismatch listed | `1` | `1` | PASS |
| 6. two comparison gaps not summed twice | `-100` | `-100` | PASS |
| 7. distinct FITIDs same merchant same amount retained | `800` | `800` | PASS |
| 8. repeat exact FITID across imports idempotent | `900` | `900` | PASS |
| 9. duplicate FITID within single file idempotent | `900` | `900` | PASS |
| 10. different FITID nearby amount does not mutate previous import | `[100, 101]` | `[100, 101]` | PASS |
| 11. unmatched older transaction not dropped by last manual date | `850` | `850` | PASS |
| 12. transfer linking preserves receiving posting date | `0` | `0` | PASS |
| 13. FX incoming transfer matching uses receiving amount | `1` | `1` | PASS |
| 14. FX without receiving amount not silently zero | `null` | `null` | PASS |
| 15. CSV descending same-day running balance selects final | `900` | `900` | PASS |
| 16. CSV invalid calendar date rejected | `null` | `null` | PASS |
| 17. European amount grouped correctly | `1234.56` | `1234.56` | PASS |
| 18. QIF repeated check number is not unique bank ID | `2` | `2` | PASS |
| 19. confirmed manual transaction uses bank booking day | `1000` | `1000` | PASS |
| 20. confirmed transfer destination uses actual booking day | `0` | `0` | PASS |
| 21. explicit same transfer with corrected receiving amount | `[72, "2026-11-04"]` | `[72, "2026-11-04"]` | PASS |
| 22. historical FX without actual received amount stays unknown despite live FX | `null` | `null` | PASS |
| 23. known FX amount unaffected by updated FX rates | `70` | `70` | PASS |
| 24. comparison then anchor with same discrepancy counted once | `-100` | `-100` | PASS |
| 25. persistent comparison gap remains flagged at latest check | `true` | `true` | PASS |
| 26. statement opening used for imported nonzero opening account | `900` | `900` | PASS |
| 27. no-reference same-day independent files preserve both purchases | `800` | `800` | PASS |
| 28. same FITID with changed amount is not silently classified as exact duplicate | `false` | `false` | PASS |
| 29. same bank id on distinct transfer legs is scoped to its own account | `1` | `1` | PASS |
| 30. undo simple import removes inserted transaction | `0` | `0` | PASS |
| 31. undo older import does not delete unrelated reused row id | `1` | `1` | PASS |
| 32. undo match preserves edits made after import | `"Edited later"` | `"Edited later"` | PASS |
| 33. invalid transfer to nonexistent account rejected | `true` | `true` | PASS |
| 34. account breakdown includes transfer on destination booking date | `100` | `100` | PASS |
| 35. three-decimal currency balance exact | `1.234` | `1.234` | PASS |
| 36. freezeTransfers never writes guessed receipt as actual | `null` | `null` | PASS |
| 37. reference-free rows with distinct merchant branch IDs retained | `800` | `800` | PASS |
| 38. MT940 opening plus rows validation passes balanced fixture | `900` | `900` | PASS |
| 39. MT940 invalid statement closing rejected | `null` | `null` | PASS |
| 40. OFX impossible date rejected | `null` | `null` | PASS |
| 41. CSV invalid amount not silently dropped without rejection count | `1` | `1` | PASS |
| 42. undo import after immediate later edit does not delete edited transaction | `1` | `1` | PASS |
| 43. same FITID with reversed sign must be flagged | `"maybe"` | `"dup"` | FAIL |
| 44. conflicting duplicate FITID within same file must be flagged | `true` | `false` | FAIL |
| 45. confirmed sign correction uses bank direction | `200` | `-200` | FAIL |
| 46. undo must preserve edited statement balance | `950` | `null` | FAIL |
| 47. undo must preserve unrelated balance reusing deleted id | `700` | `null` | FAIL |
| 48. undo edited joined transfer must not resurrect its incoming leg | `100` | `200` | FAIL |
| 49. estimated received amount does not enter authoritative balance | `null` | `70` | FAIL |
| 50. confirmed incoming transfer retains exact three-decimal receipt | `1.234` | `1.231` | FAIL |
| 51. MT940 three-decimal amount retained | `1.234` | `1.23` | FAIL |
| 52. MT940 invalid booking date rejected | `0` | `1` | FAIL |
| 53. CSV malformed numeric expression rejected | `null` | `1234` | FAIL |
| 54. CSV blank amount reported as rejected | `1` | `0` | FAIL |
| 55. statement check detects one thousandth discrepancy | `true` | `false` | FAIL |
| 56. bank opening balance alone imports with no transactions | `1000` | `null` | FAIL |
| 57. confirmed legacy MMEX entry reimport idempotent | `1` | `1` | PASS |
| 58. normal exact FITID repeats retain original raw lines | `2` | `2` | PASS |
| 59. explicit same reference-free line is not duplicated | `-100` | `-100` | PASS |
| 60. no-start equality is not flagged as verified | `true` | `false` | FAIL |
| 61. known pending withdrawal excluded from cleared reconciliation | `0` | `50` | FAIL |
| 62. three-decimal balance correction preserves amount | `0.003` | `0` | FAIL |
| 63. already confirmed MMEX entry cannot swallow distinct bank references | `2` | `1` | FAIL |
| 64. already confirmed expected rent cannot swallow distinct bank references | `2` | `1` | FAIL |
| 65. incoming FX transfer rule keeps actual bank receipt | `70` | `null` | FAIL |
| 66. no-reference reimport after explicit both-real choice presents second occurrence | `2` | `1` | FAIL |
| 67. JPY fractional amounts do not create invalid fractional balance | `100` | `100.4` | FAIL |
