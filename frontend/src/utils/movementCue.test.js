import test from "node:test";
import assert from "node:assert/strict";
import { getAngleCue } from "./movementCue.js";

const squat = { name: "Squat", down: 112, up: 155 };
const plank = { name: "Plank hold", mode: "hold", minAngle: 150, maxAngle: 180 };

test("rep cue reports configured thresholds", () => {
  assert.match(getAngleCue(100, squat).title, /Lower configured/);
  assert.match(getAngleCue(130, squat).title, /Between configured/);
  assert.match(getAngleCue(160, squat).title, /Upper configured/);
});

test("hold cue reports configured angle band", () => {
  assert.match(getAngleCue(140, plank).title, /Below/);
  assert.match(getAngleCue(165, plank).title, /Within/);
  assert.match(getAngleCue(181, plank).title, /Above/);
});

test("missing angle and poor visibility suppress interpretation", () => {
  assert.match(getAngleCue(0, squat).title, /Waiting/);
  assert.match(getAngleCue(100, squat, "limited").title, /limited/i);
  assert.match(getAngleCue(100, squat, "unavailable").title, /unavailable/i);
});

test("partial visibility marks estimates approximate", () => {
  const cue = getAngleCue(130, squat, "partial");
  assert.match(cue.title, /Partial/);
  assert.match(cue.detail, /approximate/);
});
