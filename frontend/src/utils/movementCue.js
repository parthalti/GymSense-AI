/** Neutral threshold-based feedback; it does not assess technique or safety. */
export function getAngleCue(angle, exercise, trackingLevel = "clear") {
  if (!["clear", "partial"].includes(trackingLevel)) return { title: trackingLevel === "unavailable" ? "Tracking unavailable" : "Landmarks limited", detail: "Improve camera visibility before using angle-based movement cues." };
  if (!Number.isFinite(angle) || angle <= 0) return { title: "Waiting for angle", detail: "Required joint landmarks are not currently measurable." };
  if (trackingLevel === "partial") return { title: "Partial landmark visibility", detail: "Angle cue is approximate; improve visibility for a clearer estimate." };
  if (exercise?.mode === "hold") {
    if (angle < exercise.minAngle) return { title: "Below configured angle band", detail: "Current estimate: " + Math.round(angle) + "°. Configured band: " + exercise.minAngle + "°–" + exercise.maxAngle + "°." };
    if (angle > exercise.maxAngle) return { title: "Above configured angle band", detail: "Current estimate: " + Math.round(angle) + "°. Configured band: " + exercise.minAngle + "°–" + exercise.maxAngle + "°." };
    return { title: "Within configured angle band", detail: "Current estimate: " + Math.round(angle) + "°. This is an angle-range match, not a form check." };
  }
  if (!Number.isFinite(exercise?.down) || !Number.isFinite(exercise?.up)) return { title: "Angle detected", detail: "Current joint-angle estimate: " + Math.round(angle) + "°." };
  if (angle <= exercise.down) return { title: "Lower configured threshold reached", detail: "Estimate: " + Math.round(angle) + "°; configured threshold: " + exercise.down + "°." };
  if (angle >= exercise.up) return { title: "Upper configured threshold reached", detail: "Estimate: " + Math.round(angle) + "°; configured threshold: " + exercise.up + "°." };
  return { title: "Between configured thresholds", detail: "Estimate: " + Math.round(angle) + "°; thresholds: " + exercise.down + "° and " + exercise.up + "°." };
}
