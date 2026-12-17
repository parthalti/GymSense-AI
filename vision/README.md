# GymSense AI vision: current capability and model roadmap

## What runs in the browser

GymSense AI uses Google's pre-trained MediaPipe Pose Landmarker and Hand Landmarker. The project does **not** currently train or fine-tune a GymSense neural network. The app extracts pose landmarks locally and applies exercise-specific angle proxies, median smoothing and a debounced repetition state machine.

Camera video is processed in the browser and is not uploaded by the workout component. The exercise catalog is metadata and pose-angle configuration; it is not a trained classifier.

## Exercise catalog

The workout selector now groups 36 movements into lower body, upper body, and core/conditioning categories. Examples include squats, lunges, deadlifts, hip thrusts, calf raises, push-ups, curls, presses, rows, pull-ups, crunches, mountain climbers and jumping jacks.

Each entry defines:
- a pose-angle proxy (knee, elbow, hip, shoulder or ankle),
- exploratory down/up thresholds,
- a recommended camera orientation and basic camera-placement guidance,
- a short visibility/setup note,
- an explicit UI label distinguishing rep estimates from timed-hold estimates.

The live workout also displays landmark visibility and a neutral angle-based cue. Selected unilateral movements expose independent left/right angle estimates. These are visibility and geometry signals only; they do not certify correct technique.

A shared angle proxy is not a complete movement model. Some exercises require equipment, bar/cable tracking, floor contact, alternating-limb logic, or a different camera view. Those aspects are not detected reliably by this version. The catalog must not be described as validated support for every gym movement.

## Accuracy and limitations

- A five-sample median filter reduces short-lived angle spikes.
- Landmark visibility is checked before an angle is used.
- Repetitions are counted only after sustained transitions through exercise-specific thresholds.
- Camera placement, occlusion, lighting, body orientation, model confidence and individual movement patterns can affect results.
- Rep counts and form cues are informational estimates, not guaranteed measurements, medical advice, or a safety assessment.
- Load, equipment setup, bar path, balance, pain, and injury risk are not inferred.

Threshold values are initial engineering defaults, not clinically validated or individually calibrated values. Do not claim a percentage accuracy without a representative, independently reviewed evaluation.

## Tests

From the frontend directory:

```bash
npm test
npm run build
```

The catalog tests verify unique exercise names, required metadata, threshold ordering, visibility handling and basic angle geometry. They are software tests, not evidence of real-world exercise accuracy.

## Responsible model-training roadmap

A genuine temporal model would require a suitable, lawfully obtained, consented and independently reviewed dataset of pose-landmark sequences. It should include multiple camera views and participants, varied conditions, non-repetition examples, and reliable labels. Evaluation must split by participant/session so adjacent frames from one recording cannot leak into both training and test sets.

Do not collect biometric or exercise data from minors. Do not ask users to export workout data for model training. Do not store raw camera footage by default. Any future research study needs an appropriate adult-participant consent process, privacy review, secure storage and a clear deletion process.

Until an appropriate dataset and held-out evaluation exist, improve deterministic logic with synthetic/unit tests and describe the feature honestly as MediaPipe-based pose estimation with experimental rep counting. Do not claim that a new GymSense model has been trained.
