export function createTimer({ durationSec, clock }) {
  if (typeof durationSec !== "number" || !isFinite(durationSec) || durationSec <= 0) {
    throw new TypeError("durationSec must be a positive finite number");
  }
  if (typeof clock !== "function") {
    throw new TypeError("clock must be a function returning number of milliseconds");
  }

  const durationMs = durationSec * 1000;
  let status = "idle";
  let startedAt = null;
  let pausedTotalMs = 0;
  let pauseStartedAt = null;
  let frozenActiveMs = null;
  let frozenRemainingMs = null;

  const timer = {
    get status() { return status; },
    get remainingMs() {
      const now = clock();
      if (status === "running") {
        return clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs);
      }
      return frozenRemainingMs ?? durationMs;
    },
    get remainingSec() { return this.remainingMs / 1000; },
    get focusedSec() {
      const now = clock();
      if (status === "running") {
        return clamp(now - startedAt - pausedTotalMs, 0, durationMs) / 1000;
      }
      if (status === "paused" && pauseStartedAt !== null) {
        return clamp(pauseStartedAt - startedAt - pausedTotalMs, 0, durationMs) / 1000;
      }
      return (frozenActiveMs ?? 0) / 1000;
    },
    get durationMs() { return durationMs; },
    get durationSec() { return durationSec; },

    start() {
      if (status !== "idle") return;
      status = "running";
      startedAt = clock();
      pausedTotalMs = 0;
      pauseStartedAt = null;
      frozenActiveMs = null;
      frozenRemainingMs = null;
    },

    pause() {
      const now = clock();
      if (status !== "running") return undefined;
      status = "paused";
      frozenActiveMs = clamp(now - startedAt - pausedTotalMs, 0, durationMs);
      frozenRemainingMs = clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs);
      pauseStartedAt = now;
      if (this.remainingMs <= 0) return { type: "completed" };
      return undefined;
    },

    resume() {
      if (status !== "paused" || pauseStartedAt === null) return;
      const now = clock();
      status = "running";
      const pauseDuration = now - pauseStartedAt;
      pausedTotalMs += pauseDuration;
      pauseStartedAt = null;
    },

    abandon() {
      const now = clock();
      if (status !== "running" && status !== "paused") return undefined;
      status = "abandoned";
      frozenActiveMs = clamp(now - startedAt - pausedTotalMs, 0, durationMs);
      frozenRemainingMs = clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs);
      pauseStartedAt = null;
      if (this.remainingMs <= 0) return { type: "completed" };
      return undefined;
    },

    tick() {
      const now = clock();
      if (status !== "running") return null;
      const remainingMs = this.remainingMs;
      if (remainingMs > 0) return { type: "tick" };
      status = "completed";
      frozenActiveMs = durationMs;
      frozenRemainingMs = 0;
      return { type: "completed" };
    }
  };

  return timer;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function parseMinutes(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^[0-9]+$/.test(trimmed)) return null;
  const value = parseInt(trimmed, 10);
  if (value < 1 || value > 180) return null;
  return value;
}
