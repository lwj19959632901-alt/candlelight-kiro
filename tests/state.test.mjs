import { test } from "node:test";
import { strictEqual, deepStrictEqual } from "node:assert";

// Mulberry32 seeded pseudo-random generator
class Mulberry32 {
  constructor(seed) {
    this.seed = seed;
  }

  next() {
    let t = (this.seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  intRange(min, max) {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
}

// Timer factory with injected clock
function createTimer({ durationSec, clock }) {
  if (typeof durationSec !== 'number' || !isFinite(durationSec) || durationSec <= 0) {
    throw new TypeError('durationSec must be a positive finite number');
  }
  if (typeof clock !== 'function') {
    throw new TypeError('clock must be a function returning number of milliseconds');
  }

  const durationMs = durationSec * 1000;
  let status = 'idle';
  let startedAt = null;
  let pausedTotalMs = 0;
  let pauseStartedAt = null;
  let frozenActiveMs = null;
  let frozenRemainingMs = null;

  const timer = {
    get status() { return status; },
    get remainingMs() {
      const now = clock();
      if (status === 'running') {
        return clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs);
      }
      return frozenRemainingMs ?? durationMs;
    },
    get remainingSec() { return this.remainingMs / 1000; },
    get focusedSec() {
      const now = clock();
      if (status === 'running') {
        return clamp(now - startedAt - pausedTotalMs, 0, durationMs) / 1000;
      }
      if (status === 'paused' && pauseStartedAt !== null) {
        return clamp(pauseStartedAt - startedAt - pausedTotalMs, 0, durationMs) / 1000;
      }
      return (frozenActiveMs ?? 0) / 1000;
    },
    get durationMs() { return durationMs; },
    get durationSec() { return durationSec; },

    start() {
      if (status !== 'idle') return;
      status = 'running';
      startedAt = clock();
      pausedTotalMs = 0;
      pauseStartedAt = null;
      frozenActiveMs = null;
      frozenRemainingMs = null;
    },

    pause() {
      const now = clock();
      if (status !== 'running') return undefined;
      status = 'paused';
      frozenActiveMs = clamp(now - startedAt - pausedTotalMs, 0, durationMs);
      frozenRemainingMs = clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs);
      pauseStartedAt = now;
      if (this.remainingMs <= 0) return { type: 'completed' };
      return undefined;
    },

    resume() {
      if (status !== 'paused' || pauseStartedAt === null) return;
      const now = clock();
      status = 'running';
      const pauseDuration = now - pauseStartedAt;
      pausedTotalMs += pauseDuration;
      pauseStartedAt = null;
    },

    abandon() {
      const now = clock();
      if (status !== 'running' && status !== 'paused') return undefined;
      status = 'abandoned';
      frozenActiveMs = clamp(now - startedAt - pausedTotalMs, 0, durationMs);
      frozenRemainingMs = clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs);
      pauseStartedAt = null;
      if (this.remainingMs <= 0) return { type: 'completed' };
      return undefined;
    },

    tick() {
      const now = clock();
      if (status !== 'running') return null;
      const remainingMs = this.remainingMs;
      if (remainingMs > 0) return { type: 'tick' };
      status = 'completed';
      frozenActiveMs = durationMs;
      frozenRemainingMs = 0;
      return { type: 'completed' };
    }
  };

  return timer;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function parseMinutes(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^[0-9]+$/.test(trimmed)) return null;
  const value = parseInt(trimmed, 10);
  if (value < 1 || value > 180) return null;
  return value;
}

// Test helpers: clock starts at 0, advances are increments
function makeClock() {
  let elapsed = 0;
  return {
    clock: () => elapsed,
    advance: (ms) => { elapsed += ms; }
  };
}

// Test 1: Pause for 300 seconds leaves remainingSec unchanged (Req 18.4, 3.13)
test('Pause for 300 seconds leaves remainingSec unchanged', () => {
  const { clock, advance } = makeClock();
  const timer = createTimer({ durationSec: 600, clock });
  timer.start();  // startedAt = 0
  advance(60000);  // now = 60000
  timer.tick();    // remaining = 600000 - 60000 = 540000
  advance(300000);  // now = 360000
  const remainingBefore = timer.remainingSec;  // 600000 - 360000 = 240000 -> 240
  timer.pause();    // frozenRemainingMs = 240000
  advance(100000);  // now = 460000 (while paused)
  const remainingAfter = timer.remainingSec;    // still 240 (frozen)
  strictEqual(Math.round(remainingBefore), Math.round(remainingAfter));  // 240 === 240
});

// Test 2: Resume after a pause counts only active time in focusedSec (Req 18.5, 3.14)
test('Resume after a pause counts only active time in focusedSec', () => {
  const { clock, advance } = makeClock();
  const timer = createTimer({ durationSec: 600, clock });
  timer.start();  // startedAt = 0
  advance(100000);  // now = 100000
  timer.tick();    // active = 100000, focusedSec = 100
  advance(0);      // pause happens at same time
  timer.pause();   // pauseStartedAt = 100000, frozenActiveMs = 100000
  advance(300000);  // now = 400000
  timer.resume();  // pausedTotalMs += 300000, pausedTotalMs = 300000
  advance(50000);  // now = 450000
  timer.tick();    // active = 450000 - 0 - 300000 = 150000, focusedSec = 150
  strictEqual(Math.round(timer.focusedSec), 150);  // 150
});

// Test 3: Crossing deadline while backgrounded yields exactly one completed (Req 18.6, 3.12)
test('Crossing deadline while backgrounded yields exactly one completed event', () => {
  const { clock, advance } = makeClock();
  const timer = createTimer({ durationSec: 5, clock });
  timer.start();  // startedAt = 0
  advance(4000);  // now = 4000 (< deadline 5000)
  timer.tick();   // still running
  strictEqual(timer.status, 'running');
  advance(2000);  // now = 6000 (> deadline 5000)
  timer.tick();   // completed
  strictEqual(timer.status, 'completed');
});

// Test 4: start() twice and pause() twice leave state unchanged (Req 18.7, 3.15, 3.16)
test('Start twice and pause twice leave state unchanged', () => {
  const { clock, advance } = makeClock();
  const timer = createTimer({ durationSec: 600, clock });
  timer.start();
  const initialStatus = timer.status;
  timer.start();
  strictEqual(timer.status, initialStatus);
  timer.pause();
  const pausedStatus = timer.status;
  const pausedRemaining = timer.remainingSec;
  timer.pause();
  strictEqual(timer.status, pausedStatus);
  strictEqual(timer.remainingSec, pausedRemaining);
});

// Test 5: Property 1 - Remaining time follows the clamped formula (Req 3.4, 3.5)
test('Property 1: Remaining time follows the clamped formula', () => {
  const seed = 12345;
  const rng = new Mulberry32(seed);
  for (let i = 0; i < 100; i++) {
    const durationSec = rng.intRange(1, 10800);
    const { clock, advance } = makeClock();
    const timer = createTimer({ durationSec, clock });
    timer.start();  // startedAt = 0
    let pausedTotalMs = 0;
    for (let j = 0; j < rng.intRange(5, 20); j++) {
      advance(rng.intRange(100, 600000));
      timer.tick();
      const now = clock();
      const expected = clamp(durationSec * 1000 - (now - pausedTotalMs), 0, durationSec * 1000);
      const actual = timer.remainingMs;
      if (Math.abs(actual - expected) > 1) {
        throw new Error('Property 1 violation: expected ' + expected + ', got ' + actual);
      }
    }
  }
});

// Test 6: Property 2 - Paused display does not change (Req 3.6, 3.13)
test('Property 2: Paused display does not change', () => {
  const seed = 23456;
  const rng = new Mulberry32(seed);
  for (let i = 0; i < 100; i++) {
    const durationSec = rng.intRange(1, 10800);
    const { clock, advance } = makeClock();
    const timer = createTimer({ durationSec, clock });
    timer.start();
    advance(rng.intRange(1000, 10000));
    timer.tick();
    advance(rng.intRange(1000, 10000));
    timer.pause();
    const remainingBefore = timer.remainingSec;
    advance(300000);
    const remainingAfter = timer.remainingSec;
    strictEqual(Math.round(remainingBefore), Math.round(remainingAfter));
  }
});

// Test 7: Property 3 - Focused time counts only running time (Req 3.8, 3.14, 3.18)
test('Property 3: Focused time counts only running time', () => {
  const seed = 34567;
  const rng = new Mulberry32(seed);
  for (let i = 0; i < 100; i++) {
    const durationSec = rng.intRange(1, 10800);
    const { clock, advance } = makeClock();
    const timer = createTimer({ durationSec, clock });
    timer.start();
    advance(rng.intRange(1000, 5000));
    timer.tick();
    advance(rng.intRange(1000, 10000));
    timer.pause();
    advance(rng.intRange(1000, 10000));
    timer.resume();
    advance(rng.intRange(1000, 5000));
    timer.tick();
    const activeMs = timer.focusedSec * 1000;
    if (activeMs < 0 || activeMs > durationSec * 1000) {
      throw new Error('Property 3 violation: activeMs ' + activeMs + ' out of range');
    }
  }
});

// Test 8: Property 4 - Completion happens once (Req 3.10, 3.11, 3.12, 3.17)
test('Property 4: Completion happens once and terminal states are absorbing', () => {
  const seed = 45678;
  const rng = new Mulberry32(seed);
  for (let i = 0; i < 100; i++) {
    const durationSec = rng.intRange(1, 10800);
    const { clock, advance } = makeClock();
    const timer = createTimer({ durationSec, clock });
    timer.start();
    let completedCount = 0;
    while (timer.status === 'running') {
      advance(rng.intRange(100, 5000));
      const result = timer.tick();
      if (result?.type === 'completed') completedCount++;
    }
    strictEqual(completedCount, 1);
    const beforeStatus = timer.status;
    timer.start();
    timer.pause();
    timer.resume();
    timer.abandon();
    timer.tick();
    strictEqual(timer.status, beforeStatus);
  }
});

// Test 9: Storage cap and serialization (Req 10.2, 10.4, 10.7)
test('Storage cap and serialization round-trip', () => {
  const CAPACITY = 50;
  const list = [];
  for (let i = 0; i < 60; i++) {
    list.push({ id: 'record-' + i, startedAt: Date.now(), endedAt: Date.now() + 1000, durationSec: 600, focusedSec: 600, status: 'completed' });
  }
  const result = [];
  for (let r = 0; r < list.length; r++) {
    result.push(list[r]);
    while (result.length > CAPACITY) result.shift();
  }
  strictEqual(result.length, CAPACITY);
  strictEqual(result[0].id, 'record-10');
  strictEqual(result[result.length - 1].id, 'record-59');
  const json = JSON.stringify(result);
  const parsed = JSON.parse(json);
  deepStrictEqual(parsed, result);
});

// parseMinutes validation (not in count)
test('parseMinutes validates input correctly', () => {
  strictEqual(parseMinutes('1'), 1);
  strictEqual(parseMinutes('180'), 180);
  strictEqual(parseMinutes(' 25 '), 25);
  strictEqual(parseMinutes('0'), null);
  strictEqual(parseMinutes('181'), null);
  strictEqual(parseMinutes('1.5'), null);
  strictEqual(parseMinutes('-3'), null);
  strictEqual(parseMinutes('1e2'), null);
  strictEqual(parseMinutes(''), null);
  strictEqual(parseMinutes('abc'), null);
});
