#!/usr/bin/env python3
"""Evaluate angle-based rep events against manually labelled CSV exports.

CSV columns: session_id,exercise,timestamp,angle,visible,ground_truth_rep.
Each positive label marks one completed repetition. Sessions must remain
separate when creating train/validation/test splits.
"""
from __future__ import annotations

import argparse
import csv
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

THRESHOLDS = {
    "Squat": (112.0, 155.0),
    "Push-up": (100.0, 155.0),
    "Bicep curl": (65.0, 145.0),
}
TRUE_VALUES = {"1", "true", "yes"}
FALSE_VALUES = {"0", "false", "no"}
REQUIRED = {"session_id", "exercise", "timestamp", "angle", "visible", "ground_truth_rep"}


@dataclass
class Counts:
    tp: int = 0
    fp: int = 0
    fn: int = 0

    def add(self, other: "Counts") -> None:
        self.tp += other.tp
        self.fp += other.fp
        self.fn += other.fn

    def metrics(self) -> tuple[float, float, float]:
        precision = self.tp / (self.tp + self.fp) if self.tp + self.fp else 0.0
        recall = self.tp / (self.tp + self.fn) if self.tp + self.fn else 0.0
        f1 = (2 * precision * recall / (precision + recall)
              if precision + recall else 0.0)
        return precision, recall, f1


def predicted_events(rows: list[dict[str, str]]) -> list[float]:
    if not rows:
        return []
    exercise = rows[0]["exercise"]
    if exercise not in THRESHOLDS:
        raise ValueError(f"Unsupported exercise: {exercise}")
    down_threshold, up_threshold = THRESHOLDS[exercise]
    phase = "up"
    events: list[float] = []
    for row in sorted(rows, key=lambda item: float(item["timestamp"])):
        if row["visible"].strip().lower() not in TRUE_VALUES:
            continue
        angle = float(row["angle"])
        timestamp = float(row["timestamp"])
        if angle < down_threshold:
            phase = "down"
        elif angle > up_threshold and phase == "down":
            phase = "up"
            events.append(timestamp)
    return events


def match_events(predicted: list[float], actual: list[float], tolerance: float) -> Counts:
    """One-to-one, order-preserving event matching within the time tolerance."""
    if tolerance < 0:
        raise ValueError("tolerance must be >= 0")
    predictions = sorted(predicted)
    truths = sorted(actual)
    counts = Counts()
    i = j = 0
    while i < len(predictions) and j < len(truths):
        delta = predictions[i] - truths[j]
        if abs(delta) <= tolerance:
            counts.tp += 1
            i += 1
            j += 1
        elif delta < -tolerance:
            counts.fp += 1
            i += 1
        else:
            counts.fn += 1
            j += 1
    counts.fp += len(predictions) - i
    counts.fn += len(truths) - j
    return counts


def load_groups(path: Path) -> dict[tuple[str, str], list[dict[str, str]]]:
    grouped: dict[tuple[str, str], list[dict[str, str]]] = defaultdict(list)
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        missing = REQUIRED - set(reader.fieldnames or [])
        if missing:
            raise ValueError("Missing required columns: " + ", ".join(sorted(missing)))
        for line, row in enumerate(reader, start=2):
            session = (row.get("session_id") or "").strip()
            exercise = (row.get("exercise") or "").strip()
            if not session:
                raise ValueError(f"Row {line}: empty session_id")
            if exercise not in THRESHOLDS:
                raise ValueError(f"Row {line}: unsupported exercise {exercise!r}")
            try:
                timestamp = float(row["timestamp"])
                angle = float(row["angle"])
            except (TypeError, ValueError):
                raise ValueError(f"Row {line}: timestamp and angle must be numeric") from None
            if not (0 <= timestamp < float("inf")) or not (0 <= angle <= 180):
                raise ValueError(f"Row {line}: timestamp/angle outside valid range")
            visible = row["visible"].strip().lower()
            label = row["ground_truth_rep"].strip().lower()
            if visible not in TRUE_VALUES | FALSE_VALUES:
                raise ValueError(f"Row {line}: invalid visible value")
            if label not in TRUE_VALUES | FALSE_VALUES:
                raise ValueError(f"Row {line}: invalid ground_truth_rep value")
            grouped[(session, exercise)].append(row)
    if not grouped:
        raise ValueError("CSV contains no data rows")
    return grouped


def evaluate_groups(grouped: dict[tuple[str, str], list[dict[str, str]]],
                    tolerance: float) -> dict:
    per_session: dict[tuple[str, str], Counts] = {}
    per_exercise: dict[str, Counts] = defaultdict(Counts)
    overall = Counts()
    for key, rows in sorted(grouped.items()):
        predictions = predicted_events(rows)
        actual = [float(row["timestamp"]) for row in rows
                  if row["ground_truth_rep"].strip().lower() in TRUE_VALUES]
        counts = match_events(predictions, actual, tolerance)
        per_session[key] = counts
        per_exercise[key[1]].add(counts)
        overall.add(counts)
    return {"per_session": per_session, "per_exercise": dict(per_exercise),
            "overall": overall}


def format_counts(label: str, counts: Counts) -> str:
    precision, recall, f1 = counts.metrics()
    return (f"{label:<24} {precision:>9.3f} {recall:>7.3f} {f1:>7.3f} "
            f"{counts.tp:>5} {counts.fp:>5} {counts.fn:>5}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("--tolerance-seconds", type=float, default=1.0)
    args = parser.parse_args()
    if args.tolerance_seconds < 0:
        parser.error("--tolerance-seconds must be >= 0")
    try:
        grouped = load_groups(args.csv_file)
        report = evaluate_groups(grouped, args.tolerance_seconds)
    except (OSError, ValueError, KeyError) as exc:
        parser.exit(2, f"ERROR: {exc}\n")

    print(f"Event tolerance: {args.tolerance_seconds:.3f}s")
    print("Scope                    Precision  Recall      F1    TP    FP    FN")
    for (session, exercise), counts in report["per_session"].items():
        print(format_counts(f"{exercise} / {session}", counts))
    print("-" * 68)
    for exercise, counts in sorted(report["per_exercise"].items()):
        print(format_counts(f"{exercise} total", counts))
    print(format_counts("MICRO overall", report["overall"]))
    print("Note: results describe only the supplied labelled sessions; they do not "
          "establish performance on unseen participants.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
