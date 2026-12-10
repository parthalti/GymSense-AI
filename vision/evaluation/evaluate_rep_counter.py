#!/usr/bin/env python3
"""Evaluate angle-based rep events against manually labelled landmark exports.

CSV columns:
  session_id,exercise,timestamp,angle,visible,ground_truth_rep
One row per sampled frame. ground_truth_rep is 1 only on the frame where a
human annotator marks a completed repetition. Keep sessions/participants
separate when collecting train/validation/test data.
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


@dataclass
class Counts:
    tp: int = 0
    fp: int = 0
    fn: int = 0


def predicted_events(rows: list[dict[str, str]]) -> list[float]:
    exercise = rows[0]["exercise"]
    down_threshold, up_threshold = THRESHOLDS[exercise]
    phase = "up"
    events: list[float] = []
    for row in rows:
        if row["visible"].strip().lower() not in {"1", "true", "yes"}:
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
    counts = Counts()
    unmatched = list(actual)
    for event in predicted:
        candidates = [(abs(event - truth), i) for i, truth in enumerate(unmatched)]
        candidates = [item for item in candidates if item[0] <= tolerance]
        if candidates:
            _, index = min(candidates)
            unmatched.pop(index)
            counts.tp += 1
        else:
            counts.fp += 1
    counts.fn = len(unmatched)
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("--tolerance-seconds", type=float, default=1.0)
    args = parser.parse_args()
    grouped: dict[tuple[str, str], list[dict[str, str]]] = defaultdict(list)
    with args.csv_file.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if row["exercise"] not in THRESHOLDS:
                raise SystemExit(f"Unsupported exercise: {row['exercise']}")
            grouped[(row["session_id"], row["exercise"])].append(row)

    totals: dict[str, Counts] = defaultdict(Counts)
    for (_, exercise), rows in grouped.items():
        rows.sort(key=lambda item: float(item["timestamp"]))
        predicted = predicted_events(rows)
        actual = [float(row["timestamp"]) for row in rows
                  if row["ground_truth_rep"].strip().lower() in {"1", "true", "yes"}]
        result = match_events(predicted, actual, args.tolerance_seconds)
        total = totals[exercise]
        total.tp += result.tp
        total.fp += result.fp
        total.fn += result.fn

    print("Exercise | Precision | Recall | F1 | TP | FP | FN")
    for exercise, counts in sorted(totals.items()):
        precision = counts.tp / (counts.tp + counts.fp) if counts.tp + counts.fp else 0.0
        recall = counts.tp / (counts.tp + counts.fn) if counts.tp + counts.fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        print(f"{exercise} | {precision:.3f} | {recall:.3f} | {f1:.3f} | "
              f"{counts.tp} | {counts.fp} | {counts.fn}")


if __name__ == "__main__":
    main()
