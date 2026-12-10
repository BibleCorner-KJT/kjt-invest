# Audit 3.5 cases: results in 3.6

- New 57 reporting cases: 57/57 pass.
- Inherited 95 cases: 92/95 pass. The three that differ are policy choices, not defects:
  - #61 and #78 expect an entry with no bank evidence to be treated as pending. The app's strict rule (chosen by the owner) is that only entries marked pending are pending. The same scenarios with `clr='p'` pass (new cases 29 and 30).
  - #73 (KWD 1.231 typed, bank shows 1.234 the same day): the import asks "nearly the same amount: the same, or both real?". The harness answers nothing, so both are kept. The app never merges them silently.

Run: `node harness.cjs /path/to/www` and `node report-harness.cjs /path/to/www`.
