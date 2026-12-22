# Night Shift morning report · nightshift-20261221

**Shift status** — Six-hour window in progress

| Case | Python verification | Coverage (lines + branches) | SonarQube branch gate | Review commit |
| --- | --- | --- | --- | --- |
| empty-batch | 3 passed in 0.06s | 52.00% → 60.00% | NOT_CONFIGURED | nightshift/nightshift-20261221-1 at `7d56fe2f8fdc` |

## Test plans and evidence

- **nightshift-20261221-1** · 2026-12-21T09:13:13.195Z
  - Assert that batch_count(0, 4) returns 0. Cover line 13 and branch [12,13] for zero items returning 0.
  - `shift_tests/test_empty_batch.py` · lines 9/15 → 10/15 · branches 4/10 → 5/10.
  - SonarQube: SONAR_TOKEN and SONAR_PROJECT_KEY are required.

## Unresolved work

- Invalid capacity or count (queued).
- Medium and heavy weight boundaries (queued).
- Remote destination surcharge (queued).
- Invalid parcel weights (queued).
- nightshift-20261221-1: SonarQube status NOT_CONFIGURED. SONAR_TOKEN and SONAR_PROJECT_KEY are required.

Runtime evidence is in the adjacent `shift.jsonl` and job directories.
