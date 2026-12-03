# Prior Work Disclosure

Candlelight was conceived and first prototyped on 2026-12-03 in a different AI
coding tool (ZCode), within the Kiroween 2026 submission period. That prototype
produced the product brief (`BRIEF.md`) and a working implementation published
at <https://github.com/lwj19959632901-alt/candlelight>.

This repository is a from-scratch rebuild performed in the Kiro IDE (1.6.8,
Qwen3 Coder Next) using spec-driven development. No source code from the
prototype is copied into this repository. The product brief is included as
pre-existing work because it defines the requirements and acceptance contract;
it is disclosed here per the Kiroween rules, which allow pre-existing work that
is disclosed.

Kiro produced the specs in `.kiro/specs/candlelight/` (requirements, design,
tasks) and implemented the application from them. After the initial build the
entrant ran browser acceptance tests and fixed the defects Kiro's tests did not
catch: the app bootstrap call, a duplicate declaration in `src/storage.js`, a
Canvas flame parameter mismatch, missing control wiring in `src/app.js`, the
idle time display, control visibility, the Pause/Resume label, completion and
abandon state retention, and the candle canvas geometry. Most of those fixes
were fed back to Kiro as instructions; the remaining wiring and geometry fixes
were edited directly by the entrant with a separate AI assistant (ZCode) after
Kiro's session ended, because the defects were found only in live-browser
acceptance. All of this work is part of the Kiroween submission period and is
disclosed for transparency.

All code in this repository was generated or edited during Kiro sessions or the
acceptance fixes described above. The `.kiro` directory contains the specs
produced during those sessions; no hooks or steering documents were used.
