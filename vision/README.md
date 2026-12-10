# Vision model evaluation and training plan

## What runs today

The browser downloads Google's pre-trained MediaPipe Pose Landmarker and Hand Landmarker. GymSense does **not** currently train or fine-tune those foundation models. It uses pose landmarks and hand landmarks locally, then applies GymSense angle thresholds and gesture rules. This distinction matters: changing thresholds is calibration, not model training.

## Accuracy work already applied

- Rep-angle estimates now average both sides when both are visible instead of selecting the smaller angle. This reduces over-counting caused by one noisy side.
- The rep counter still uses simple thresholds and is experimental. It can be affected by camera angle, occlusion, lighting, clothing, and individual movement patterns.
- Never present a rep estimate as guaranteed accurate or as a safety/medical assessment.

## Collecting a useful evaluation dataset

Before training anything, collect labelled landmark data from consenting volunteers. Store landmark coordinates/features and labels only; do not save raw camera video by default. Use a clear consent notice and allow participants to opt out.

Each CSV row represents one sampled frame and must contain:
- `session_id`: random session identifier, not a person's name or email.
- `exercise`: `Squat`, `Push-up`, or `Bicep curl`.
- `timestamp`: seconds from the start of that capture.
- `angle`: the joint angle calculated by the current counter.
- `visible`: whether the required landmarks passed the visibility check.
- `ground_truth_rep`: 1 only on the frame where a completed rep is manually labelled; otherwise 0.

Collect varied camera distances, viewpoints, lighting, clothing, and body proportions. Include incomplete/ambiguous movements as negative examples. Have labels reviewed; do not label from the model's own predictions.

## Evaluate before tuning

Run from the repository root:

```bash
python vision/evaluation/evaluate_rep_counter.py path/to/labelled_frames.csv
```

The evaluator reports precision, recall, and F1 by exercise, matching predicted rep events to manually labelled events within one second by default. Use separate people/sessions for development and final evaluation; never split adjacent frames randomly across train and test, because that leaks nearly identical frames.

A model change should be accepted only if it improves held-out results for each exercise without creating a material regression in another exercise. Report sample size and per-exercise metrics; do not claim a universal accuracy percentage from a small sample.

## When actual model training is justified

Only after enough reviewed, diverse, consented landmark sequences exist should we train a small temporal exercise/phase classifier. Split by participant, compare against the current threshold baseline, and keep the test participants fully unseen. The current app has no labelled dataset, so training now would produce an unvalidated model and misleading accuracy claims.
