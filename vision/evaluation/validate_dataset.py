#!/usr/bin/env python3
"""Validate a GymSense research-export CSV without modifying or training on it."""
from __future__ import annotations

import argparse
import csv
import math
from collections import Counter, defaultdict
from pathlib import Path

REQUIRED = (
    "session_id", "exercise", "timestamp", "angle", "visible", "ground_truth_rep"
)
EXERCISES = {"Squat", "Push-up", "Bicep curl"}
TRUE_VALUES = {"1", "true", "yes"}
FALSE_VALUES = {"0", "false", "no"}


def validate_csv(path: Path) -> dict:
    errors: list[str] = []
    warnings: list[str] = []
    stats: dict[str, dict] = defaultdict(lambda: {
        "rows": 0, "sessions": set(), "visible": 0, "invisible": 0,
        "positive_labels": 0, "negative_labels": 0,
    })
    seen: set[tuple[str, str, float]] = set()
    valid_rows = 0

    try:
        handle = path.open(newline="", encoding="utf-8-sig")
    except OSError as exc:
        return {"errors": [f"Cannot open CSV: {exc}"], "warnings": [],
                "valid_rows": 0, "exercises": {}, "evaluation_ready": False,
                "held_out_ready": False}

    with handle:
        reader = csv.DictReader(handle)
        headers = reader.fieldnames or []
        missing = [column for column in REQUIRED if column not in headers]
        if missing:
            errors.append("Missing required columns: " + ", ".join(missing))
            return {"errors": errors, "warnings": warnings, "valid_rows": 0,
                    "exercises": {}, "evaluation_ready": False,
                    "held_out_ready": False}

        for line_number, row in enumerate(reader, start=2):
            row_errors: list[str] = []
            session_id = (row.get("session_id") or "").strip()
            exercise = (row.get("exercise") or "").strip()
            if not session_id:
                row_errors.append("empty session_id")
            if exercise not in EXERCISES:
                row_errors.append(f"unsupported exercise {exercise!r}")

            try:
                timestamp = float(row.get("timestamp", ""))
                if not math.isfinite(timestamp) or timestamp < 0:
                    raise ValueError
            except (TypeError, ValueError):
                timestamp = None
                row_errors.append("timestamp must be a finite number >= 0")

            try:
                angle = float(row.get("angle", ""))
                if not math.isfinite(angle) or not 0 <= angle <= 180:
                    raise ValueError
            except (TypeError, ValueError):
                row_errors.append("angle must be a finite number from 0 to 180")

            visible_text = (row.get("visible") or "").strip().lower()
            label_text = (row.get("ground_truth_rep") or "").strip().lower()
            if visible_text not in TRUE_VALUES | FALSE_VALUES:
                row_errors.append("visible must be 0/1, true/false, or yes/no")
            if label_text not in TRUE_VALUES | FALSE_VALUES:
                row_errors.append("ground_truth_rep must be 0/1, true/false, or yes/no")

            if session_id and exercise in EXERCISES and timestamp is not None:
                key = (session_id, exercise, timestamp)
                if key in seen:
                    row_errors.append("duplicate session/exercise/timestamp")
                seen.add(key)

            if row_errors:
                errors.append(f"Row {line_number}: " + "; ".join(row_errors))
                continue

            valid_rows += 1
            item = stats[exercise]
            item["rows"] += 1
            item["sessions"].add(session_id)
            if visible_text in TRUE_VALUES:
                item["visible"] += 1
            else:
                item["invisible"] += 1
            if label_text in TRUE_VALUES:
                item["positive_labels"] += 1
            else:
                item["negative_labels"] += 1

    if valid_rows == 0 and not errors:
        errors.append("CSV contains a header but no data rows")

    exercise_report = {}
    evaluation_ready = bool(stats)
    held_out_ready = bool(stats)
    for exercise, item in sorted(stats.items()):
        sessions = len(item["sessions"])
        positives = item["positive_labels"]
        negatives = item["negative_labels"]
        if positives == 0 or negatives == 0:
            evaluation_ready = False
            warnings.append(
                f"{exercise}: needs both positive and negative labels for baseline evaluation"
            )
        if sessions < 2:
            held_out_ready = False
            warnings.append(
                f"{exercise}: only {sessions} session(s); at least 2 distinct sessions "
                "are needed for a basic session-held-out check"
            )
        exercise_report[exercise] = {
            **{key: item[key] for key in (
                "rows", "visible", "invisible", "positive_labels", "negative_labels"
            )},
            "sessions": sessions,
            "positive_label_percent": round(100 * positives / item["rows"], 2),
        }

    if errors:
        evaluation_ready = False
        held_out_ready = False

    return {
        "errors": errors,
        "warnings": warnings,
        "valid_rows": valid_rows,
        "exercises": exercise_report,
        "evaluation_ready": evaluation_ready,
        "held_out_ready": held_out_ready,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    args = parser.parse_args()
    report = validate_csv(args.csv_file)

    print(f"Valid rows: {report['valid_rows']}")
    for exercise, item in report["exercises"].items():
        print(
            f"{exercise}: {item['rows']} rows, {item['sessions']} session(s), "
            f"{item['visible']} visible, {item['invisible']} invisible, "
            f"{item['positive_labels']} positive / {item['negative_labels']} negative "
            f"labels ({item['positive_label_percent']}% positive)"
        )
    for error in report["errors"]:
        print(f"ERROR: {error}")
    for warning in report["warnings"]:
        print(f"WARNING: {warning}")

    print("Baseline evaluation ready:", "YES" if report["evaluation_ready"] else "NO")
    print("Basic session-held-out check ready:", "YES" if report["held_out_ready"] else "NO")
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
