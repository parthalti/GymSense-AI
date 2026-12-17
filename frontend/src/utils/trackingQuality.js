const JOINT_TRIPLETS = {
  knee: [[23, 25, 27], [24, 26, 28]],
  elbow: [[11, 13, 15], [12, 14, 16]],
  hip: [[11, 23, 25], [12, 24, 26]],
  shoulder: [[23, 11, 13], [24, 12, 14]],
  ankle: [[25, 27, 31], [26, 28, 32]]
};

const MIN_VISIBILITY = 0.55;

/**
 * Estimates whether the landmarks needed for an exercise are visible.
 * This is a camera-visibility hint, not a model confidence or form score.
 */
export function assessPoseVisibility(points, metric) {
  const sides = JOINT_TRIPLETS[metric];
  if (!Array.isArray(points) || !sides) {
    return { level: "unavailable", score: 0, message: "Pose landmarks unavailable." };
  }

  const candidates = sides.map(ids => {
    const landmarks = ids.map(index => points[index]);
    if (landmarks.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) return 0;
    return Math.min(...landmarks.map(point => point.visibility ?? 1));
  });

  const score = Math.max(0, ...candidates);
  if (score <= MIN_VISIBILITY) {
    return {
      level: "limited",
      score,
      message: "Move the required joints fully into view and improve lighting."
    };
  }
  if (score < 0.78) {
    return {
      level: "partial",
      score,
      message: "Tracking is partial. Adjust your position so the joints are clearer."
    };
  }
  return { level: "clear", score, message: "Required joint landmarks are clearly visible." };
}
