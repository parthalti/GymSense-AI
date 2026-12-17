import test from "node:test";
import assert from "node:assert/strict";
import { advanceHoldTimer } from "./holdTimer.js";

test("hold timer accumulates consecutive eligible frames", () => {
  let state = { elapsedMs: 0, lastFrameAt: 0 };
  state = advanceHoldTimer(state, 1000, true);
  state = advanceHoldTimer(state, 1070, true);
  state = advanceHoldTimer(state, 1140, true);
  assert.deepEqual(state, { elapsedMs: 140, lastFrameAt: 1140 });
});

test("hold timer stops and resets frame continuity when pose leaves range", () => {
  let state = { elapsedMs: 500, lastFrameAt: 1000 };
  state = advanceHoldTimer(state, 1070, false);
  assert.deepEqual(state, { elapsedMs: 500, lastFrameAt: 0 });
  state = advanceHoldTimer(state, 2000, true);
  assert.deepEqual(state, { elapsedMs: 500, lastFrameAt: 2000 });
});

test("hold timer does not count large frame gaps", () => {
  const state = advanceHoldTimer({ elapsedMs: 800, lastFrameAt: 1000 }, 2500, true);
  assert.deepEqual(state, { elapsedMs: 800, lastFrameAt: 2500 });
});

test("hold timer does not count paused or invalid frames", () => {
  const state = advanceHoldTimer({ elapsedMs: 250, lastFrameAt: 1000 }, 1070, false);
  assert.deepEqual(state, { elapsedMs: 250, lastFrameAt: 0 });
});
