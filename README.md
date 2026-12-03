# Candlelight

A single-page focus timer where a candle burns down over time. Built with vanilla HTML, CSS, and ES modules - no frameworks, no build step, no external dependencies.

- **Live demo**: <https://lwj19959632901-alt.github.io/candlelight-kiro/>
- **Demo video** (52 s): <https://youtu.be/_j4L5HXVCZQ>
- **Built with Kiro** using spec-driven development. The requirements, design, and task list Kiro implemented live in [`.kiro/specs/candlelight/`](.kiro/specs/candlelight/). Prior work is disclosed in [DISCLOSURE.md](DISCLOSURE.md).
- **Build log**: [What building Candlelight in Kiro taught me about spec-driven AI development](blog/kiroween-2026.html) (written for Kiroween 2026).

## Features

- **Visual timer**: Watch the candle burn down as your session progresses
- **Session controls**: Start, pause, resume, or give up with confirmation
- **Session history**: Your completed and abandoned sessions are saved to localStorage
- **Mute support**: Toggle sound on/off with persistent preference
- **Accessibility**: Keyboard-navigable, screen reader compatible
- **Reduced motion**: Respects `prefers-reduced-motion` media query
- **Responsive**: Works at 360px wide and on desktop

## Usage

1. Start a static file server:

```bash
python -m http.server 8080
```

Or on Windows:

```powershell
python -m http.server 8080
```

2. Open your browser to `http://localhost:8080`

**Note**: This app uses ES modules and will not work from `file://` URLs.

## Development

Run tests:

```bash
npm test
```

Run syntax checks:

```bash
npm run check
```

## Architecture

- `src/state.js` - Pure timer logic with injected clock for testing
- `src/storage.js` - localStorage adapter for history and mute setting
- `src/audio.js` - WebAudio engine for generated sounds
- `src/candle.js` - Canvas 2D renderer for candle, flame, and smoke
- `src/app.js` - DOM wiring, keyboard handlers, session control
- `tests/state.test.mjs` - Node test suite for timer logic

## Design

- **Timer formula**: `remainingMs = clamp(durationMs - (now - startedAt - pausedTotalMs), 0, durationMs)`
- **Color palette**: Background `#080605` → `#120d09`, wax `#e8d8b8`, flame `#fff4c2`, `#ffb347`, `#ff6b1a`
- **State machine**: `idle` → `running` → `paused` → `completed`/`abandoned`

## License

MIT
