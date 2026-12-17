import test from "node:test";
import assert from "node:assert/strict";
import { assessPoseVisibility } from "./trackingQuality.js";

function landmarks(visibility = 1) {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility }));
}

test("unknown metrics and missing landmarks are unavailable", () => {
  assert.equal(assessPoseVisibility([], "knee").level, "limited");
  assert.equal(assessPoseVisibility(landmarks(), "unknown").level, "unavailable");
});

test("visibility assessment reports clear landmarks", () => {
  const result = assessPoseVisibility(landmarks(0.95), "knee");
  assert.equal(result.level, "clear");
  assert.ok(result.score > 0.9);
});

test("visibility assessment reports partial landmarks", () => {
  const points = landmarks(1);
  points[23].visibility = 0.7;
  points[25].visibility = 0.7;
  points[27].visibility = 0.7;
  points[24].visibility = 0.4;
  const result = assessPoseVisibility(points, "knee");
  assert.equal(result.level, "partial");
});

test("visibility assessment reports limited landmarks when both sides are obscured", () => {
  const result = assessPoseVisibility(landmarks(0.2), "elbow");
  assert.equal(result.level, "limited");
  assert.match(result.message, /lighting/);
});

test("best visible side is used instead of averaging visibility", () => {
  const points = landmarks(0.3);
  points[23].visibility = 0.9;
  points[25].visibility = 0.9;
  points[27].visibility = 0.9;
  const result = assessPoseVisibility(points, "knee");
  assert.equal(result.level, "clear");
});
