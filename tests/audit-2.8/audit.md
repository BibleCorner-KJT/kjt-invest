# KJT Finance 2.8 — Accounting integrity audit

## Scope and verdict
Linux ZIP and Android APK app.js SHA-256: `58fae329a5fd204dba1dbc2a9bee47ccc18db1ddb20dc83a3ff35bd9f48f5b6d` (identical). Both Flatpak files exist but neither was unpacked; flatpak/ostree executables unavailable. Actual application JavaScript evaluated with startup disabled, minimal DOM stub and bundled sql-wasm.js with its embedded WASM binary. Synthetic databases only. The old asm harness ran 73 cases then exceeded the time limit; the WASM run completed all 95 cases. No app or personal data modified. No 2.5–2.7 packages provided. No GUI or live-device sync or full migration test. Two-database mergeDb tests are direct engine simulations.

85 historical tests: 69 passes, 15 failed assertions, 1 exception. Same pass count as 2.4. All original 67 pass. 10 additional checks: 4 passes (including an internal-vs-bank agreement characterization), 5 failed assertions, 1 exception. Total 95 checks: 73 pass, 20 failed assertions, 2 exceptions. Some tests encode stricter policy requirements and are not independent bugs. The internal-vs-bank check intentionally passes when it demonstrates that both internal calculations agree despite a known bank discrepancy; it is not a certification of accounting correctness.

Verdict: not ready as sole authoritative financial record; significant financial-integrity defects persist. Do not treat agreement of two calculations from the same data as reconciliation.

## P0: reproducible critical/high-risk findings

1. **Duplicate receiving-side transfer across devices** — `SYNC_SPEC` 5991–6019, `mergeDb` 6020–6094; uniqueness triggers 265–274. Two copies with distinct transaction UIDs but the same receiving-side bank reference merge into two transfers; receiving balance becomes 200 instead of 100. Sync bypasses bank-ID triggers and `always` key only uses import_id, not import_id2. Match canonical institution/account/leg/reference; preserve both legs and enforce uniqueness even during merges, with explicit conflict resolution. Reconcile evidence links after UID adoption.
2. **Same bank file blocks database synchronization** — `bank_files` unique digest index 289; `SYNC_SPEC` 5994 and `mergeDb` 6035–6055. Same digest with distinct UIDs causes UNIQUE constraint failed. Digest natural key is not used for normal subsequent sync. Use digest as an always-match key and verify bytes if conflict; test bidirectional convergence. The merge transaction rolls back rather than duplicating the file.
3. **Confirmed equal-nominal cross-currency transfer disappears** — `linkTransfer` 5470–5474, `commitImport` 4810–4822, `txEffect` 3286–3296. Sent CAD100, received USD100 (both recorded) -> receiving balance unknown because equal numeric amounts cause to_amount=NULL, even when currency differs. Preserve confirmed receiving amount regardless of numeric equality; use currency and actual source evidence. Same amount shortcut only valid when currency matches.
4. **Bank evidence lost from secondary ID during transfer linking** — `linkTransfer` 5474, import pairing 4810–4822. Confirmed destination MMEX transaction has import_id=mmex:2, import_id2=ref:b:1. Joining preserves mmex:2 as transfer's receiving reference instead of bank reference. Preserve both source identifiers and relink bank_lines to canonical transfer UID. Reimport should not duplicate or misclassify actual receipts.
5. **Reconciliation still assumes pending status** — `reconPeriods0` 5404–5433. Opening 1000, confirmed deposit 100, manual withdrawal 50: bank 1050 gives gap -50; bank 1100 gives gap 0 without independent evidence the withdrawal is pending. Implement explicit per-leg cleared/pending/unverified states and separate balances; preserve pending entries across anchors. A closing anchor 900 hides an earlier unconfirmed withdrawal 50 (book balance desired 850, shown 900). 
6. **Same-currency rules fabricate opposite-side posting timing** — `commitImport` 4795–4826, `txDay`, `ledgerOf` 3363. One confirmed bank leg adds 100 to receiving account or -100 to originating account without its evidence. Book projections must not masquerade as cleared amounts. Use a transfer-in-transit state/account; separate booking date for each leg.
7. **Transfer reversal conflict** — `commitImport` 4779–4782. User selects same for corrected +100 bank record formerly -100 transfer; both are retained, net 0 rather than 100. Resolve both legs atomically or require explicit conflict resolution; do not override user decision silently.
8. **Legacy undo remains unsupported safely** — `undoBatch` 6798–6816. Simulated v3 snapshot with edited joined transfer attempts to restore receiving bank line; new uniqueness constraint raises exception. Earlier 2.4 doubled balance. Do not report doubling as reproduced in 2.8; instead preflight or disable unsupported legacy snapshots. Verify actual migration and rollback in UI.

## P1: remaining issues

- `moneyNum` 4519–4537 strips misplaced signs and parentheses: 12-34, 12+34 -> 1234, (123 -> 123. Explicit grammar and locale/currency settings needed; 1,234 is ambiguous and may be 1.234 for three-decimal currencies. QIF missing amount and malformed MT940 record omitted from rejected list (`parseQif` 4539; `parseMt940` 6387). Report all rejects.
- `prepareImport` 4646–4744 accepts changed date within 3 days as same bank record; actual booking date must be authoritative or reviewed. Fixed 0.005 tolerance marks 1.231 KWD and 1.234 KWD equal and confirmLeg retains old amount (4745 onwards). Use exact minor units for all amount comparisons, including `findTransfers0` 5444, which groups values with toFixed(2), and avoid pairing unequal amounts without explicit fee/split handling.
- Older uncertain FX (to_est=2) is intentionally counted with review warnings (`txEffect` 3286). Do not certify balances until original records verified.
- `booksCheck` 3301–3331 is useful independent arithmetic, not durable journal: derives both sides from transaction register; categories' opposite postings implicit, no independent journal table. It can report zero bad and zero off with a 100 bank discrepancy (demonstrated). Unknown FX balances compare null==null and count as ok; show unverified separately, not as fully verified. It correctly detects same-currency unequal transfer amounts. Build actual journal/postings with per-currency integer minor units and balanced entries, source evidence, explicit clearing status, and independent statement reconciliation.
- Source-only risk: bank_lines batch_id remains local and tx_uid may become stale when UID changes during merge; import_batches not synchronized. General undo `applyDiff` 357–382 operates row-by-row without complete dependency graph; test transaction and transfer groups across concurrent edits. No full GUI test.
- Source improvements: `bank_files` stores original file in base64 with SHA-256 digest (`keepBankFile` 4945); `commitImport` uses per-line savepoints, records not-saved lines and preserves other lines. 2.8 uniqueness trigger restricts duplicates by account/leg, tested same bank ID within account and identical fingerprint in distinct accounts. Multi-account import queues ambiguous matches for review (4890–4910). Cross-currency rate-based matching added but requires stricter confirmation and handling of equal numerical amounts. These are improvements, not a guarantee of accurate reports.

## Release gate
Fix merge deduplication and digest conflicts, explicit per-leg status and transfer dates, preserve all evidence and currency amounts, safe legacy undo, strict format parsing, minor unit precision. Build independent journal and reconciliation and validate existing data against original statements. Run all regression/requirement checks plus complete migrations, live synchronization and GUI import. No personal data provided, so actual historical corruption remains unknown.

## Complete results

| # | Test | Expected | Actual | Result |
|---:|---|---|---|---|
| 1 | basic signed ledger control | 1050 | 1050 | PASS |
| 2 | credit balance control | -90 | -90 | PASS |
| 3 | credit statement positive asset preserved | 50 | 50 | PASS |
| 4 | same-day late imported transaction already included in closing balance | 900 | 900 | PASS |
| 5 | compare-only first statement mismatch listed | 1 | 1 | PASS |
| 6 | two comparison gaps not summed twice | -100 | -100 | PASS |
| 7 | distinct FITIDs same merchant same amount retained | 800 | 800 | PASS |
| 8 | repeat exact FITID across imports idempotent | 900 | 900 | PASS |
| 9 | duplicate FITID within single file idempotent | 900 | 900 | PASS |
| 10 | different FITID nearby amount does not mutate previous import | [100, 101] | [100, 101] | PASS |
| 11 | unmatched older transaction not dropped by last manual date | 850 | 850 | PASS |
| 12 | transfer linking preserves receiving posting date | 0 | 0 | PASS |
| 13 | FX incoming transfer matching uses receiving amount | 1 | 1 | PASS |
| 14 | FX without receiving amount not silently zero | null | null | PASS |
| 15 | CSV descending same-day running balance selects final | 900 | 900 | PASS |
| 16 | CSV invalid calendar date rejected | null | null | PASS |
| 17 | European amount grouped correctly | 1234.56 | 1234.56 | PASS |
| 18 | QIF repeated check number is not unique bank ID | 2 | 2 | PASS |
| 19 | confirmed manual transaction uses bank booking day | 1000 | 1000 | PASS |
| 20 | confirmed transfer destination uses actual booking day | 0 | 0 | PASS |
| 21 | explicit same transfer with corrected receiving amount | [72, "2026-11-04"] | [72, "2026-11-04"] | PASS |
| 22 | historical FX without actual received amount stays unknown despite live FX | null | null | PASS |
| 23 | known FX amount unaffected by updated FX rates | 70 | 70 | PASS |
| 24 | comparison then anchor with same discrepancy counted once | -100 | -100 | PASS |
| 25 | persistent comparison gap remains flagged at latest check | true | true | PASS |
| 26 | statement opening used for imported nonzero opening account | 900 | 900 | PASS |
| 27 | no-reference same-day independent files preserve both purchases | 800 | 800 | PASS |
| 28 | same FITID with changed amount is not silently classified as exact duplicate | false | false | PASS |
| 29 | same bank id on distinct transfer legs is scoped to its own account | 1 | 1 | PASS |
| 30 | undo simple import removes inserted transaction | 0 | 0 | PASS |
| 31 | undo older import does not delete unrelated reused row id | 1 | 1 | PASS |
| 32 | undo match preserves edits made after import | "Edited later" | "Edited later" | PASS |
| 33 | invalid transfer to nonexistent account rejected | true | true | PASS |
| 34 | account breakdown includes transfer on destination booking date | 100 | 100 | PASS |
| 35 | three-decimal currency balance exact | 1.234 | 1.234 | PASS |
| 36 | freezeTransfers never writes guessed receipt as actual | null | null | PASS |
| 37 | reference-free rows with distinct merchant branch IDs retained | 800 | 800 | PASS |
| 38 | MT940 opening plus rows validation passes balanced fixture | 900 | 900 | PASS |
| 39 | MT940 invalid statement closing rejected | null | null | PASS |
| 40 | OFX impossible date rejected | null | null | PASS |
| 41 | CSV invalid amount not silently dropped without rejection count | 1 | 1 | PASS |
| 42 | undo import after immediate later edit does not delete edited transaction | 1 | 1 | PASS |
| 43 | same FITID with reversed sign must be flagged | "maybe" | "maybe" | PASS |
| 44 | conflicting duplicate FITID within same file must be flagged | true | true | PASS |
| 45 | confirmed sign correction uses bank direction | 200 | 200 | PASS |
| 46 | undo must preserve edited statement balance | 950 | 950 | PASS |
| 47 | undo must preserve unrelated balance reusing deleted id | 700 | 700 | PASS |
| 48 | undo edited joined transfer must not resurrect its incoming leg | 100 | 100 | PASS |
| 49 | estimated received amount does not enter authoritative balance | null | null | PASS |
| 50 | confirmed incoming transfer retains exact three-decimal receipt | 1.234 | 1.234 | PASS |
| 51 | MT940 three-decimal amount retained | 1.234 | 1.234 | PASS |
| 52 | MT940 invalid booking date rejected | 0 | 0 | PASS |
| 53 | CSV malformed numeric expression rejected | null | null | PASS |
| 54 | CSV blank amount reported as rejected | 1 | 1 | PASS |
| 55 | statement check detects one thousandth discrepancy | true | true | PASS |
| 56 | bank opening balance alone imports with no transactions | 1000 | 1000 | PASS |
| 57 | confirmed legacy MMEX entry reimport idempotent | 1 | 1 | PASS |
| 58 | normal exact FITID repeats retain original raw lines | 2 | 2 | PASS |
| 59 | explicit same reference-free line is not duplicated | -100 | -100 | PASS |
| 60 | no-start equality is not flagged as verified | true | true | PASS |
| 61 | known pending withdrawal excluded from cleared reconciliation | 0 | 0 | PASS |
| 62 | three-decimal balance correction preserves amount | 0.003 | 0.003 | PASS |
| 63 | already confirmed MMEX entry cannot swallow distinct bank references | 2 | 2 | PASS |
| 64 | already confirmed expected rent cannot swallow distinct bank references | 2 | 2 | PASS |
| 65 | incoming FX transfer rule keeps actual bank receipt | 70 | 70 | PASS |
| 66 | no-reference reimport after explicit both-real choice presents second occurrence | 2 | 2 | PASS |
| 67 | JPY fractional amounts do not create invalid fractional balance | 100 | 100 | PASS |
| 68 | invalid amount with embedded minus rejected | null | 1234 | FAIL |
| 69 | invalid amount with embedded plus rejected | null | 1234 | FAIL |
| 70 | invalid amount with unmatched parenthesis rejected | null | 123 | FAIL |
| 71 | ambiguous comma three-decimal amount not silently interpreted as thousands | null | 1234 | FAIL |
| 72 | reimport changed bank booking date within 3 days flagged | true | false | FAIL |
| 73 | exact three-decimal manual confirmation adopts actual bank amount | 1.234 | 1.231 | FAIL |
| 74 | same-currency transfer rule does not claim money arrived before receiving bank line | 0 | 100 | FAIL |
| 75 | incoming same-currency transfer rule does not invent confirmed source date | 0 | -100 | FAIL |
| 76 | manual comparison cannot verify unexplained 50 difference using unrelated bank reference | 50 | 0 | FAIL |
| 77 | unconfirmed withdrawal actually reflected in bank statement should not create mismatch | 0 | -50 | FAIL |
| 78 | pending transaction before an imported closing anchor counts in book balance after cutoff | 850 | 900 | FAIL |
| 79 | legacy v3 undo protects joined transfer as a group | See fixture | "Error: This bank line is already in the app (the same bank id)." | ERROR |
| 80 | explicit bank sign reversal of transfer must not count both versions | 100 | 0 | FAIL |
| 81 | invalid MT940 amount rejected and reported | 1 | 0 | FAIL |
| 82 | QIF record lacking amount is reported | 1 | 0 | FAIL |
| 83 | new explicit estimated transfer excluded from ledger control | null | null | PASS |
| 84 | confirmed existing transfer receiving leg exact duplicate control | 100 | 100 | PASS |
| 85 | legacy estimated receiving amount is not silently included as actual | null | 70 | FAIL |
| 86 | books checker detects same-currency unequal transfer control | 1 | 1 | PASS |
| 87 | books check internal agreement despite missing $100 bank movement | {"bankGap": -100, "booksBad": 0, "booksOff": 0} | {"bankGap": -100, "booksBad": 0, "booksOff": 0} | PASS |
| 88 | unknown FX balance must not be counted as verified books agreement | false | true | FAIL |
| 89 | confirmed equal-nominal cross-currency transfer retains receiving amount | 100 | null | FAIL |
| 90 | three-decimal unequal movements not suggested as same-currency transfer | 0 | 1 | FAIL |
| 91 | bank reference trigger rejects duplicate within one account | 1 | 1 | PASS |
| 92 | same fingerprint in two distinct accounts allowed | 2 | 2 | PASS |
| 93 | merge does not duplicate same receiving-only bank reference | 100 | 200 | FAIL |
| 94 | merging same bank file digest twice is idempotent | See fixture | "Error: UNIQUE constraint failed: bank_files.digest" | ERROR |
| 95 | same-currency manual transfer link preserves destination bank reference stored in secondary slot | "ref:b:1" | "mmex:2" | FAIL |
