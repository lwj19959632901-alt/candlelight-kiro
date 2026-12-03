# Design Document: Candlelight

## Overview

Candlelight is a static, single-page focus timer. A candle burns down over the planned length of a session. The app is vanilla HTML, CSS, and ES modules with no build step and no runtime dependencies. This design turns the approved requirements in `requirements.md` into a module layout, a pure timer contract, and rendering, audio, storage, and input designs.

The design separates three concerns:

1. **Pure logic** in `src/state.js`. The Timer owns status, remaining time, and focused time. It reads time only through an injected clock and touches no DOM. This is the only part with property-based tests.
2. **Side-effect adapters** in `src/storage.js`, `src/audio.js`, and `src/candle.js`. Each wraps one browser API (localStorage, WebAudio, Canvas 2D) behind a small interface. Each adapter fails soft, so a broken browser API never stops the timer.
3. **Wiring** in `src/app.js`. It maps user input to Timer commands, drives the frame and tick loops, and writes the DOM. It is the only module that knows about all the others.

Fixed decisions from `BRIEF.md` apply throughout: no framework, no bundler, no external assets, and `file://` is unsupported because ES modules need HTTP.

### Requirements Traceability Summary

| Area | Requirements | Design section |
|---|---|---|
| Static delivery and tooling | 1.x, 18.3 | Architecture, Testing Strategy |
| Idle and duration selection | 2.x | Components: app.js, Parsing rules |
| Timer contract | 3.x, 18.4-18.7 | Components: state.js, Correctness Properties |
| Session control and completion | 4.x, 5.x, 6.x, 7.x | Components: app.js, Give-up Dialog |
| Keyboard | 8.x | Keyboard Decision Table |
| Time display | 9.x | Components: app.js, Time display |
| Storage | 10.x, 11.x | Components: storage.js, Data Models |
| Audio | 11.x, 12.x | Components: audio.js |
| Canvas | 4.4, 5.1, 13.x | Components: candle.js, Canvas Rendering |
| Reduced motion, layout, theme, accessibility | 14.x-17.x | Components: index.html, styles.css, Accessibility |

## Research Findings

Research was limited to the browser and Node APIs this design relies on. Each finding below changes a design decision.

- **Background tabs throttle `requestAnimationFrame`.** A browser pauses rAF in hidden tabs, so rAF cannot drive completion. The app drives `timer.tick()` from a `setInterval` of 250 ms and calls `tick()` once more on `visibilitychange`. Completion still fires in a background tab, and it may be up to about one second late, which is acceptable for a focus timer. See the MDN page on [requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame).
- **Canvas sizing needs `ResizeObserver`.** Observing the canvas box and resizing the backing store to `clientWidth * devicePixelRatio` keeps the candle sharp after layout changes and zoom. See [ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver).
- **AudioContext autoplay rules.** A context created or resumed outside a user gesture may stay suspended. The app creates the context inside the Start click handler, which satisfies Requirement 12.2 and avoids a suspended context. See [AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext).
- **Native `<dialog>` with `showModal()`.** The browser makes the rest of the page inert and fires `cancel` on Esc. It does not give a complete focus trap for every case, so the app keeps its own Tab cycling (Requirement 6.3). The `close` event also reports native dismissal, so the app can return focus in one place. See [dialog](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/dialog).
- **`prefers-reduced-motion`.** The media query can be read with `matchMedia` and changed live through its `change` event. The app sets a class on the root element, so CSS and JS read one source. See [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion).
- **`node:test` is built in.** Node's test runner covers the Timer tests with no runtime dependency. See the [Node test runner](https://nodejs.org/api/test.html).
- **Zero-dependency property-based testing.** The project uses a hand-written seeded pseudo-random generator (mulberry32) instead of external libraries. The generator is seeded for deterministic test runs while covering a broad input space. This satisfies Requirement 1.3 which bans runtime dependencies.

## Architecture

### Module Layout

```
index.html              markup, the give-up <dialog>, and the status region
styles.css              theme, layout, focus rings, reduced-motion rules
package.json            "type": "module", test and check scripts, zero dependencies
README.md               static server command, URL, file:// note
src/state.js            pure Timer and parseMinutes; no DOM, no globals
src/storage.js          history and mute adapter over localStorage, with pure helpers
src/audio.js            WebAudio engine, lazy AudioContext
src/candle.js           Canvas 2D renderer for candle, flame, smoke, and stubs
src/app.js              wiring, loops, keyboard handler, give-up dialog, DOM updates
tests/state.test.mjs    node:test suite for timer and storage (9 tests)
scripts/check.mjs       walks src/ and tests/, runs node --check on each .js file
```

`scripts/check.mjs` is a small Node script, not a shell loop, so `npm run check` works on Windows and POSIX.

### Module Dependency Graph

```mermaid
flowchart LR
  HTML[index.html] --> APP[src/app.js]
  APP --> STATE[src/state.js]
  APP --> STORE[src/storage.js]
  APP --> AUDIO[src/audio.js]
  APP --> CANVAS[src/candle.js]
  STATE -. no imports .-> STATE
  STORE -. no imports .-> STORE
  TEST[tests/state.test.mjs] --> STATE
  TESTS2[tests/storage.test.mjs] --> STORE
```

`state.js` and `storage.js` import nothing from the app. Dependencies point inward, so the pure modules stay testable in Node without a DOM.

### Runtime Wiring

```mermaid
flowchart TD
  Start[Start click or Space] --> NewTimer[createTimer with durationSec and performance.now]
  NewTimer --> TimerStart[timer.start]
  TimerStart --> AudioOn{muted?}
  AudioOn -- no --> Ctx[audio.ensureContext and startAmbient]
  AudioOn -- yes --> Skip[no AudioContext]
  TimerStart --> Loops[start tick interval 250 ms and frame loop]
  Loops --> Tick[timer.tick]
  Tick -- tick --> Draw[update time text and candle]
  Tick -- completed --> Done[completion path]
  Done --> Save[storage.saveRecord completed]
```

### Give-up Dialog Decision: the Timer Keeps Running

This resolves the open point in `requirements.md`, Assumptions.

**Decision.** The Timer keeps running while the Give_Up_Dialog is open. Opening the dialog does not call `pause()`.

**Alternatives considered:**

| Option | Effect | Problem |
|---|---|---|
| A. Keep running (chosen) | The candle keeps burning while the dialog is open. | If the deadline passes during the dialog, the session completes. The app closes the dialog and runs the completion path. |
| B. Auto-pause on open | The dialog freezes the Timer. | Adds a Timer transition that Requirement 3 does not define. A user could also stall the session by opening the dialog and reading. |
| C. Freeze the display only | The clock keeps running but the screen stops. | The displayed time and the real focus time disagree. |

**Why A.** Requirement 3 defines the state machine exactly, so A adds no transition. The focused time stays honest. A user cannot use the dialog to stop the clock, and the dialog is a brief choice. The cost is a rare case where the session ends while the dialog is open, and that case has a clear rule (see Give-up Dialog below).

**Requirement note.** Replace the open-point bullet in `requirements.md` Assumptions with the decision. No acceptance criterion changes.

## State Machine and Timer Contract

### State Diagram

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> running: start()
  running --> paused: pause()
  paused --> running: resume()
  running --> completed: tick() at deadline
  running --> abandoned: abandon()
  paused --> abandoned: abandon()
  completed --> [*]
  abandoned --> [*]
```

"Light another" creates a new Timer. It does not reuse the old one, so `completed` and `abandoned` stay terminal inside one Timer object.

### Transition Table

Requirement 3 is the authority. Each row below matches one or more Requirement 3 clauses.

| Current status | Command or call | Result | Return value | Requirement |
|---|---|---|---|---|
| idle | `start()` | running; `startedAt = now` | none | 3.1, 4.1 |
| running | `start()` | no change | none | 3.15 |
| paused | `start()` | no change | none | 3.15 |
| completed, abandoned | `start()` | no change | none | 3.17 |
| running | `pause()` | paused; freeze `remainingMs` and `activeMs`; `pauseStartedAt = now` | none | 3.6, 3.7 |
| paused | `pause()` | no change | none | 3.16 |
| idle, completed, abandoned | `pause()` | no change | none | 3.17 |
| paused | `resume()` | running; `pausedTotalMs += now - pauseStartedAt` exactly once | none | 3.8, 3.14 |
| running, idle, completed, abandoned | `resume()` | no change | none | 3.17 |
| running | `tick()`, remaining > 0 | no change | `{ type: 'tick' }` | 3.9 |
| running | `tick()`, remaining = 0 | completed; freeze final values | `{ type: 'completed' }` | 3.10 |
| paused, idle, completed, abandoned | `tick()` | no change | `null` | 3.11, 3.12 |
| running | `abandon()` | abandoned; freeze `activeMs` and `remainingMs` at `now` | none | 3.18 |
| paused | `abandon()` | abandoned; keep the frozen values | none | 3.18 |
| idle, completed, abandoned | `abandon()` | no change | none | 3.17 |

**Expired deadline during a command.** If the deadline passes before a command is called, but `tick()` was not called yet, the command observes the crossing. `pause()` and `abandon()` then complete the session first. They set status `completed` and return `{ type: 'completed' }`. The app treats the return as the one completion event. `resume()` cannot hit this case because a paused session has a frozen, positive remaining time. The app also calls `tick()` before every command, so this path only runs on a race. This rule is a design choice that Requirement 3 does not spell out. It keeps the "exactly one completed" guarantee from Requirement 3.12. The user should confirm it in review.

### Derived Values

For each `now` read from the clock:

- `activeMs`
  - running: `clamp(now - startedAt - pausedTotalMs, 0, durationMs)`
  - paused, abandoned: the value frozen at pause or abandon
  - completed: `durationMs`
  - idle: `0`
- `remainingMs`
  - running: `clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs)` (Requirement 3.4)
  - paused, abandoned: the value frozen at pause or abandon
  - completed: `0`
  - idle: `durationMs`
- `remainingSec = remainingMs / 1000`, a float.
- `focusedSec = activeMs / 1000`, a float. Storage rounds it to whole seconds.

Clamping `activeMs` to `durationMs` keeps `focusedSec` from growing past the planned duration if `tick()` is late.

### Timer Interface

```js
createTimer({ durationSec, clock }) -> Timer
// durationSec: positive finite number, else throws TypeError (programmer error only)
// clock: () => number of monotonic milliseconds

Timer {
  start(): void
  pause(): { type: 'completed' } | undefined
  resume(): void
  abandon(): { type: 'completed' } | undefined
  tick(): { type: 'tick' } | { type: 'completed' } | null
  readonly status: 'idle' | 'running' | 'paused' | 'completed' | 'abandoned'
  readonly remainingMs: number
  readonly remainingSec: number
  readonly focusedSec: number
  readonly durationMs: number
  readonly durationSec: number
}

parseMinutes(text: string): number | null   // whole number 1..180, else null
```

`pause()` and `abandon()` return `{ type: 'completed' }` only in the expired-deadline case. Otherwise they return `undefined`. The app checks the return value. `state.js` never reads `performance.now()` (Requirement 3.2). The app passes `() => performance.now()` as the clock.

`parseMinutes` trims surrounding whitespace, then accepts only digits (`/^[0-9]+$/`) whose value is from 1 to 180 (Requirements 2.3 and 2.5). It rejects decimals, signs, exponents, and empty text.

### Timer Internal Fields

`durationMs`, `clock`, `status`, `startedAt`, `pausedTotalMs`, `pauseStartedAt`, `frozenActiveMs`, `frozenRemainingMs`. `durationMs = durationSec * 1000`.

## Components and Interfaces

### index.html

- Header with the brand text "Candlelight".
- `main.stage`, in this order: time display, canvas, controls, history strip. The layout order matches Requirement 15.3.
- Time display: `<p id="time" class="time">` with `mm:ss` text. It is not inside an `aria-live` element (Requirement 9.3).
- Canvas: `<canvas id="candle" aria-hidden="true">`.
- Duration presets: four `button` elements labelled "15 min", "25 min", "45 min", "60 min". The selected preset uses `aria-pressed`.
- Custom minutes: `<input id="custom" type="text" inputmode="numeric">` with a `<label>`. A validation message `<p id="custom-msg">` is linked with `aria-describedby`. The Start button is disabled while the value is invalid (Requirement 2.5).
- Controls: Start, Pause (label becomes "Resume"), Give up, Light another, and a sound toggle. Each is a native `button` whose visible text matches its `aria-label` (Requirement 17.1).
- Status region: `<p id="status" aria-live="polite">`. Only the completion message goes here.
- History strip: `<ul id="history">` with up to 12 stubs, newest first.
- Give-up dialog: `<dialog id="give-up" aria-modal="true" aria-labelledby="give-up-title">` with heading `#give-up-title`, buttons "Keep burning" (cancel) and "Give up" (confirm).

### styles.css

- Background gradient `#080605` to `#120d09` (Requirement 16.1).
- Text `#f5e6c8`; secondary text `#a89478`. The primary text contrast against `#080605` is above 4.5:1 (Requirement 16.4).
- Vignette: a radial gradient overlay. Grain: an SVG noise overlay with `pointer-events: none`. Its animation is disabled under `.reduce-motion`.
- Focus ring: `:focus-visible { outline: 2px solid #ffb347; outline-offset: 3px; }`.
- `.time` font stack: `Georgia, "Times New Roman", serif` (Requirement 9.5).
- Layout: a single column with `max-width` for the stage and `margin: 0 auto`. At 360 px the controls wrap with `flex-wrap`, and no element is wider than the viewport. The page sets `overflow-x: hidden` only as a last resort. Layout is checked by hand at 360 px (Requirement 15.1).
- Transitions: `transition-duration: 300ms` by default. `.reduce-motion *` and `@media (prefers-reduced-motion: reduce)` set it to `100ms` or less (Requirement 14.3).

### src/state.js

The pure Timer from the section above. It exports `createTimer` and `parseMinutes`. It has no imports.

### src/storage.js

Adapter over `localStorage` with pure helpers.

Public interface:

```js
createStorage({ storage = globalThis.localStorage, now = Date.now, makeId }) -> {
  loadHistory(): HistoryRecord[]           // reads once, returns a copy
  saveRecord(record): void                 // appends, enforces cap, writes
  history(): HistoryRecord[]               // in-memory list, oldest first
  loadMuted(): boolean
  saveMuted(muted: boolean): void
}
```

Pure helpers, exported for testing:

- `parseHistory(raw: string | null): HistoryRecord[]`. Returns `[]` for `null`, invalid JSON, or a non-array. Keeps only objects that pass the record shape check (see Data Models).
- `appendRecord(list, record, cap = 50): HistoryRecord[]`. Returns a new array with `record` last. Drops from the front while the length exceeds `cap`.
- `serializeHistory(list): string` is `JSON.stringify(list)`.
- `parseMuted(raw): boolean`. Returns `true` only for the JSON text `true`. Any other value, including missing, is `false` (Requirement 11.4).

Adapter behavior:

- `loadHistory` reads the key once at startup into memory. Later reads use memory.
- `saveRecord` computes `appendRecord(memory, record)`, sets memory to the result, then calls `setItem` inside `try/catch`. A thrown exception is swallowed and logged with `console.warn` only (Requirement 10.8). Memory keeps the record.
- `saveMuted` uses the same try/catch.

Requirement 10.7 says the app starts with an empty history for a bad value. The shape filter in `parseHistory` is a safety addition for the array case. It drops malformed entries inside a valid array instead of rendering them. This is the only behavior beyond the literal text, and it is called out for review.

### src/audio.js

WebAudio engine with a lazy context.

```js
createAudioEngine({ isMuted: () => boolean, AudioCtx = globalThis.AudioContext }) -> {
  ensureContext(): void        // creates the context only if !isMuted() and not yet created
  startAmbient(): void         // no-op if muted, no context, or already running
  stopAmbient(): void          // ramps gain to 0, stops source, disconnects after end
  playPuff(): void
  playChime(): void
  destroy(): void              // stops every node, closes the context
}
```

**Lifecycle rules.**

- The app calls `ensureContext()` only from the Start handler, which is a user gesture. The context is created once and reused (Requirement 12.2).
- While muted, `ensureContext()`, `startAmbient()`, `playPuff()`, and `playChime()` return without creating a context (Requirement 11.3). The app also never calls them while muted.
- If `AudioCtx` is missing, every method is a no-op. The app still runs silently (no error).
- If the context is `suspended` after creation, `ensureContext()` calls `resume()` inside the same gesture.

**Graph.**

- Ambient: one `AudioBufferSourceNode` looping a 2-second white-noise buffer generated once, then a `BiquadFilterNode` with `type = 'lowpass'`, `frequency = 400`, `Q = 0.7`, then a `GainNode` at `0.03`, then `destination`. `stopAmbient` ramps the gain to `0` over 0.3 s, calls `stop()` at the end of the ramp, then disconnects all nodes in the `onended` handler (Requirement 12.4).
- Puff: a one-shot noise source into a lowpass whose `frequency` ramps from `2000` to `200` over 1.2 s. Gain envelope: attack 0.01 s, decay to 0 over 1.2 s. Nodes disconnect on end (Requirement 12.5).
- Chime: three sine oscillators at 523.25, 659.25, and 783.99 Hz, each with a gain envelope (attack 0.02 s, exponential decay over 2.5 s). Nodes disconnect on end (Requirement 12.6).
- `destroy()` stops and disconnects every active node, then closes the context (Requirement 12.7).

**Mute during a session.** Turning sound off calls `stopAmbient()`. Turning it on during a running session calls `startAmbient()` inside the toggle gesture. Resume restarts the ambient loop, which is a design choice; Requirement 12.3 names only the session start.

### src/candle.js

Canvas 2D renderer. It holds no session state. The app passes it a frame description.

```js
createCandle(canvas) -> {
  resize(): void                 // backing store = client size * DPR, then ctx.setTransform(dpr,0,0,dpr,0,0)
  draw(frame: CandleFrame): void
  dispose(): void                // disconnects ResizeObserver
}

CandleFrame {
  mode: 'idle' | 'running' | 'paused' | 'completed' | 'abandoned',
  heightFraction: number,        // 1 at full, 0.12 for completed stub; running = remaining/durationMs
  flameLevel: number,            // 0..1, 0 when out
  time: number,                  // ms, used for flicker phase
  smokeProgress: number | null,  // 0..1 while abandoned smoke plays, else null
  reduceMotion: boolean
}
```

**Sizing (Requirements 13.1, 13.2, 13.3).** A `ResizeObserver` on the canvas calls `resize()`, which sets `width = clientWidth * dpr` and `height = clientHeight * dpr`, then calls `setTransform(dpr, 0, 0, dpr, 0, 0)` so drawing uses CSS pixels. After a resize, the app redraws the last frame. If `ResizeObserver` is missing, the app listens to `window` `resize` instead.

**Draw order.** Background glow, light pool, wax body with drips, wick, flame layers (outer `#ff6b1a`, mid `#ffb347`, core `#fff4c2`), then smoke. The wax body uses `#e8d8b8` (Requirement 16.2).

**Height.** The candle height is `heightFraction` times the full candle height. While running, `heightFraction = remainingMs / durationMs`, so the candle shortens in proportion to elapsed time (Requirement 4.4). Idle uses `1`. Completed uses the fixed stub height `0.12` with no flame (Requirement 5.1).

**Flame.** `flameLevel` scales the flame. Running uses `1`, paused and idle use a small idle flame (`0.35`), abandoned and completed use `0`. Layered sine and noise flicker runs off `time`.

**Reduced motion (Requirement 14.1).** When `reduceMotion` is true, the flame is drawn once with fixed phase, and `smokeProgress` is ignored. No smoke particles are drawn.

### Frame and Tick Loops

The app runs two loops.

| Loop | Mechanism | Active when | Rate |
|---|---|---|---|
| Tick loop | `setInterval(tickNow, 250)` | status running | 4 per second |
| Frame loop | `requestAnimationFrame` | running, or paused and idle, or abandoned for up to 3 s | Running: every frame. Paused and idle: throttled to one draw per 200 ms. Abandoned: every frame until 3 s elapse, then stop |

- `tickNow()` calls `timer.tick()`. Every non-null result goes through one handler. `{ type: 'tick' }` updates the time display only when `ceil(remainingSec)` changes (Requirement 9.2). `{ type: 'completed' }` runs the completion path.
- Visibility: on `visibilitychange`, the app calls `tickNow()` immediately, then redraws the candle (Requirement 13.4).
- Frame loop for paused and idle: rAF runs, but the handler returns early unless 200 ms passed since the last draw (Requirement 13.6, 13.7). This is one redraw per 200 ms at most.
- Completed stops the frame loop after one final draw of the stub (Requirement 13.8).
- Abandoned draws smoke until `smokeProgress` reaches 1 at 3 s, then stops the loop (Requirement 13.9).
- Reduced motion: no frame loop runs for flicker. The app draws one frame on each state change and resize. The time display still updates from the tick loop, which is not an animation.

### Time Display

`formatTime(remainingSec)` returns `mm:ss` from `Math.ceil(remainingSec)` clamped to `[0, 5999]`. Using `ceil` means the display shows `00:01` until the deadline. A `textContent` write happens only when the string changes.

### Give-up Dialog

**Open.** Clicking "Give up" or pressing Esc during `running` or `paused` (with the keyboard rules below) stores the opener element, calls `dialog.showModal()`, and moves focus to "Keep burning" (the safe default).

**Tab cycling (Requirement 6.3).** A `keydown` listener on the dialog finds the focusable elements inside it. Tab on the last element goes to the first, and Shift+Tab on the first goes to the last. This runs regardless of native behavior.

**Confirm.** "Give up" calls `timer.abandon()`, which runs the abandon path (see the Session Flow section). Then `dialog.close()`.

**Cancel.** "Keep burning" calls `dialog.close()`. The `close` event handler restores focus to the stored opener (Requirement 6.5, 17.4).

**Native dismissal.** Esc inside an open dialog fires `cancel`. The browser closes the dialog, and the `close` handler restores focus, which is the same path as Cancel. This matches Requirement 6.6, which allows native cancel.

**Expired deadline while open.** The tick loop keeps running. If the deadline passes while the dialog is open, `tick()` returns `completed`. The app runs the completion path, closes the dialog without calling `abandon()`, and moves focus to the completion message in `#status`, because the opener control is no longer valid. This is the one case where focus does not return to the opener. It is a design choice that follows from the decision above.

**Opener missing.** If the opener is gone when focus returns (for example after completion), focus goes to the "Light another" button if visible, otherwise to the `#status` element. `#status` gets `tabindex="-1"` for this use.

### Session Flow

```mermaid
sequenceDiagram
  participant U as User
  participant A as app.js
  participant T as Timer
  participant S as storage.js
  participant Au as audio.js
  participant C as candle.js
  U->>A: Start
  A->>Au: ensureContext (if not muted), startAmbient
  A->>T: start()
  A->>A: start tick and frame loops
  U->>A: Give up, then confirm
  A->>T: abandon()
  A->>Au: stopAmbient, playPuff (if not muted)
  A->>S: saveRecord(abandoned)
  A->>C: smoke for up to 3 s, then stop
  Note over A: Light another enabled, stub added
```

**Completion path.** Stop ambient. Play chime if not muted. Save record with `status: 'completed'`, `focusedSec` = `durationSec`. Set `#status` text to the completion message. Draw the stub. Stop the tick and frame loops. Show "Light another" (Requirement 5.1 to 5.5).

**Abandon path.** Stop ambient. Play puff if not muted. Save record with `status: 'abandoned'`, `focusedSec = Math.round(timer.focusedSec)`. Start the smoke animation. Show "Light another". Add the stub to the strip (Requirement 6.4 to 6.8).

**Light another.** Discards the Timer reference and returns to idle with a full candle (Requirement 7.1). The duration selection is kept.

**Reload.** Nothing is persisted during a session, so a reload loses a running or paused session with no record (Requirement 10.6).

### Keyboard Decision Table

The Shortcut_Handler is a single `keydown` listener on `document`. It reads the event, the focused element's kind, the status, and whether the dialog is open. It returns one action.

Element kinds:

- `text-entry`: `input`, `textarea`, `select`, or `[contenteditable]`
- `button-or-link`: `button` or `a[href]`
- `other`: everything else, including `body`

Modifiers: `ctrl`, `alt`, `meta`, `shift`.

Rows are checked in order. The first match wins.

| # | Key | Repeat | Dialog open | Focus kind | Modifiers | Status | Action |
|---|---|---|---|---|---|---|---|
| 1 | Tab | any | yes | any | any | any | Cycle focus inside the dialog (Req 6.3) |
| 2 | Space | yes | any | any | any | any | Ignore the event, and do not call preventDefault (Req 8.3) |
| 3 | Space | any | yes | any | any | any | Browser default (Req 8.2) |
| 4 | Space | any | no | `button-or-link` or `text-entry` | any | any | Browser default (Req 8.2) |
| 5 | Space | no | no | `other` | none | idle | Start; `preventDefault` |
| 6 | Space | no | no | `other` | none | running | Pause; `preventDefault` |
| 7 | Space | no | no | `other` | none | paused | Resume; `preventDefault` |
| 8 | Space | no | no | `other` | any of ctrl, alt, meta | any | No action (design choice to keep browser shortcuts) |
| 9 | Space | no | no | `other` | none | completed, abandoned | No action |
| 10 | Esc | yes | any | any | any | any | Ignore (Req 8.5) |
| 11 | Esc | any | yes | any | any | any | Ignore; native cancel may close the dialog (Req 8.6) |
| 12 | Esc | any | no | `text-entry` | any | any | Ignore (Req 8.7) |
| 13 | Esc | no | no | `button-or-link` or `other` | any of ctrl, alt, meta, shift | any | Ignore (Req 8.8) |
| 14 | Esc | no | no | `button-or-link` or `other` | none | running, paused | Open the give-up dialog; `preventDefault` (Req 8.4, 6.1) |
| 15 | Esc | no | no | `button-or-link` or `other` | none | idle, completed, abandoned | No action |
| 16 | R | any | yes | any | any | any | Ignore (Req 7.3) |
| 17 | R | any | no | `text-entry` | any | any | Ignore (Req 7.7) |
| 18 | R | any | no | any non-text | any of ctrl, alt, meta, shift | any | Ignore (Req 7.8) |
| 19 | R | any | no | any non-text | none | completed, abandoned | Return to idle (Req 7.2) |
| 20 | R | any | no | any non-text | none | idle, running, paused | No action |

Notes:

- Row 19 handles auto-repeat by doing nothing extra, because returning to idle is idempotent.
- Row 8 and row 13 ignore Space and Esc with modifiers. Requirements 8.8 names Esc and R only, so Space with modifiers is a design choice.
- The custom minutes input is `text-entry`, so Space, Esc, and R all reach the input (Req 8.9).
- Every row that acts calls `preventDefault` only when the action would otherwise scroll or trigger a browser shortcut.

### Accessibility Details

- Every control is a native `button`. Labels match visible text.
- `aria-pressed` marks the selected duration preset.
- The Pause control's label changes to "Resume" while paused (Requirement 4.2).
- The give-up dialog uses `aria-modal="true"` and `aria-labelledby`, and focus returns to the opener (Requirement 17.3, 17.4).
- `#status` is the only `aria-live` region. The time display is outside it (Requirement 9.3).
- `:focus-visible` gives a visible ring on every control (Requirement 17.2).

## Data Models

### Timer State (in memory, not persisted)

```ts
type Status = 'idle' | 'running' | 'paused' | 'completed' | 'abandoned';
interface TimerState {
  durationMs: number;        // durationSec * 1000
  status: Status;
  startedAt: number | null;  // clock ms
  pausedTotalMs: number;     // total completed pause time
  pauseStartedAt: number | null;
  frozenActiveMs: number | null;
  frozenRemainingMs: number | null;
}
```

### HistoryRecord (persisted)

```ts
interface HistoryRecord {
  id: string;          // crypto.randomUUID() when available, else a timestamp plus random suffix
  startedAt: number;   // wall-clock epoch ms, from Date.now() at Start
  endedAt: number;     // wall-clock epoch ms, from Date.now() at completion or abandon
  durationSec: number; // planned duration, integer seconds
  focusedSec: number;  // focused time, integer seconds (rounded)
  status: 'completed' | 'abandoned';
}
```

`startedAt` and `endedAt` are wall-clock values from `Date.now()`, which the app reads, not the Timer. The Timer's clock is monotonic and not a date. Record times are for display and ordering only.

### Storage Keys

| Key | Value | Written when |
|---|---|---|
| `candlelight.sessions.v1` | JSON array of HistoryRecord, oldest first | A session completes or is abandoned (Req 10.1, 10.3) |
| `candlelight.muted.v1` | JSON `true` or `false` | The sound toggle is activated (Req 11.1) |

### Record Validation (parseHistory)

An item is kept only when all of these hold:

- `id` is a string.
- `startedAt`, `endedAt`, `durationSec`, and `focusedSec` are finite numbers.
- `status` is `'completed'` or `'abandoned'`.

### Cap and Order

- Storage keeps at most 50 records, oldest removed first (Requirement 10.4).
- The strip shows the 12 most recent, newest first (Requirement 10.5). The strip slices from the end of the array and reverses it.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT applies to `src/state.js` and to the pure helpers in `src/storage.js`. Those are pure functions with clear inputs and outputs. The canvas, audio, DOM, and keyboard behavior do not fit PBT. Those use the example and manual checks in the Testing Strategy.

**Generator descriptions.** Instead of external libraries, the project uses a hand-written seeded pseudo-random generator (mulberry32) that is deterministic across runs. Each property uses JavaScript-style generator descriptions:

- `durationSec`: integer from 1 to 10800 (3 hours)
- Clock advances: integer from 0 to 600000 (10 minutes) per step
- Commands: `start`, `pause`, `resume`, `tick`, `abandon` drawn from the set

These generators ensure deterministic coverage while testing universal properties.

### Property 1: Remaining time follows the clamped formula

*For any* duration `durationSec` in [1, 10800] and any sequence of clock advances and Timer commands, whenever the Timer status is `running` at an observation time `now`, `remainingMs` equals `clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs)`, and `0 <= remainingMs <= durationMs` holds at every observation.

**Validates: Requirements 3.4, 3.5**

### Property 2: Paused display does not change

*For any* duration, any pause instant, and any sequence of clock advances taken while paused, `remainingSec` and `focusedSec` read during the pause equal the values read at the moment of pausing.

**Validates: Requirements 3.6, 3.13**

### Property 3: Focused time counts only running time

*For any* duration and any sequence of `start`, `pause`, `resume`, and clock advances that keeps the deadline unreached, `focusedSec` at each observation equals the total clock time spent in the `running` status up to that observation, as tracked by an independent reference model. Resume adds no pause time.

**Validates: Requirements 3.8, 3.14, 3.18**

### Property 4: Completion happens once and terminal states are absorbing

*For any* duration and any sequence of commands and clock advances:

- across all calls, the number of results equal to `{ type: 'completed' }` is at most 1;
- once status is `completed` or `abandoned`, every later `start`, `pause`, `resume`, and `abandon` leaves the observable state unchanged;
- once status is `completed` or `abandoned`, every later `tick()` returns `null`.

**Validates: Requirements 3.10, 3.11, 3.12, 3.17**

### Property 5: Storage cap keeps the newest records in order

*For any* list of valid HistoryRecords of length `n` appended in sequence, `appendRecord` returns a list of length `min(n, 50)` whose entries are the last `min(n, 50)` appended records, in the same order.

**Validates: Requirements 10.4**

### Property 6: History serialization round-trips, and parsing never throws

*For any* list of valid HistoryRecords, `parseHistory(serializeHistory(list))` deep-equals `list`. *For any* string input, including invalid JSON, `parseHistory` returns an array and does not throw. *For any* string whose JSON value is not an array, `parseHistory` returns `[]`.

**Validates: Requirements 10.2, 10.7**

## Error Handling

| Failure | Detection | Response | Requirement |
|---|---|---|---|
| localStorage `setItem` throws (quota, private mode) | `try/catch` in `saveRecord` and `saveMuted` | Keep the in-memory history, warn in console, continue | 10.8 |
| localStorage read throws | `try/catch` in `loadHistory` | Start with an empty history | 10.7 |
| History value is missing, invalid JSON, or not an array | `parseHistory` checks | Return `[]` silently | 10.7 |
| Malformed item inside a valid array | Shape check in `parseHistory` | Drop that item, keep the rest (design choice, flagged) | 10.7 |
| Mute value is unrecognized | `parseMuted` | Treat as off | 11.4 |
| AudioContext constructor missing | Feature check in `createAudioEngine` | Every audio method is a no-op | 12 |
| AudioContext created suspended | `state` check after creation | Call `resume()` in the same gesture | 12.2 |
| Invalid custom minutes | `parseMinutes` returns `null` | Disable Start, show message via `aria-describedby` | 2.5 |
| Timer given a non-positive or non-finite duration | Check in `createTimer` | Throw `TypeError`. The app never passes one, so this is a programmer error. | 3.1 |
| Deadline reached during `pause` or `abandon` | Check inside the command | Complete the session and return `{ type: 'completed' }` | 3.12 |
| Deadline reached while give-up dialog is open | `tick()` returns completed | Close the dialog, run the completion path, move focus to `#status` | 6 |
| Background tab throttles timers | Completion still fires within about 1 s | Also call `tick()` on `visibilitychange` | 3.12 |
| `ResizeObserver` missing | Feature check | Fall back to `window` resize | 13.3 |
| `matchMedia` missing | Feature check | Treat motion as full, no reduced-motion class | 14 |
| `crypto.randomUUID` missing | Feature check | Timestamp plus random suffix for `id` | 10.2 |
| `showModal` missing (very old browser) | Feature check | Show the dialog with the `open` attribute and keep the same focus rules | 6 |

Errors never reach `window.onerror`. The app does not throw from event handlers, which keeps the console clean (Requirement 1.4).

## Testing Strategy

### Approach

- **Unit (example) tests** check fixed scenarios and edge cases.
- **Property tests** check universal statements over generated inputs using a hand-written seeded pseudo-random generator (mulberry32). The generator is deterministic across runs, satisfying the zero-dependency constraint.
- **Browser checks** cover canvas, audio, DOM, keyboard, and layout. These are manual checklists, because the Node test runner has no DOM.
- **Static checks** run `node --check` on every `.js` file in `src/` and `tests/` (Requirement 18.3).

### Test Count and Scripts (Requirement 18.2)

`npm test` runs only `tests/state.test.mjs`, which has exactly 9 tests, all passing. The count stays exact because `npm test` runs one file.

`package.json` scripts (zero dependencies):

```json
{
  "type": "module",
  "scripts": {
    "test": "node --test tests/state.test.mjs",
    "check": "node scripts/check.mjs"
  }
}
```

`scripts/check.mjs` reads `src/` and `tests/`, finds each `.js` file, and runs `node --check` on each. It exits non-zero on any failure.

### tests/state.test.mjs: 9 Tests

All 9 tests are in a single file. Tests 1-4 are example tests for fixed scenarios. Tests 5-9 are property tests using the hand-written seeded generator (mulberry32) that produces deterministic test runs.

The generator uses JavaScript-style descriptions:
- `durationSec`: integer from 1 to 10800 (3 hours)
- Clock advances: integer from 0 to 600000 (10 minutes) per step
- Commands: `start`, `pause`, `resume`, `tick`, `abandon` drawn from the set

| # | Test | Type | Covers |
|---|---|---|---|
| 1 | Pause for 300 seconds leaves `remainingSec` unchanged | Example | Req 18.4, 3.13 |
| 2 | Resume after a pause counts only active time in `focusedSec` | Example | Req 18.5, 3.14 |
| 3 | Crossing the deadline while backgrounded yields exactly one `completed` | Example | Req 18.6, 3.12 |
| 4 | `start()` twice and `pause()` twice leave the state unchanged after the first call | Example | Req 18.7, 3.15, 3.16 |
| 5 | Property 1: remaining time follows the clamped formula | Property | 3.4, 3.5 |
| 6 | Property 2: paused display does not change | Property | 3.6, 3.13 |
| 7 | Property 3: focused time counts only running time | Property | 3.8, 3.14, 3.18 |
| 8 | Property 4: completion happens once and terminal states are absorbing | Property | 3.10, 3.11, 3.12, 3.17 |
| 9 | Storage cap and serialization (Property 5-6) | Property | 10.2, 10.4, 10.7 |

Tests 1-4 are named in Requirements 18.4-18.7. Tests 5-9 cover the six correctness properties: Properties 1-4 for the timer state machine (state.js) and Properties 5-6 for storage helpers (storage.js).

**Deterministic property testing.** Each property test runs with a seeded mulberry32 generator that produces the same sequence of inputs across test runs, ensuring reproducibility. The generator covers the full input space described above.

### Browser Checklist (manual, before commit)

- No console errors across page load and one full session (Req 1.4).
- Start, pause, resume, complete. Start, give up. Reload, history persists (Req 10.1, 10.5).
- Give-up dialog: Tab cycles, Esc closes, focus returns to the opener.
- Keyboard table rows 1 to 20 checked in a focused button, a text field, and the body.
- 360 px viewport: no horizontal scroll, every control reachable.
- Reduced motion on: no flicker loop, no smoke, transitions at 100 ms or less.
- Mute on: DevTools shows no AudioContext created (Req 11.3).

### Coverage Notes

- The clamped formula, pause freeze, focused time, and completion rules are each covered by a property test and, where Requirement 3 names a scenario, by an example.
- Canvas and audio have no automated tests. The checklist covers them.

## Design Decisions for Review

1. **Give-up dialog keeps the timer running.** See the decision section above. The requirements note in `requirements.md` Assumptions records it.
2. **Expired-deadline rule for `pause()` and `abandon()`.** Requirement 3 does not cover this case. The design completes the session instead of pausing or abandoning. The user should confirm.
3. **Zero-dependency property testing.** Requirement 1.3 bans runtime dependencies. The project uses a hand-written seeded generator (mulberry32) instead of external libraries like fast-check. Property tests run deterministically with deterministic coverage.
4. **All tests in one file.** Requirement 18.2 says 9 of 9 tests for the `npm test` run. All 9 tests live in `tests/state.test.mjs`. Storage property tests (5-6) are included in the same file.
5. **Malformed items are dropped inside a valid history array.** Requirement 10.7 covers only non-array and invalid JSON. This is a small addition.
6. **Space with Ctrl, Alt, or Meta is ignored.** Requirement 8 does not say this. It avoids hijacking browser shortcuts.
7. **Ambient audio restarts on resume.** Requirement 12.3 names only session start.
