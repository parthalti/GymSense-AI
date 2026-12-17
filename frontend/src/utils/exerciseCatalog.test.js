import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_CATEGORIES, EXERCISES, getExercise, getExerciseCapability, getCameraGuidance, exerciseMetric, exerciseMetricsBySide } from "./exerciseCatalog.js";

test("catalog contains unique named movements across all categories", () => {
  assert.ok(EXERCISE_CATEGORIES.length >= 3);
  assert.ok(EXERCISES.length >= 30);
  assert.equal(new Set(EXERCISES.map(item => item.name)).size, EXERCISES.length);
});

test("every exercise has a metric, sensible thresholds and camera guidance", () => {
  for (const item of EXERCISES) {
    assert.ok(item.name);
    assert.ok(["knee", "elbow", "hip", "shoulder", "ankle"].includes(item.metric));
    assert.ok(Number.isFinite(item.down) && Number.isFinite(item.up));
    assert.ok(item.down < item.up);
    assert.ok(item.view && item.cue);
  }
});

test("timed hold exercises define valid angle ranges", () => {
  const holds = EXERCISES.filter(item => item.mode === "hold");
  assert.ok(holds.length >= 3);
  for (const item of holds) {
    assert.ok(item.minAngle < item.maxAngle);
    assert.equal(item.down, item.minAngle);
    assert.equal(item.up, item.maxAngle);
  }
});

test("unknown exercise falls back to the first catalog entry", () => {
  assert.equal(getExercise("not-a-real-exercise").name, EXERCISES[0].name);
});

test("metric returns zero when required landmarks are missing", () => {
  assert.equal(exerciseMetric([], "Squat"), 0);
});

test("knee metric averages visible left and right landmarks", () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 }));
  points[23] = { x: 0, y: 0, visibility: 1 };
  points[25] = { x: 0, y: 1, visibility: 1 };
  points[27] = { x: 1, y: 1, visibility: 1 };
  points[24] = { x: 2, y: 0, visibility: 1 };
  points[26] = { x: 2, y: 1, visibility: 1 };
  points[28] = { x: 3, y: 1, visibility: 1 };
  const value = exerciseMetric(points, "Squat");
  assert.ok(Math.abs(value - 90) < 0.001);
});

test("low-visibility landmarks are ignored", () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }));
  assert.equal(exerciseMetric(points, "Squat"), 0);
});

test("metric prefers the side with clearer landmark visibility", () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 }));
  // Left knee: approximately 90 degrees, but less certain landmarks.
  points[23] = { x: 0, y: 0, visibility: 0.7 };
  points[25] = { x: 0, y: 1, visibility: 0.7 };
  points[27] = { x: 1, y: 1, visibility: 0.7 };
  // Right knee: approximately 135 degrees with clearer landmarks.
  points[24] = { x: 0, y: 0, visibility: 0.99 };
  points[26] = { x: 1, y: 0, visibility: 0.99 };
  points[28] = { x: 2, y: 1, visibility: 0.99 };
  const value = exerciseMetric(points, "Squat");
  assert.ok(Math.abs(value - 135) < 0.001);
});

test("side-aware exercises are explicitly marked for separate limb tracking", () => {
  for (const name of ["Reverse lunge", "Forward lunge", "Bicep curl", "Hammer curl", "Mountain climber"]) {
    assert.equal(getExercise(name).trackSides, true);
  }
});

test("side metrics return independent left and right angles", () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 }));
  points[11] = { x: 0, y: 0, visibility: 1 };
  points[13] = { x: 0, y: 1, visibility: 1 };
  points[15] = { x: 1, y: 1, visibility: 1 };
  points[12] = { x: 0, y: 0, visibility: 1 };
  points[14] = { x: 1, y: 0, visibility: 1 };
  points[16] = { x: 2, y: 1, visibility: 1 };
  const result = exerciseMetricsBySide(points, "Bicep curl");
  assert.ok(Math.abs(result.left - 90) < 0.001);
  assert.ok(Math.abs(result.right - 135) < 0.001);
});

test("side metrics reject a side with low-visibility landmarks independently", () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 }));
  points[11] = { x: 0, y: 0, visibility: 0.1 };
  points[13] = { x: 0, y: 1, visibility: 0.1 };
  points[15] = { x: 1, y: 1, visibility: 0.1 };
  points[12] = { x: 0, y: 0, visibility: 1 };
  points[14] = { x: 1, y: 0, visibility: 1 };
  points[16] = { x: 2, y: 1, visibility: 1 };
  const result = exerciseMetricsBySide(points, "Bicep curl");
  assert.equal(result.left, 0);
  assert.ok(result.right > 0);
});

test("every catalog entry clearly identifies its experimental tracking output", () => {
  for (const item of EXERCISES) {
    const capability = getExerciseCapability(item.name);
    assert.equal(capability.type, item.mode === "hold" ? "hold_estimate" : "rep_estimate");
    assert.ok(capability.label);
    assert.ok(capability.output);
    assert.ok(capability.metricLabel);
    assert.equal(capability.sideAware, Boolean(item.trackSides));
    assert.equal(capability.limitation, item.cue);
  }
});

test("hold and rep entries are never presented as the same capability", () => {
  assert.equal(getExerciseCapability("Plank hold").label, "Timed-hold estimate");
  assert.equal(getExerciseCapability("Squat").label, "Rep estimate");
});

test("every exercise has practical camera framing guidance", () => {
  for (const item of EXERCISES) {
    const guidance = getCameraGuidance(item.name);
    assert.ok(guidance.height);
    assert.ok(guidance.position);
    assert.ok(guidance.framing);
  }
});

test("camera guidance distinguishes floor, front and side views", () => {
  assert.match(getCameraGuidance("Plank hold").height, /Low/);
  assert.match(getCameraGuidance("Bicep curl").position, /directly/);
  assert.match(getCameraGuidance("Squat").position, /perpendicular/);
});
