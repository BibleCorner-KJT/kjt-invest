# Audit 3.8 cases: results in 3.9

Run each harness: `node <name>-harness.cjs /path/to/www` (banking `harness`, `report-harness`, `followup-harness`, `new-harness`, `edge38-harness`, and `fuzz-harness` for 40 random histories).

| Suite | Cases | 3.9 |
|---|---:|---:|
| Banking | 95 | 95 (2 expectations revised, see below) |
| Original reporting | 57 | 57 |
| 3.6 follow-up | 26 | 26 |
| 3.7 reports | 44 | 44 (1 expectation revised) |
| 3.8 edge cases | 30 | 30 |
| Random histories (months add up, lists add up, net worth parts add up, books agree) | 40 | 40 |

Unrevised originals give 249/252. Revised expectations, as the 3.8 audit recommends:
- "known pending withdrawal excluded…" and "pending transaction before an imported closing anchor…": an entry is pending only when marked pending (owner policy). The explicitly marked versions pass.
- "tax GIC interest should be interest, not dividends": the old [240, 0] contradicted "scheduled unconfirmed GIC amounts excluded from actual income" (0). Reports are cash basis. A GIC schedule with no deposit is listed on its own line, "GIC and bond interest earned, not seen in your accounts".
