# Implementation Plan: Candlelight

## Overview

This plan breaks down the Candlelight focus timer implementation into discrete coding tasks. The implementation follows the module dependency graph from pure logic to DOM wiring, with testing integrated throughout.

## Tasks

### Module Implementation Order

- [ ] 1. Implement src/state.js - pure timer logic
  - Create Timer class with state machine (idle/running/paused/completed/abandoned)
  - Implement start(), pause(), resume(), abandon(), tick() methods
  - Add createTimer factory with injected clock
  - Add parseMinutes helper for duration input
  - _Requirements: 3.1-3.18, 2.3_

- [ ] 2. Implement src/storage.js - localStorage adapter
  - Create storage adapter with loadHistory(), saveRecord(), history(), loadMuted(), saveMuted()
  - Implement pure helpers: parseHistory(), appendRecord(), serializeHistory(), parseMuted()
  - Add error handling for localStorage operations
  - _Requirements: 10.1-10.8, 11.4_

- [ ] 3. Implement src/audio.js - WebAudio engine
  - Create audio engine with ensureContext(), startAmbient(), stopAmbient(), playPuff(), playChime(), destroy()
  - Implement ambient loop (filtered noise, lowpass filter)
  - Implement puff sound (noise burst with frequency sweep)
  - Implement chime sound (three sine partials)
  - Add lazy AudioContext creation on user gesture
  - _Requirements: 12.1-12.7, 11.1-11.3_

- [ ] 4. Implement src/candle.js - Canvas renderer
  - Create candle renderer with resize(), draw(), dispose()
  - Implement candle drawing (wax body, wick, layered flame, light pool)
  - Add smoke particle system for abandoned sessions
  - Implement ResizeObserver for canvas sizing
  - _Requirements: 13.1-13.9_

- [ ] 5. Implement src/app.js - DOM wiring and app logic
  - Create main app module that wires all components
  - Implement tick and frame loops
  - Add keyboard handler (Space, Esc, R)
  - Implement Give-up dialog logic
  - Add time display updates
  - _Requirements: 4.1-4.5, 5.1-5.5, 6.1-6.8, 7.1-7.3, 8.1-8.9, 9.1-9.5, 14.1-14.4, 15.1-15.4, 16.1-16.5, 17.1-17.4_

- [ ] 6. Create index.html
  - Build markup with all controls and sections
  - Add accessibility attributes
  - Include the Give-up dialog
  - Link styles.css and all ES modules
  - _Requirements: 15.3, 16.1, 16.4, 17.1, 17.2_

- [ ] 7. Create styles.css
  - Implement dark theme with amber palette
  - Add responsive layout
  - Implement focus rings
  - Add reduced motion support
  - Create candle styling and animations
  - _Requirements: 14.1-14.4, 15.1-15.4, 16.1-16.5, 17.1_

- [ ] 8. Implement tests/state.test.mjs - 9 tests
  - [ ] 8.1 Test: Pause for 300 seconds leaves remainingSec unchanged
    - _Requirements: 18.4, 3.13_
  
  - [ ] 8.2 Test: Resume after a pause counts only active time in focusedSec
    - _Requirements: 18.5, 3.14_
  
  - [ ] 8.3 Test: Crossing the deadline while backgrounded yields exactly one completed event
    - _Requirements: 18.6, 3.12_
  
  - [ ] 8.4 Test: start() twice and pause() twice leave state unchanged
    - _Requirements: 18.7, 3.15, 3.16_
  
  - [ ] 8.5 Test: Property 1 - Remaining time follows the clamped formula
    - _Requirements: 3.4, 3.5_
  
  - [ ] 8.6 Test: Property 2 - Paused display does not change
    - _Requirements: 3.6, 3.13_
  
  - [ ] 8.7 Test: Property 3 - Focused time counts only running time
    - _Requirements: 3.8, 3.14, 3.18_
  
  - [ ] 8.8 Test: Property 4 - Completion happens once and terminal states are absorbing
    - _Requirements: 3.10, 3.11, 3.12, 3.17_
  
  - [ ] 8.9 Test: Property 5-6 - Storage cap and serialization round-trip
    - _Requirements: 10.2, 10.4, 10.7_

- [ ] 9. Create mulberry32 seeded pseudo-random generator
  - Implement mulberry32 algorithm
  - Add deterministic test seed functionality
  - Create JavaScript-style generator descriptions for property testing
  - _Requirements: 1.3, Correctness Properties section_

- [ ] 10. Create package.json
  - Set type to module
  - Add test and check scripts
  - Ensure zero dependencies
  - _Requirements: 1.3, 18.2_

- [ ] 11. Create README.md
  - Document static server command and URL
  - State that file:// is not supported
  - Include how to run tests and checks
  - _Requirements: 1.5_

### Verification Tasks

- [ ] 12. Run verification suite
  - [ ] 12.1 Run `npm test` and confirm 9/9 tests pass
  - [ ] 12.2 Run `npm run check` and confirm all syntax checks pass
  - _Requirements: 18.2, 18.3_

- [ ] 13. Manual browser testing
  - [ ] 13.1 Test start → pause → resume → complete flow
  - [ ] 13.2 Test start → give up flow
  - [ ] 13.3 Test reload → history persists
  - [ ] 13.4 Test at 360px viewport → no horizontal scroll, all controls reachable
  - [ ] 13.5 Test reduced motion → no flicker loop, no smoke, transitions ≤ 100ms
  - [ ] 13.6 Test mute toggle → no AudioContext created when muted
  - [ ] 13.7 Verify no console errors on page load and during complete session
  - _Requirements: 18.1-18.7_

- [ ] 14. Commit implementation with clear messages
  - [ ] 14.1 Commit spec documents (.kiro/specs/candlelight/)
  - [ ] 14.2 Commit implementation (src/, tests/, index.html, styles.css)
  - [ ] 14.3 Commit supporting files (package.json, README.md)
  - _Requirements: 19.1-19.3_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6", "7"] },
    { "id": 6, "tasks": ["8.1", "8.2", "8.3", "8.4", "8.5", "8.6", "8.7", "8.8", "8.9", "9", "10"] },
    { "id": 7, "tasks": ["11"] },
    { "id": 8, "tasks": ["12.1", "12.2"] },
    { "id": 9, "tasks": ["13.1", "13.2", "13.3", "13.4", "13.5", "13.6", "13.7"] },
    { "id": 10, "tasks": ["14.1", "14.2", "14.3"] }
  ]
}
```

## Notes

- The implementation order follows the dependency graph from pure logic (state.js) to DOM wiring (app.js)
- Property tests require the mulberry32 generator implemented as task 9
- Tasks 8.5-8.9 test the correctness properties defined in the design document
- Manual testing verifies browser-specific features that cannot be automated
- All acceptance criteria are mapped to specific tasks for traceability