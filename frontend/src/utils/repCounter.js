/**
 * Small deterministic state machine for angle-based repetition estimates.
 * The caller supplies monotonic milliseconds and a visibility flag.
 */
export function createRepCounterState() {
  return { phase: "up", candidate: "", candidateSince: 0, lastRepAt: -Infinity, lastFrameAt: null };
}

export function advanceRepCounter(state, angle, now, thresholds, visible = true, maxFrameGapMs = 180) {
  const next = { ...state };
  if (!visible || !Number.isFinite(angle) || angle <= 0) {
    next.phase = "up";
    next.candidate = "";
    next.candidateSince = 0;
    next.lastFrameAt = null;
    return { state: next, counted: false };
  }

  // Never bridge a stalled camera / throttled tab with stale movement phases.
  if (next.lastFrameAt !== null && now - next.lastFrameAt > maxFrameGapMs) {
    next.phase = "up";
    next.candidate = "";
    next.candidateSince = 0;
  }
  next.lastFrameAt = now;

  const target = angle < thresholds.down ? "down"
    : angle > thresholds.up ? "up" : "";
  if (!target) {
    next.candidate = "";
    next.candidateSince = 0;
    return { state: next, counted: false };
  }

  if (next.candidate !== target) {
    next.candidate = target;
    next.candidateSince = now;
    return { state: next, counted: false };
  }
  if (now - next.candidateSince < 160) {
    return { state: next, counted: false };
  }

  if (target === "down" && next.phase === "up") next.phase = "down";
  if (target === "up" && next.phase === "down") {
    next.phase = "up";
    if (now - next.lastRepAt >= 450) {
      next.lastRepAt = now;
      return { state: next, counted: true };
    }
  }
  return { state: next, counted: false };
}
