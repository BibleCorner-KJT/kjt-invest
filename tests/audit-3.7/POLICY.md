# Audit 3.7 cases: results in 3.8

- Banking 92/95 · reporting 57/57 · 3.6 follow-up 26/26 · 3.7 reports 43/44 (218/222).
- The four that differ are owner policy, not defects:
  - Banking #61 and #78: only entries marked pending are pending (strict rule chosen by the owner). Explicit `clr='p'` versions pass.
  - Banking #73 (KWD 1.231 typed / 1.234 at the bank): the import asks "the same, or both real?"; the harness gives no answer, so both stay.
  - "tax GIC interest should be interest, not dividends" ([240, 0]) contradicts the next case, "tax scheduled unconfirmed GIC amounts excluded from actual income" (0). Reports are cash basis: a GIC schedule with no deposit is not money received. The tax report lists it on its own line, "GIC and bond interest earned, not seen in your accounts", and never as dividends.

Run each: `node <name>-harness.cjs /path/to/www`.
