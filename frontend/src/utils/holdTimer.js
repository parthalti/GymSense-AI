/**
 * Accumulates time only while the pose proxy is visible and inside its target range.
 * Large frame gaps are discarded so a backgrounded tab cannot inflate hold time.
 */
export function advanceHoldTimer(state, now, eligible, maxFrameGapMs = 120) {
  if (!eligible || !Number.isFinite(now)) {
    return { elapsedMs: state.elapsedMs, lastFrameAt: 0 };
  }

  const gap = state.lastFrameAt > 0 ? now - state.lastFrameAt : 0;
  const elapsedMs = gap > 0 && gap <= maxFrameGapMs
    ? state.elapsedMs + gap
    : state.elapsedMs;

  return { elapsedMs, lastFrameAt: now };
}
