#!/usr/bin/env python3
"""Explore nearby rep-angle thresholds on manually labelled CSV data.

This is an offline diagnostic only: it never changes the app's live thresholds.
Use participant/session-held-out data for final comparisons; tuning and scoring
on the same CSV is exploratory and will overestimate generalization.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from evaluate_rep_counter import (
    THRESHOLDS, Counts, load_groups, match_events,
)


def predict(rows: list[dict[str, str]], down: float, up: float) -> list[float]:
    phase = "up"
    events: list[float] = []
    for row in sorted(rows, key=lambda item: float(item["timestamp"])):
        if row["visible"].strip().lower() not in {"1", "true", "yes"}:
            continue
        angle = float(row["angle"])
        timestamp = float(row["timestamp"])
        if angle < down:
            phase = "down"
        elif angle > up and phase == "down":
            phase = "up"
            events.append(timestamp)
    return events


def score(groups: dict, exercise: str, down: float, up: float,
          tolerance: float) -> Counts:
    total = Counts()
    for (_, name), rows in groups.items():
        if name != exercise:
            continue
        predicted = predict(rows, down, up)
        actual = [float(row["timestamp"]) for row in rows
                  if row["ground_truth_rep"].strip().lower() in {"1", "true", "yes"}]
        total.add(match_events(predicted, actual, tolerance))
    return total


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("--exercise", choices=sorted(THRESHOLDS))
    parser.add_argument("--tolerance-seconds", type=float, default=1.0)
    parser.add_argument("--range-degrees", type=int, default=10,
                        help="Search +/- this many degrees around each baseline threshold")
    parser.add_argument("--step-degrees", type=int, default=5)
    args = parser.parse_args()
    if args.tolerance_seconds < 0 or args.range_degrees < 0 or args.step_degrees <= 0:
        parser.error("tolerance/range must be >= 0 and step must be > 0")
    try:
        groups = load_groups(args.csv_file)
    except (OSError, ValueError) as exc:
        parser.exit(2, f"ERROR: {exc}\n")

    exercises = [args.exercise] if args.exercise else sorted(
        {name for _, name in groups}
    )
    print("Offline threshold sweep — exploratory, not a production setting")
    print("Exercise | baseline (down,up) | best (down,up) | P | R | F1 | TP FP FN")
    for exercise in exercises:
        if not any(name == exercise for _, name in groups):
            print(f"{exercise}: no labelled rows; skipped")
            continue
        base_down, base_up = THRESHOLDS[exercise]
        offsets = range(-args.range_degrees, args.range_degrees + 1, args.step_degrees)
        candidates = []
        for down_delta in offsets:
            for up_delta in offsets:
                down, up = base_down + down_delta, base_up + up_delta
                if down >= up:
                    continue
                counts = score(groups, exercise, down, up, args.tolerance_seconds)
                precision, recall, f1 = counts.metrics()
                # Prefer thresholds nearer the existing baseline when F1 ties.
                distance = abs(down_delta) + abs(up_delta)
                candidates.append((f1, precision, recall, -distance, down, up, counts))
        baseline = score(groups, exercise, base_down, base_up, args.tolerance_seconds)
        if not candidates:
            print(f"{exercise}: no valid threshold candidates")
            continue
        best = max(candidates, key=lambda item: item[:4])
        p, r, f1 = best[1], best[2], best[0]
        c = best[6]
        print(f"{exercise} | ({base_down:.0f},{base_up:.0f}) | "
              f"({best[4]:.0f},{best[5]:.0f}) | {p:.3f} | {r:.3f} | "
              f"{f1:.3f} | {c.tp} {c.fp} {c.fn}")
        bp, br, bf = baseline.metrics()
        print(f"  Existing baseline: P={bp:.3f} R={br:.3f} F1={bf:.3f} "
              f"TP={baseline.tp} FP={baseline.fp} FN={baseline.fn}")
    print("Do not copy the best thresholds into the app based on this same-data "
          "sweep. Confirm them on separate unseen participant sessions first.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
