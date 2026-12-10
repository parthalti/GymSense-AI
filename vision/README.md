# Vision model evaluation and training plan

## What runs today

The browser downloads Google's pre-trained MediaPipe Pose Landmarker and Hand Landmarker. GymSense does **not** currently train or fine-tune those foundation models. It uses pose landmarks and hand landmarks locally, then applies GymSense angle thresholds and gesture rules. This distinction matters: changing thresholds is calibration, not model training.

## Accuracy work already applied

- Rep-angle estimates now average both sides when both are visible instead of selecting the smaller angle. This reduces over-counting caused by one noisy side.
- The rep counter still uses simple thresholds and is experimental. It can be affected by camera angle, occlusion, lighting, clothing, and individual movement patterns.
- Never present a rep estimate as guaranteed accurate or as a safety/medical assessment.

## Collecting a useful evaluation dataset

The Workout Studio includes an optional **Research Export** panel. It is disabled by default and requires an explicit adult-only consent confirmation. It samples the active exercise's joint angle and visibility locally in the browser, at roughly four samples per second. It does not record camera video, names, email addresses, account IDs, or upload data to the API. The user must manually mark completed repetitions and explicitly export a CSV; closing the page before export discards the in-memory capture.

Use this feature only with consenting adult volunteers (18+) who understand what is being collected. Do not collect data from minors. Participation must be voluntary, and a participant can stop capture at any time. Do not pressure anyone to exercise or complete a target. The export contains a random capture ID, exercise label, elapsed timestamp, joint angle, visibility flag, and a manually marked rep event.

Each CSV row represents one sampled frame and must contain:
- `session_id`: random session identifier, not a person's name or email.
- `exercise`: `Squat`, `Push-up`, or `Bicep curl`.
- `timestamp`: seconds from the start of that capture.
- `angle`: the joint angle calculated by the current counter.
- `visible`: whether the required landmarks passed the visibility check.
- `ground_truth_rep`: 1 only on the latest visible sample when the participant/reviewer presses **Mark completed rep**; otherwise 0. Review the exported labels before evaluation.

Collect varied camera distances, viewpoints, lighting, and clothing only where participants have freely consented. Include ordinary non-rep movement and incomplete cycles as negative examples. Have labels reviewed; do not label from the model's own predictions. Do not store the exported CSV in a public repository or share it without the participants' permission.

## Evaluate before tuning

Run from the repository root:

```bash
python vision/evaluation/evaluate_rep_counter.py path/to/labelled_frames.csv
```

The evaluator reports precision, recall, and F1 by exercise, matching predicted rep events to manually labelled events within one second by default. Use separate people/sessions for development and final evaluation; never split adjacent frames randomly across train and test, because that leaks nearly identical frames.

A model change should be accepted only if it improves held-out results for each exercise without creating a material regression in another exercise. Report sample size and per-exercise metrics; do not claim a universal accuracy percentage from a small sample.


Before running the event evaluator, validate the export:

```bash
python vision/evaluation/validate_dataset.py path/to/gymsense-anonymous-angle-labels.csv
```

The validator checks the required schema, supported exercise names, finite timestamps, angle bounds, binary visibility/rep labels, and duplicate session/exercise/timestamp samples. It reports per-exercise sample counts, visibility, label balance, and session counts. A file can be structurally valid yet still be too small for a meaningful evaluation: the report distinguishes basic baseline-evaluation readiness from a basic session-held-out check (at least two distinct sessions for each included exercise). Two sessions are only a minimum sanity check, not evidence of broad generalization. Keep the CSV local/private; do not commit participant data.

## When actual model training is justified

Only after enough reviewed, diverse, consented landmark sequences exist should we train a small temporal exercise/phase classifier. Split by participant, compare against the current threshold baseline, and keep the test participants fully unseen. The current app has no labelled dataset, so training now would produce an unvalidated model and misleading accuracy claims.


## Offline threshold calibration experiment

After validating a reviewed CSV, run the exploratory sweep:

```bash
python vision/evaluation/sweep_rep_thresholds.py path/to/gymsense-anonymous-angle-labels.csv
```

The tool compares nearby down/up angle thresholds with the current baseline and reports precision, recall, F1, and TP/FP/FN counts per exercise. Narrow the search with `--exercise Squat`, adjust the search with `--range-degrees 10 --step-degrees 5`, or change event matching tolerance with `--tolerance-seconds 1.0`.

This is a diagnostic, not an automatic model update. Because the sweep selects thresholds using the supplied labels, its best score is exploratory and optimistic. Do not copy the selected values into the live app unless they also perform well on separate, participant-held-out sessions. Keep all participant CSVs local and private.
