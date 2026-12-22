"""Display live workflow events in the recording without printing provider responses."""

import json
import sys


def describe(row):
    event = row["event"]
    if event == "shift.started":
        return f'PID {row["pid"]}  {row["model"]}'
    if event in {"omega.resume", "omega.checkpoint"}:
        return f'done {", ".join(row["done"])}  ->  {", ".join(row["next"]) or "complete"}'
    if event == "pytest.finished":
        return f'{row["summary"]}  coverage {row["before"]:.1f}% -> {row["after"]:.1f}%'
    if event == "shift.finished":
        return f'verified {row["verified"]}  failed {row["failed"]}'
    return row.get("file") or row.get("case") or row.get("caseId") or row.get("status", "")


for line in sys.stdin:
    if line.startswith("{"):
        record = json.loads(line)
        print(f'{record["time"][11:19]}  {record["event"]:<22}  {describe(record)}')
    elif line.startswith("Killed PID "):
        print(f"\nSIGKILL   {line.strip()}\n")
    elif line.startswith("Recovery verified."):
        print("\nRecovery verified. One plan, one review commit.")
