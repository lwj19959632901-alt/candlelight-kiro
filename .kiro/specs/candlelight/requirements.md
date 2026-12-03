# Requirements Document

## Introduction

Candlelight is a single-page focus timer. A candle burns down over the planned length of a session: the candle shortens, the flame flickers, and the room darkens. A session ends in one of two ways. It completes when the timer reaches zero, or it is abandoned when the user gives up. Completed and abandoned sessions are saved to browser localStorage and shown as candle stubs in a history strip.

The app is built with vanilla HTML, CSS, and ES modules. It has no framework, no build step, no runtime dependencies, and no external assets. Canvas 2D draws the candle and flame, and WebAudio generates all sound. The app runs from any static file server. It does not run from `file://` because ES modules require HTTP.

Source of truth: `BRIEF.md` in the repository root. Prior-work disclosure: `DISCLOSURE.md`. This rebuild copies no source code from the prototype repository.

## Glossary

- **Candlelight_App**: The static web application made of `index.html`, `styles.css`, and the ES modules in `src/`.
- **Timer**: The pure timer logic in `src/state.js`. It holds status, remaining time, and focused time, and it has no DOM access.
- **Clock**: The injected function passed to `createTimer` that returns monotonic milliseconds.
- **Session**: One run of the Timer from start until it reaches `completed` or `abandoned`.
- **Planned_Duration**: The length in seconds chosen before a Session starts. Stored as `durationSec`.
- **Focused_Time**: The active elapsed seconds of a Session, excluding paused time. Exposed as `focusedSec`.
- **Candle_Canvas**: The `canvas` element that draws the candle, wick, flame, smoke, and glow.
- **Time_Display**: The DOM text element that shows the remaining time of the Session.
- **Storage_Module**: `src/storage.js`. It reads and writes the session history and the Mute_Setting in localStorage.
- **History_Store**: The session history kept by the Storage_Module under the key `candlelight.sessions.v1`.
- **Mute_Setting**: The persisted sound on or off value kept under the key `candlelight.muted.v1`.
- **Audio_Engine**: The WebAudio module in `src/audio.js`.
- **Give_Up_Dialog**: The in-page modal dialog that confirms abandoning a Session. It is not the native `confirm()` function.
- **Reduced_Motion_Setting**: The current value of the `prefers-reduced-motion: reduce` media query.
- **Shortcut_Handler**: The keyboard logic in `src/app.js` that maps Space, Esc, and R to app actions.
- **Stub**: A small candle drawing that represents one saved Session in the history strip.

## Requirements

### Requirement 1: Static Delivery

**User Story:** As a visitor, I want to run the app from any static file server, so that I can use it without installing tools or building anything.

#### Acceptance Criteria

1. THE Candlelight_App SHALL load `index.html`, `styles.css`, and its ES modules from a static file server without a build step.
2. THE Candlelight_App SHALL request no external scripts, stylesheets, fonts, images, or network resources.
3. THE Candlelight_App SHALL list no runtime dependencies in `package.json`, and `package.json` SHALL set `"type": "module"`.
4. WHEN the Candlelight_App loads in a browser served over HTTP, THE Candlelight_App SHALL produce zero console errors during page load and during one complete Session.
5. THE README.md SHALL state the command that starts a static server and the URL to open, and SHALL state that `file://` is not supported.

### Requirement 2: Idle State and Duration Selection

**User Story:** As a user, I want to choose how long to focus before I light the candle, so that I can match a session to my available time.

#### Acceptance Criteria

1. WHEN the Candlelight_App loads, THE Candlelight_App SHALL show the idle state with a full-height candle and a small idle flame.
2. THE Candlelight_App SHALL provide duration preset controls for 15, 25, 45, and 60 minutes.
3. THE Candlelight_App SHALL provide a custom minutes input that accepts whole numbers from 1 to 180.
4. WHEN the user selects a duration preset, THE Candlelight_App SHALL set the Planned_Duration to that preset in seconds.
5. IF the custom minutes input holds a value that is not a whole number from 1 to 180, THEN THE Candlelight_App SHALL disable the Start control and show a validation message linked to the input through `aria-describedby`.

### Requirement 3: Timer Contract

**User Story:** As a developer, I want the timer logic to be a pure module with an injected clock, so that the timer can be tested deterministically in Node.

#### Acceptance Criteria

1. THE Timer SHALL be created by calling `createTimer({ durationSec, clock })`, where `clock` returns monotonic milliseconds.
2. THE Timer SHALL read time only through the injected `clock` and SHALL NOT call `performance.now()` or any other global time source.
3. THE Timer SHALL expose `status` with one of the values `idle`, `running`, `paused`, `completed`, or `abandoned`.
4. WHILE the Timer has status `running`, THE Timer SHALL compute `remainingMs` as `clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs)`, where `now` is the current value from `clock`.
5. THE Timer SHALL expose `remainingSec` and `focusedSec` as numeric values.
6. WHILE the Timer has status `paused`, THE Timer SHALL keep `remainingSec` equal to the value it had at the moment of pausing.
7. WHEN `pause()` is called during a Session that has status `running`, THE Timer SHALL set status to `paused` and record the pause start time.
8. WHEN `resume()` is called during a Session that has status `paused`, THE Timer SHALL set status to `running` and add the length of the completed pause to `pausedTotalMs` exactly once.
9. WHEN `tick()` is called while the Timer has status `running` and `remainingMs` is greater than zero, THE Timer SHALL return `{ type: 'tick' }`.
10. WHEN `tick()` is called while the Timer has status `running` and `remainingMs` reaches zero, THE Timer SHALL set status to `completed` and return `{ type: 'completed' }`.
11. WHILE the Timer does not have status `running`, THE Timer SHALL return `null` from `tick()`.
12. WHEN the deadline passes while the Candlelight_App is in the background and `tick()` is called afterward, THE Timer SHALL return `{ type: 'completed' }` exactly once across all later calls.
13. WHILE the Timer has status `paused` for 300 seconds, THE Timer SHALL report the same `remainingSec` before and after that pause.
14. WHEN `resume()` is called after a pause, THE Timer SHALL increase `focusedSec` only by the active time elapsed after the resume.
15. IF `start()` is called while the Timer has status `running` or `paused`, THEN THE Timer SHALL leave its state unchanged.
16. IF `pause()` is called while the Timer has status `paused`, THEN THE Timer SHALL leave its state unchanged.
17. IF `start()`, `pause()`, `resume()`, or `abandon()` is called after the Timer has status `completed` or `abandoned`, THEN THE Timer SHALL leave its state unchanged.
18. WHEN `abandon()` is called while the Timer has status `running` or `paused`, THE Timer SHALL set status to `abandoned` and keep `focusedSec` at the active time elapsed up to that call.

### Requirement 4: Starting, Pausing, and Resuming a Session

**User Story:** As a user, I want to start, pause, and resume my focus session, so that interruptions do not cost me the time I already focused.

#### Acceptance Criteria

1. WHEN the user activates the Start control in the idle state, THE Candlelight_App SHALL call `timer.start()` with the current Planned_Duration.
2. WHEN the user activates the Pause control during a running Session, THE Candlelight_App SHALL call `timer.pause()` and change the control label to "Resume".
3. WHEN the user activates the Resume control during a paused Session, THE Candlelight_App SHALL call `timer.resume()` and continue from the remaining time.
4. WHILE the Session has status `running`, THE Candle_Canvas SHALL shorten the candle height in proportion to the fraction of Planned_Duration elapsed.
5. WHILE the Session has status `running`, THE Candlelight_App SHALL darken the room background as the fraction of Planned_Duration elapsed increases.
6. WHILE the Session has status `paused`, THE Candle_Canvas SHALL hold the flame still, except for the slow idle flicker defined in Requirement 13.

### Requirement 5: Completing a Session

**User Story:** As a user, I want a clear and pleasant ending when my time is up, so that I know the session is done.

#### Acceptance Criteria

1. WHEN the Timer returns `{ type: 'completed' }`, THE Candle_Canvas SHALL extinguish the flame and leave the candle as a short wax Stub.
2. WHEN the Timer returns `{ type: 'completed' }` and the Mute_Setting is off, THE Audio_Engine SHALL play the completion chime.
3. WHEN the Timer returns `{ type: 'completed' }`, THE Storage_Module SHALL save a History_Store record with `status` set to `completed`.
4. WHEN the Timer returns `{ type: 'completed' }`, THE Candlelight_App SHALL place the completion message in an element with `aria-live="polite"`.
5. WHEN a Session has status `completed`, THE Candlelight_App SHALL show a "Light another" control.

### Requirement 6: Giving Up a Session

**User Story:** As a user, I want to give up a session deliberately and with a confirmation step, so that I do not abandon a session by accident.

#### Acceptance Criteria

1. WHEN the user activates the Give up control or presses Esc during a Session that has status `running` or `paused`, THE Candlelight_App SHALL open the Give_Up_Dialog.
2. WHEN the Give_Up_Dialog opens, THE Candlelight_App SHALL move focus to an element inside the Give_Up_Dialog.
3. WHILE the Give_Up_Dialog is open, THE Candlelight_App SHALL keep Tab and Shift+Tab focus cycling among elements inside the Give_Up_Dialog.
4. WHEN the user confirms giving up in the Give_Up_Dialog, THE Timer SHALL call `abandon()`, THE Candle_Canvas SHALL show a smoke puff at the flame, and THE Audio_Engine SHALL play the puff sound when the Mute_Setting is off.
5. WHEN the user cancels the Give_Up_Dialog, THE Candlelight_App SHALL close the Give_Up_Dialog and return focus to the element that opened it.
6. WHEN the Session is abandoned, THE Storage_Module SHALL save a History_Store record with `status` set to `abandoned`.
7. WHEN the Session is abandoned, THE Candlelight_App SHALL add a Stub for that Session to the history strip.
8. WHEN the Session is abandoned, THE Candlelight_App SHALL show a "Light another" control.

### Requirement 7: Returning to Idle

**User Story:** As a user, I want to start another session right after one ends, so that I can keep focusing without extra steps.

#### Acceptance Criteria

1. WHEN the user activates the "Light another" control, THE Candlelight_App SHALL return to the idle state with a full-height candle.
2. WHILE the Session has status `completed` or `abandoned`, WHEN the user presses R and no text field has focus and no Ctrl, Alt, Meta, or Shift key is held, THE Candlelight_App SHALL return to the idle state.
3. WHILE the Give_Up_Dialog is open, THE Shortcut_Handler SHALL ignore R key presses.

### Requirement 8: Keyboard Controls

**User Story:** As a keyboard user, I want Space, Esc, and R to control the session, so that I can use the app without a pointer.

#### Acceptance Criteria

1. WHEN the user presses Space while focus is not on a button, a link, a text field, or inside the open Give_Up_Dialog, THE Shortcut_Handler SHALL toggle between start (or resume) and pause.
2. WHILE focus is on a button, a link, a text field, or inside the open Give_Up_Dialog, THE Shortcut_Handler SHALL leave Space key presses to the browser's default behavior.
3. WHEN a Space keydown event is an auto-repeat from holding the key, THE Shortcut_Handler SHALL ignore that event.
4. WHEN the user presses Esc during a Session that has status `running` or `paused`, THE Shortcut_Handler SHALL open the Give_Up_Dialog, including when a button has focus.
5. WHEN an Esc keydown event is an auto-repeat from holding the key, THE Shortcut_Handler SHALL ignore that event, so that the dialog cannot reopen during the same key hold.
6. WHILE the Give_Up_Dialog is open, THE Shortcut_Handler SHALL ignore Esc key presses that would open the dialog. The browser's native dialog cancel behavior MAY still close the open dialog.
7. WHILE focus is in an `input`, `textarea`, `select`, or `contenteditable` element, THE Shortcut_Handler SHALL ignore Esc and R key presses.
8. WHILE Ctrl, Alt, Meta, or Shift is held, THE Shortcut_Handler SHALL ignore Esc and R key presses.
9. WHILE focus is in the custom minutes input, THE Candlelight_App SHALL pass typed characters to the input without Shortcut_Handler interception.

### Requirement 9: Time Display

**User Story:** As a user, I want to read the remaining time clearly without being interrupted by screen reader announcements, so that I can glance at the timer while I work.

#### Acceptance Criteria

1. THE Time_Display SHALL show the remaining time as real DOM text in `mm:ss` format.
2. THE Time_Display SHALL change its text no more than once per second.
3. THE Time_Display SHALL NOT be inside an element with `aria-live`.
4. THE Candle_Canvas SHALL have the attribute `aria-hidden="true"`.
5. THE Time_Display SHALL use the font stack Georgia, then "Times New Roman", then the generic `serif` family.

### Requirement 10: Session History Storage

**User Story:** As a returning user, I want my past sessions to stay after I reload the page, so that I can see my progress over time.

#### Acceptance Criteria

1. WHEN a Session is completed or abandoned, THE Storage_Module SHALL write the History_Store to localStorage under the key `candlelight.sessions.v1`.
2. THE Storage_Module SHALL store each History_Store record with the fields `id`, `startedAt`, `endedAt`, `durationSec`, `focusedSec`, and `status`, where `durationSec` is the Planned_Duration and `focusedSec` is the Focused_Time.
3. THE Storage_Module SHALL write to localStorage only when a Session completes or is abandoned, and SHALL NOT write during animation frames.
4. THE Storage_Module SHALL keep at most 50 History_Store records and remove the oldest record first when a new record exceeds that limit.
5. THE Candlelight_App SHALL render the 12 most recent History_Store records as Stubs in the history strip, newest first.
6. WHEN the page reloads during a Session that has status `running` or `paused`, THE Candlelight_App SHALL discard that Session and SHALL NOT write a History_Store record for it.
7. IF the stored value under `candlelight.sessions.v1` is missing, is not valid JSON, or is not an array, THEN THE Storage_Module SHALL return an empty History_Store and THE Candlelight_App SHALL start without showing an error.
8. IF a localStorage write throws an exception, THEN THE Storage_Module SHALL keep the in-memory History_Store and THE Candlelight_App SHALL continue running without an uncaught error.

### Requirement 11: Mute Setting

**User Story:** As a user, I want to silence all sounds and have that choice remembered, so that the app stays quiet when I need it to.

#### Acceptance Criteria

1. WHEN the user activates the mute toggle, THE Storage_Module SHALL write the new Mute_Setting to localStorage under the key `candlelight.muted.v1`.
2. WHEN the Candlelight_App loads, THE Candlelight_App SHALL read the Mute_Setting from `candlelight.muted.v1` and apply it before any sound can play.
3. WHILE the Mute_Setting is on, THE Audio_Engine SHALL NOT create or start an AudioContext.
4. IF the value under `candlelight.muted.v1` is missing or is not a recognized value, THEN THE Storage_Module SHALL treat the Mute_Setting as off.

### Requirement 12: Generated Audio

**User Story:** As a user, I want a quiet ambient tone and soft sound cues generated in the browser, so that the app needs no audio files.

#### Acceptance Criteria

1. THE Audio_Engine SHALL generate all sounds with WebAudio and SHALL load no audio files.
2. WHEN the user first activates Start while the Mute_Setting is off, THE Audio_Engine SHALL create one AudioContext and reuse that AudioContext for all later sounds.
3. WHEN a Session starts with the Mute_Setting off, THE Audio_Engine SHALL start a quiet ambient loop built from low-pass filtered noise.
4. WHEN a Session is paused, completed, or abandoned, THE Audio_Engine SHALL stop the ambient loop and disconnect its nodes.
5. WHEN a Session is abandoned with the Mute_Setting off, THE Audio_Engine SHALL play a short noise puff with a low-pass filter sweep.
6. WHEN a Session completes with the Mute_Setting off, THE Audio_Engine SHALL play a soft chime built from sine partials.
7. THE Audio_Engine SHALL expose `destroy()`, which stops all sounds and disconnects all nodes.

### Requirement 13: Candle Canvas Rendering

**User Story:** As a user, I want a sharp, animated candle on any screen density, so that the flame looks real on my display.

#### Acceptance Criteria

1. THE Candle_Canvas SHALL set its backing store width to `clientWidth * devicePixelRatio` and its height to `clientHeight * devicePixelRatio`.
2. THE Candle_Canvas SHALL scale its 2D drawing context by `devicePixelRatio` so that drawing coordinates use CSS pixels.
3. WHEN the Candle_Canvas element changes size, THE Candlelight_App SHALL resize the backing store and redraw the Candle_Canvas, as observed through `ResizeObserver`.
4. WHEN the document visibility changes, THE Candlelight_App SHALL redraw the Candle_Canvas.
5. WHILE the Session has status `running`, THE Candlelight_App SHALL run the animation loop with `requestAnimationFrame`.
6. WHILE the Session has status `paused`, THE Candlelight_App SHALL run only a slow idle flicker, at no more than one redraw per 200 ms.
7. WHILE the Session has status `idle`, THE Candlelight_App SHALL run only a slow idle flicker, at no more than one redraw per 200 ms.
8. WHEN the Session has status `completed`, THE Candlelight_App SHALL stop the animation loop after the candle is drawn as a Stub.
9. WHEN the Session has status `abandoned`, THE Candlelight_App SHALL play the smoke animation for no more than 3 seconds and then stop the animation loop.

### Requirement 14: Reduced Motion

**User Story:** As a user who is sensitive to motion, I want the app to hold still, so that I can use it without discomfort.

#### Acceptance Criteria

1. WHILE the Reduced_Motion_Setting is `reduce`, THE Candle_Canvas SHALL draw a static flame and SHALL NOT draw smoke particles.
2. WHILE the Reduced_Motion_Setting is `reduce`, THE Candlelight_App SHALL disable the grain animation.
3. WHILE the Reduced_Motion_Setting is `reduce`, THE Candlelight_App SHALL set every CSS transition duration to 100 ms or less.
4. WHEN the Reduced_Motion_Setting changes, THE Candlelight_App SHALL re-read the `prefers-reduced-motion` media query and apply the new value without a page reload.

### Requirement 15: Responsive Layout

**User Story:** As a phone user, I want the full app to fit my screen, so that I can start and stop sessions on a small device.

#### Acceptance Criteria

1. WHEN the viewport is 360 px wide, THE Candlelight_App SHALL display all controls without horizontal scrolling.
2. WHEN the viewport is 360 px wide, THE Candlelight_App SHALL keep every control reachable by touch and by keyboard.
3. THE Candlelight_App SHALL arrange the brand at the top, the Time_Display above the Candle_Canvas, the controls below the candle, and the history strip at the bottom of the page.
4. WHEN the viewport is wider than 360 px, THE Candlelight_App SHALL center the stage horizontally.

### Requirement 16: Visual Theme

**User Story:** As a user, I want a warm, dark, candlelit look, so that the app feels calm during focus work.

#### Acceptance Criteria

1. THE Candlelight_App SHALL draw the page background as a gradient from `#080605` to `#120d09`.
2. THE Candle_Canvas SHALL draw the wax body in `#e8d8b8`, the flame core in `#fff4c2`, the flame mid layer in `#ffb347`, and the flame outer layer in `#ff6b1a`.
3. THE Candlelight_App SHALL render primary text in `#f5e6c8` and secondary text in `#a89478`.
4. THE Candlelight_App SHALL render primary text against the page background with a contrast ratio of at least 4.5:1.
5. THE Candlelight_App SHALL apply a soft vignette and a subtle grain texture to the room.

### Requirement 17: Accessibility

**User Story:** As a user of assistive technology, I want labeled controls and predictable focus, so that I can operate every feature.

#### Acceptance Criteria

1. THE Candlelight_App SHALL implement every control as a native `button` element with a visible text label or an `aria-label` that matches its visible text.
2. WHEN a control receives keyboard focus, THE Candlelight_App SHALL show a visible focus ring around that control.
3. WHEN the Give_Up_Dialog is open, THE Candlelight_App SHALL set `aria-modal="true"` on the dialog and label the dialog with its heading through `aria-labelledby`.
4. WHEN the Give_Up_Dialog closes, THE Candlelight_App SHALL return focus to the element that opened the dialog, as stated in Requirement 6.

### Requirement 18: Automated Tests and Checks

**User Story:** As a developer, I want one command to run the timer tests and one command to check syntax, so that I can confirm the core logic before each commit.

#### Acceptance Criteria

1. THE test file `tests/state.test.mjs` SHALL test `src/state.js` using only the `node:test` module.
2. WHEN `npm test` is run, THE test suite SHALL pass 9 of 9 tests.
3. WHEN `npm run check` is run, THE check script SHALL run `node --check` on every `.js` file in `src/` and `tests/` and SHALL pass.
4. THE test suite SHALL include a test that pauses a Session for 300 seconds and confirms that `remainingSec` is unchanged.
5. THE test suite SHALL include a test that resumes a Session and confirms that only active time counts toward `focusedSec`.
6. THE test suite SHALL include a test that crosses the deadline while backgrounded and confirms exactly one `completed` event.
7. THE test suite SHALL include a test that calls `start()` twice and `pause()` twice and confirms that each second call is a no-op.

### Requirement 19: Repository Hygiene

**User Story:** As the project owner, I want the repository to show the prior-work disclosure and the Kiro spec history, so that the origin of the code is clear.

#### Acceptance Criteria

1. THE repository SHALL keep `BRIEF.md` and `DISCLOSURE.md` in the repository root.
2. THE repository SHALL track the `.kiro` directory and SHALL NOT list `.kiro` in `.gitignore`.
3. THE Candlelight_App SHALL contain no source code copied from the prior prototype repository, and SHALL implement the behavior described in `BRIEF.md`.

## Assumptions

These values were not fixed in `BRIEF.md`. They are proposed here for review.

- The custom minutes range of 1 to 180 is a proposed bound (Requirement 2.3).
- The `mm:ss` time format is a proposed display choice (Requirement 9.1).
- The 200 ms idle redraw interval and the 3-second smoke duration are proposed limits (Requirements 13.6, 13.7, 13.9).
- The 12-stub and 50-record limits come from `BRIEF.md`. The Storage_Module keeps all 50 records, and the history strip shows the 12 most recent.
- `BRIEF.md` does not say whether the timer keeps running while the Give_Up_Dialog is open. The design decides that the Timer keeps running. Opening the dialog does not pause the Session. If the deadline passes while the dialog is open, the Session completes, the dialog closes, and focus moves to the completion message. See `design.md`, Architecture.
