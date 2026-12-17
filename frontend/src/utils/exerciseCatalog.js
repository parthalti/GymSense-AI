/**
 * Exercise metadata and pose metrics for GymSense AI.
 * These are camera-based estimates, not validated coaching or medical assessments.
 * Equipment/load, balance, range-of-motion quality and safety cannot be inferred
 * reliably from a single RGB webcam.
 */
export const EXERCISE_CATEGORIES = [
  { name: "Lower body", items: [
    { name: "Squat", metric: "knee", down: 112, up: 155, view: "side", cue: "Keep your whole body visible; use a side or 45° view." },
    { name: "Goblet squat", metric: "knee", down: 112, up: 155, view: "side", cue: "Pose estimate only; the camera cannot assess dumbbell load." },
    { name: "Bodyweight squat", metric: "knee", down: 112, up: 155, view: "side", cue: "Keep your whole body visible." },
    { name: "Reverse lunge", metric: "knee", trackSides: true, down: 105, up: 155, view: "side", cue: "Keep the front knee and hip visible." },
    { name: "Forward lunge", metric: "knee", trackSides: true, down: 105, up: 155, view: "side", cue: "Keep the front knee and hip visible." },
    { name: "Walking lunge", metric: "knee", trackSides: true, down: 105, up: 155, view: "side", cue: "Counts visible knee cycles; stepping detection is not validated." },
    { name: "Split squat", metric: "knee", trackSides: true, down: 105, up: 155, view: "side", cue: "Keep the working leg visible." },
    { name: "Step-up", metric: "knee", trackSides: true, down: 105, up: 155, view: "side", cue: "Step height and balance are not assessed." },
    { name: "Romanian deadlift", metric: "hip", down: 105, up: 155, view: "side", cue: "Hip-angle estimate only; keep shoulders, hips and knees visible." },
    { name: "Deadlift", metric: "hip", down: 100, up: 155, view: "side", cue: "Pose estimate only; load and bar path are not detected." },
    { name: "Glute bridge", metric: "hip", down: 105, up: 155, view: "side", cue: "Floor-level side view; hip visibility is essential." },
    { name: "Hip thrust", metric: "hip", down: 105, up: 155, view: "side", cue: "Pose estimate only; bench and load are not detected." },
    { name: "Calf raise", metric: "ankle", down: 80, up: 110, view: "side", cue: "Foot landmarks can be noisy; treat counts as experimental." },
    { name: "Leg extension", metric: "knee", down: 95, up: 155, view: "side", cue: "Machine resistance and setup are not detected." },
    { name: "Leg curl", metric: "knee", down: 70, up: 145, view: "side", cue: "Machine resistance and setup are not detected." }
  ]},
  { name: "Upper body", items: [
    { name: "Push-up", metric: "elbow", down: 100, up: 155, view: "side", cue: "Keep shoulders, elbows and wrists visible." },
    { name: "Knee push-up", metric: "elbow", down: 100, up: 155, view: "side", cue: "Keep shoulders, elbows and wrists visible." },
    { name: "Bicep curl", metric: "elbow", trackSides: true, down: 65, up: 145, view: "front", cue: "Keep upper arm and forearm visible; alternate arms if needed." },
    { name: "Hammer curl", metric: "elbow", trackSides: true, down: 65, up: 145, view: "front", cue: "Pose estimate only; grip and load are not assessed." },
    { name: "Shoulder press", metric: "elbow", down: 70, up: 155, view: "front", cue: "Keep both shoulders, elbows and wrists visible." },
    { name: "Overhead press", metric: "elbow", down: 70, up: 155, view: "front", cue: "Pose estimate only; bar path and load are not detected." },
    { name: "Tricep extension", metric: "elbow", down: 65, up: 155, view: "side", cue: "Keep shoulder, elbow and wrist visible." },
    { name: "Tricep kickback", metric: "elbow", trackSides: true, down: 65, up: 155, view: "side", cue: "Upper-arm position is not fully assessed." },
    { name: "Lateral raise", metric: "shoulder", trackSides: true, down: 35, up: 75, view: "front", cue: "Keep torso and arms visible; shoulder angle is approximate." },
    { name: "Front raise", metric: "shoulder", trackSides: true, down: 35, up: 75, view: "side", cue: "Keep torso and arms visible." },
    { name: "Bent-over row", metric: "elbow", down: 75, up: 145, view: "side", cue: "Back position and load are not assessed." },
    { name: "Seated row", metric: "elbow", down: 75, up: 145, view: "side", cue: "Machine, cable path and load are not detected." },
    { name: "Lat pulldown", metric: "elbow", down: 75, up: 145, view: "front", cue: "Cable path and load are not detected." },
    { name: "Chest fly", metric: "elbow", down: 65, up: 125, view: "front", cue: "Shoulder position and equipment are not assessed." },
    { name: "Pull-up", metric: "elbow", down: 75, up: 155, view: "front", cue: "Bar contact and full range are not detected reliably." },
    { name: "Chin-up", metric: "elbow", down: 75, up: 155, view: "front", cue: "Bar contact and full range are not detected reliably." },
    { name: "Bench dip", metric: "elbow", down: 75, up: 155, view: "side", cue: "Support surface and shoulder loading are not assessed." }
  ]},
  { name: "Core & conditioning", items: [
    { name: "Crunch", metric: "hip", down: 105, up: 155, view: "side", cue: "Trunk angle is approximate; keep the torso visible." },
    { name: "Sit-up", metric: "hip", down: 80, up: 145, view: "side", cue: "Trunk angle is approximate; keep the torso visible." },
    { name: "Mountain climber", metric: "knee", trackSides: true, down: 75, up: 135, view: "side", cue: "Alternating-leg detection is experimental." },
    { name: "Jumping jack", metric: "shoulder", down: 35, up: 75, view: "front", cue: "Arm movement only; full jumping-jack form is not verified." },
    { name: "Plank hold", metric: "hip", mode: "hold", down: 150, up: 180, minAngle: 150, maxAngle: 180, view: "side", cue: "Tracks a rough shoulder-hip-knee alignment proxy; it does not verify full plank form." },
    { name: "Side plank hold", metric: "hip", mode: "hold", down: 145, up: 180, minAngle: 145, maxAngle: 180, view: "side", cue: "Tracks a rough hip alignment proxy; balance and full form are not verified." },
    { name: "Wall sit hold", metric: "knee", mode: "hold", down: 75, up: 115, minAngle: 75, maxAngle: 115, view: "side", cue: "Tracks a rough knee-angle range; wall contact and full form are not verified." }
  ]}
];

export const EXERCISES = EXERCISE_CATEGORIES.flatMap(group => group.items);
export const DEFAULT_EXERCISE = EXERCISES[0].name;
export function getExercise(name) {
  return EXERCISES.find(item => item.name === name) ?? EXERCISES[0];
}

/** Describes what the current camera pipeline estimates for a catalog entry. */

const FLOOR_EXERCISES = new Set([
  "Glute bridge", "Push-up", "Knee push-up", "Crunch", "Sit-up",
  "Mountain climber", "Plank hold", "Side plank hold"
]);

/** Practical framing suggestions; these do not guarantee accurate tracking. */
export function getCameraGuidance(name) {
  const item = getExercise(name);
  const isFloor = FLOOR_EXERCISES.has(item.name);
  if (isFloor) {
    return {
      height: "Low, around torso level",
      position: item.view === "front" ? "Face the camera" : "Place the camera to your side",
      framing: "Keep your head, hips, knees and feet visible throughout the movement."
    };
  }
  if (item.view === "front") {
    return {
      height: "Around chest height",
      position: "Face the camera directly",
      framing: "Keep your full body and both arms in frame, including hands when possible."
    };
  }
  return {
    height: "Around hip height",
    position: "Place the camera perpendicular to your side",
    framing: "Keep your full body in frame, especially shoulders, hips, knees and feet."
  };
}

export function getExerciseCapability(name) {
  const item = getExercise(name);
  const isHold = item.mode === "hold";
  return {
    type: isHold ? "hold_estimate" : "rep_estimate",
    label: isHold ? "Timed-hold estimate" : "Rep estimate",
    output: isHold ? "Estimated time in the configured joint-angle range" : "Estimated repetitions from joint-angle transitions",
    metricLabel: ({
      knee: "knee angle",
      elbow: "elbow angle",
      hip: "hip angle",
      shoulder: "shoulder angle",
      ankle: "ankle angle"
    })[item.metric],
    sideAware: Boolean(item.trackSides),
    limitation: item.cue
  };
}

function jointAngle(a, b, c) {
  if (!a || !b || !c) return 0;
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  const degrees = Math.abs(radians * 180 / Math.PI);
  return degrees > 180 ? 360 - degrees : degrees;
}
function pointVisible(points, index) {
  const point = points[index];
  return Boolean(point && (point.visibility ?? 1) > 0.55);
}
function averageVisible(points, triplets) {
  // Prefer the clearest complete side instead of averaging both limbs.
  // During unilateral movements, averaging a moving and stationary limb can
  // hide the movement and make the rep estimate less responsive.
  const candidates = triplets
    .map(ids => {
      if (!ids.every(index => pointVisible(points, index))) return null;
      const visibility = Math.min(...ids.map(index => points[index].visibility ?? 1));
      const angle = jointAngle(points[ids[0]], points[ids[1]], points[ids[2]]);
      return Number.isFinite(angle) && angle > 0 ? { angle, visibility } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.visibility - a.visibility);
  return candidates[0]?.angle ?? 0;
}

/** Returns an angle proxy for the selected movement, or 0 when landmarks are unreliable. */
export function exerciseMetric(points, exerciseName) {
  const metric = getExercise(exerciseName).metric;
  const pairs = {
    knee: [[23, 25, 27], [24, 26, 28]],
    elbow: [[11, 13, 15], [12, 14, 16]],
    hip: [[11, 23, 25], [12, 24, 26]],
    shoulder: [[23, 11, 13], [24, 12, 14]],
    ankle: [[25, 27, 31], [26, 28, 32]]
  };
  return averageVisible(points, pairs[metric]);
}

/** Returns independent left/right joint-angle proxies for side-aware exercises. */
export function exerciseMetricsBySide(points, exerciseName) {
  const metric = getExercise(exerciseName).metric;
  const pairs = {
    knee: [[23, 25, 27], [24, 26, 28]],
    elbow: [[11, 13, 15], [12, 14, 16]],
    hip: [[11, 23, 25], [12, 24, 26]],
    shoulder: [[23, 11, 13], [24, 12, 14]],
    ankle: [[25, 27, 31], [26, 28, 32]]
  };
  const [leftIds, rightIds] = pairs[metric] ?? [];
  const measure = ids => {
    if (!ids || !ids.every(index => pointVisible(points, index))) return 0;
    const angle = jointAngle(points[ids[0]], points[ids[1]], points[ids[2]]);
    return Number.isFinite(angle) && angle > 0 ? angle : 0;
  };
  return { left: measure(leftIds), right: measure(rightIds) };
}
