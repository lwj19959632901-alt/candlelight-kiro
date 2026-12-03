import { createTimer } from './state.js';
import { createStorage } from './storage.js';
import { createAudioEngine } from './audio.js';
import { createCandle } from './candle.js';

const PRESETS = [15, 25, 45, 60];
const MAX_HISTORY = 50;
const MAX_STUBS = 12;
const TICK_INTERVAL = 250;
const IDLE_REDRAW_INTERVAL = 200;
const SMOKE_DURATION = 3000;

export function createApp({ document = globalThis.document, localStorage = globalThis.localStorage, AudioContext = globalThis.AudioContext } = {}) {
  const root = document.querySelector('.candlelight-app');
  if (!root) {
    throw new Error('Candlelight app root element not found');
  }

  const timeDisplay = root.querySelector('#time');
  const canvas = root.querySelector('#candle');
  const statusRegion = root.querySelector('#status');
  const historyList = root.querySelector('#history');

  const state = createStorage({ storage: localStorage });
  const audio = createAudioEngine({
    isMuted: () => state.loadMuted(),
    AudioCtx
  });
  const candle = createCandle(canvas);

  let timer = null;
  let durationSec = 25 * 60;
  let frameTime = 0;
  let lastFrame = 0;
  let tickIntervalId = null;
  let frameRequestId = null;
  let reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dialogOpener = null;

  function init() {
    applyReduceMotionClass();
    setupReduceMotionListener();
    loadHistory();
    loadLastDuration();
    setupDurationControls();
  }

  function applyReduceMotionClass() {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
  }

  function setupReduceMotionListener() {
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
      reduceMotion = e.matches;
      applyReduceMotionClass();
    });
  }

  function loadHistory() {
    const history = state.history();
    renderHistory(history.slice(0, MAX_STUBS));
  }

  function loadLastDuration() {
    PRESETS.forEach(m => {
      const btn = root.querySelector('#preset-' + m);
      if (btn) btn.setAttribute('aria-pressed', 'false');
    });
    selectPreset(25);
  }

  function setupDurationControls() {
    const customInput = root.querySelector('#custom');
    const customMsg = root.querySelector('#custom-msg');
    const startBtn = root.querySelector('#start-btn');

    PRESETS.forEach(minutes => {
      const btn = root.querySelector('#preset-' + minutes);
      if (btn) {
        btn.addEventListener('click', function() { selectPreset(minutes); });
      }
    });

    customInput.addEventListener('input', function() {
      const value = parseMinutes(customInput.value);
      if (value !== null) {
        durationSec = value * 60;
        customInput.setAttribute('aria-invalid', 'false');
        customMsg.textContent = '';
        startBtn.disabled = false;
      } else {
        customInput.setAttribute('aria-invalid', 'true');
        customMsg.textContent = 'Enter a number between 1 and 180';
        startBtn.disabled = true;
      }
    });

    startBtn.addEventListener('click', function() { startSession(); });
  }

  function selectPreset(minutes) {
    durationSec = minutes * 60;
    PRESETS.forEach(function(m) {
      const btn = root.querySelector('#preset-' + m);
      if (btn) btn.setAttribute('aria-pressed', m === minutes ? 'true' : 'false');
    });
    root.querySelector('#custom').value = '';
    root.querySelector('#custom').setAttribute('aria-invalid', 'false');
  }

  function setupControls() {
    const pauseBtn = root.querySelector('#pause-btn');
    const giveUpBtn = root.querySelector('#give-up-btn');
    const lightAnotherBtn = root.querySelector('#light-another-btn');
    const muteToggle = root.querySelector('#mute-toggle');

    pauseBtn.addEventListener('click', function() {
      if (timer.status === 'running') {
        pauseSession();
      } else if (timer.status === 'paused') {
        resumeSession();
      }
    });

    giveUpBtn.addEventListener('click', function() { openGiveUpDialog(); });

    lightAnotherBtn.addEventListener('click', function() { returnToIdle(); });

    muteToggle.addEventListener('click', function() {
      const muted = !state.loadMuted();
      state.saveMuted(muted);
      muteToggle.textContent = muted ? 'Sound on' : 'Sound off';
      muteToggle.setAttribute('aria-pressed', muted ? 'true' : 'false');
      if (muted && timer) {
        audio.stopAmbient();
      } else if (!muted && timer.status === 'running') {
        audio.startAmbient();
      }
    });

    const dialog = root.querySelector('#give-up');
    const keepBtn = dialog.querySelector('.keep-burning');
    const abandonBtn = dialog.querySelector('.abandon');

    keepBtn.addEventListener('click', function() {
      dialog.close();
    });

    abandonBtn.addEventListener('click', function() {
      timer.abandon();
      const endedAt = Date.now();
      state.saveRecord({
        id: crypto.randomUUID(),
        startedAt: timer.startedAt,
        endedAt,
        durationSec: timer.durationSec,
        focusedSec: Math.round(timer.focusedSec),
        status: 'abandoned'
      });
      loadHistory();
      playPuff();
      showSmoke();
      returnToIdle();
      dialog.close();
    });

    dialog.addEventListener('close', function() {
      if (dialogOpener) {
        dialogOpener.focus();
        dialogOpener = null;
      }
    });

    dialog.addEventListener('cancel', function(e) {
      e.preventDefault();
    });

    dialog.addEventListener('keydown', function(e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        const focusable = dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (e.shiftKey) {
            if (document.activeElement === first) {
              last.focus();
            }
          } else {
            if (document.activeElement === last) {
              first.focus();
            }
          }
        }
      }
    });
  }

  function setupKeyboard() {
    document.addEventListener('keydown', function(e) {
      if (e.repeat) {
        e.preventDefault();
        return;
      }

      const dialog = root.querySelector('#give-up');
      const isDialogOpen = dialog.open;

      if (isDialogOpen) {
        if (e.key === 'Tab') {
          e.preventDefault();
          const focusable = dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
          if (focusable.length > 0) {
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey) {
              if (document.activeElement === first) {
                last.focus();
              }
            } else {
              if (document.activeElement === last) {
                first.focus();
              }
            }
          }
        }
        return;
      }

      const focusElement = document.activeElement;
      const isInput = focusElement && (focusElement.tagName === 'INPUT' || focusElement.tagName === 'TEXTAREA' || focusElement.tagName === 'SELECT' || focusElement.hasAttribute('contenteditable'));
      const isButtonOrLink = focusElement && (focusElement.tagName === 'BUTTON' || (focusElement.tagName === 'A' && focusElement.hasAttribute('href')));
      const isModifier = e.ctrlKey || e.altKey || e.metaKey || e.shiftKey;

      if (e.code === 'Space' && !isInput && !isButtonOrLink && !isModifier) {
        e.preventDefault();
        if (timer.status === 'idle' || timer.status === 'paused') {
          startSession();
        } else if (timer.status === 'running') {
          pauseSession();
        }
      } else if (e.code === 'Escape' && !isInput && !isModifier) {
        e.preventDefault();
        if (timer.status === 'running' || timer.status === 'paused') {
          openGiveUpDialog();
        }
      } else if (e.code === 'KeyR' && !isInput && !isModifier) {
        e.preventDefault();
        if (timer.status === 'completed' || timer.status === 'abandoned') {
          returnToIdle();
        }
      }
    });
  }

  function setupCanvasResize() {
    if ('ResizeObserver' in globalThis) {
      const observer = new ResizeObserver(function() {
        resizeCanvas();
        drawCurrentState();
      });
      observer.observe(canvas);
    } else {
      window.addEventListener('resize', function() {
        resizeCanvas();
        drawCurrentState();
      });
    }
  }

  function resizeCanvas() {
    candle.resize();
  }

  function startSession() {
    audio.ensureContext();
    timer = createTimer({
      durationSec: durationSec,
      clock: function() { return performance.now(); }
    });
    timer.start();
    audio.startAmbient();

    tickIntervalId = setInterval(function() {
      tick();
    }, TICK_INTERVAL);

    frameLoop();
  }

  function pauseSession() {
    timer.pause();
    clearInterval(tickIntervalId);
    cancelAnimationFrame(frameRequestId);
  }

  function resumeSession() {
    timer.resume();
    audio.startAmbient();
    tickIntervalId = setInterval(function() {
      tick();
    }, TICK_INTERVAL);
    frameLoop();
  }

  function tick() {
    const result = timer.tick();
    if (result) {
      if (result.type === 'completed') {
        completeSession();
      }
    } else {
      updateDisplay();
    }
  }

  function updateDisplay() {
    const remainingSec = Math.ceil(timer.remainingSec);
    const mm = Math.floor(remainingSec / 60);
    const ss = remainingSec % 60;
    timeDisplay.textContent = String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');

    updateCandle();
  }

  function updateCandle() {
    const elapsedFraction = 1 - timer.remainingMs / timer.durationMs;
    candle.draw({
      mode: timer.status,
      heightFraction: timer.remainingMs / timer.durationMs,
      flameLevel: timer.status === 'running' ? 1 : timer.status === 'paused' || timer.status === 'idle' ? 0.35 : 0,
      time: performance.now() / 1000,
      smokeProgress: null,
      reduceMotion: reduceMotion
    });

    const darkness = Math.min(elapsedFraction * 0.3, 0.3);
    document.body.style.backgroundColor = interpolateColor('#080605', '#120d09', darkness);
  }

  function frameLoop() {
    const now = performance.now();
    const elapsed = now - lastFrame;

    if (elapsed > IDLE_REDRAW_INTERVAL || timer.status === 'running') {
      drawCurrentState();
      lastFrame = now;
    }

    if (timer.status === 'running') {
      frameRequestId = requestAnimationFrame(frameLoop);
    } else if (timer.status === 'completed' || timer.status === 'abandoned') {
      frameRequestId = requestAnimationFrame(function() {
        drawCurrentState();
        cancelAnimationFrame(frameRequestId);
      });
    } else if (timer.status === 'abandoned') {
      frameRequestId = requestAnimationFrame(function() {
        drawSmokeOnly();
        cancelAnimationFrame(frameRequestId);
      });
    }
  }

  function drawCurrentState() {
    if (!timer) return;

    let smokeProgress = null;
    if (timer.status === 'abandoned') {
      smokeProgress = (performance.now() - (timer.abandonedAt || performance.now())) / SMOKE_DURATION;
      if (smokeProgress >= 1) {
        smokeProgress = 1;
        cancelAnimationFrame(frameRequestId);
      }
    }

    candle.draw({
      mode: timer.status,
      heightFraction: timer.remainingMs / timer.durationMs,
      flameLevel: timer.status === 'running' ? 1 : timer.status === 'paused' || timer.status === 'idle' ? 0.35 : 0,
      time: performance.now() / 1000,
      smokeProgress: smokeProgress,
      reduceMotion: reduceMotion
    });
  }

  function drawSmokeOnly() {
    const smokeProgress = (performance.now() - (timer.abandonedAt || performance.now())) / SMOKE_DURATION;
    candle.draw({
      mode: 'abandoned',
      heightFraction: 0.12,
      flameLevel: 0,
      time: performance.now() / 1000,
      smokeProgress: Math.min(smokeProgress, 1),
      reduceMotion: reduceMotion
    });
  }

  function completeSession() {
    clearInterval(tickIntervalId);
    cancelAnimationFrame(frameRequestId);
    audio.stopAmbient();
    if (!state.loadMuted()) {
      playChime();
    }
    state.saveRecord({
      id: crypto.randomUUID(),
      startedAt: timer.startedAt,
      endedAt: Date.now(),
      durationSec: timer.durationSec,
      focusedSec: Math.round(timer.focusedSec),
      status: 'completed'
    });
    loadHistory();
    statusRegion.textContent = 'Session complete! Well done.';
    returnToIdle();
  }

  function showSmoke() {
    const now = performance.now();
    timer.abandonedAt = now;
    function animateSmoke() {
      const smokeProgress = Math.min((performance.now() - now) / SMOKE_DURATION, 1);
      if (smokeProgress < 1) {
        candle.draw({
          mode: 'abandoned',
          heightFraction: 0.12,
          flameLevel: 0,
          time: performance.now() / 1000,
          smokeProgress: smokeProgress,
          reduceMotion: reduceMotion
        });
        requestAnimationFrame(animateSmoke);
      }
    }
    animateSmoke();
  }

  function returnToIdle() {
    if (tickIntervalId) {
      clearInterval(tickIntervalId);
      tickIntervalId = null;
    }
    if (frameRequestId) {
      cancelAnimationFrame(frameRequestId);
      frameRequestId = null;
    }
    timer = null;
    timeDisplay.textContent = '00:00';
    document.body.style.backgroundColor = '';
    drawIdle();
  }

  function drawIdle() {
    candle.draw({
      mode: 'idle',
      heightFraction: 1,
      flameLevel: 0.35,
      time: performance.now() / 1000,
      smokeProgress: null,
      reduceMotion: reduceMotion
    });
  }

  function openGiveUpDialog() {
    const dialog = root.querySelector('#give-up');
    dialogOpener = document.activeElement;
    dialog.showModal();
    const keepBtn = dialog.querySelector('.keep-burning');
    keepBtn.focus();
  }

  function playPuff() {
    audio.playPuff();
  }

  function playChime() {
    audio.playChime();
  }

  function renderHistory(history) {
    historyList.innerHTML = '';
    history.forEach(function(record) {
      const li = document.createElement('li');
      li.className = 'history-stub';
      li.setAttribute('role', 'listitem');
      li.innerHTML = '<span class="stub-time">' + formatTime(record.focusedSec) + '</span><span class="stub-status">' + (record.status === 'completed' ? '✓' : '✗') + '</span>';
      historyList.appendChild(li);
    });
  }

  function formatTime(seconds) {
    const mm = Math.floor(seconds / 60);
    const ss = seconds % 60;
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }

  function interpolateColor(color1, color2, factor) {
    const r1 = parseInt(color1.slice(1, 3), 16);
    const g1 = parseInt(color1.slice(3, 5), 16);
    const b1 = parseInt(color1.slice(5, 7), 16);
    const r2 = parseInt(color2.slice(1, 3), 16);
    const g2 = parseInt(color2.slice(3, 5), 16);
    const b2 = parseInt(color2.slice(5, 7), 16);
    const r = Math.round(r1 + (r2 - r1) * factor);
    const g = Math.round(g1 + (g2 - g1) * factor);
    const b = Math.round(b1 + (b2 - b1) * factor);
    return 'rgb(' + r + ', ' + g + ', ' + b + ')';
  }

  return { init };
}