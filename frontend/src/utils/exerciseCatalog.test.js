import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_CATEGORIES, EXERCISES, getExercise, exerciseMetric } from "./exerciseCatalog.js";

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
