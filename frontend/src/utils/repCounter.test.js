import test from "node:test";
import assert from "node:assert/strict";
import { advanceRepCounter, createRepCounterState } from "./repCounter.js";

const squat = { down: 112, up: 155 };
const step = (state, angle, now, visible = true) =>
  advanceRepCounter(state, angle, now, squat, visible);

test("counts only after sustained down and up transitions", () => {
  let state = createRepCounterState();
  let result = step(state, 100, 0); state = result.state;
  assert.equal(result.counted, false);
  result = step(state, 100, 160); state = result.state;
  assert.equal(state.phase, "down");
  result = step(state, 165, 200); state = result.state;
  assert.equal(result.counted, false);
  result = step(state, 165, 360);
  assert.equal(result.counted, true);
  assert.equal(result.state.phase, "up");
});

test("brief threshold spikes do not change the movement phase", () => {
  let state = createRepCounterState();
  state = step(state, 100, 0).state;
  state = step(state, 130, 80).state;
  state = step(state, 100, 100).state;
  state = step(state, 100, 180).state;
  assert.equal(state.phase, "up");
});

test("tracking loss resets an incomplete cycle", () => {
  let state = createRepCounterState();
  state = step(state, 100, 0).state;
  state = step(state, 100, 160).state;
  assert.equal(state.phase, "down");
  state = step(state, 0, 200, false).state;
  assert.equal(state.phase, "up");
  state = step(state, 165, 400).state;
  state = step(state, 165, 560).state;
  assert.equal(state.phase, "up");
});


test("a long camera frame gap cannot complete an in-progress repetition", () => {
  let state = createRepCounterState();
  state = step(state, 100, 0).state;
  state = step(state, 100, 160).state;
  assert.equal(state.phase, "down");

  let result = step(state, 165, 500);
  state = result.state;
  assert.equal(result.counted, false);
  assert.equal(state.phase, "up");

  result = step(state, 165, 660);
  assert.equal(result.counted, false);
  assert.equal(state.phase, "up");
});

test("a long gap restarts threshold debounce instead of reusing stale samples", () => {
  let state = createRepCounterState();
  state = step(state, 100, 0).state;
  state = step(state, 100, 250).state;
  assert.equal(state.phase, "up");
  assert.equal(state.candidateSince, 250);
  state = step(state, 100, 410).state;
  assert.equal(state.phase, "down");
});

test("a completed rep cannot be counted repeatedly while held up", () => {
  let state = createRepCounterState();
  state = step(state, 100, 0).state;
  state = step(state, 100, 160).state;
  let result = step(state, 165, 200); state = result.state;
  result = step(state, 165, 360); state = result.state;
  assert.equal(result.counted, true);
  result = step(state, 165, 600);
  assert.equal(result.counted, false);
});
