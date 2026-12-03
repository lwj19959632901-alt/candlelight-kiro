import { createTimer, parseMinutes } from './state.js';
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
  const startBtn = root.querySelector('#start-btn');
  const pauseBtn = root.querySelector('#pause-btn');
  const giveUpBtn = root.querySelector('#give-up-btn');
  const lightAnotherBtn = root.querySelector('#light-another-btn');
  const muteToggle = root.querySelector('#mute-toggle');
  const customInput = root.querySelector('#custom');
  const customMsg = root.querySelector('#custom-msg');

  const state = createStorage({ storage: localStorage });
  const audio = createAudioEngine({
    isMuted: () => state.loadMuted(),
    AudioCtx: AudioContext
  });
  const candle = createCandle(canvas);

  let timer = null;
  let durationSec = 25 * 60;
  let sessionStartedAtWall = null;
  let recordSeq = 0;
  let lastFrame = 0;
  let tickIntervalId = null;
  let frameRequestId = null;
  let idleIntervalId = null;
  let reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dialogOpener = null;

  function init() {
    applyReduceMotionClass();
    setupReduceMotionListener();
    setupControls();
    setupKeyboard();
    setupCanvasResize();
    loadHistory();
    loadLastDuration();
    setupDurationControls();
    syncMuteButton();
    updateButtons();
    resizeCanvas();
    drawIdle();
    startIdleLoop();
    document.body.style.backgroundColor = '';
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
        if (!timer) showPlannedDuration();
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
    customInput.value = '';
    customInput.setAttribute('aria-invalid', 'false');
    customMsg.textContent = '';
    startBtn.disabled = false;
    if (!timer) showPlannedDuration();
  }

  function showPlannedDuration() {
    timeDisplay.textContent = formatTime(durationSec);
  }

  function syncMuteButton() {
    const muted = state.loadMuted();
    muteToggle.textContent = muted ? 'Sound on' : 'Sound off';
    muteToggle.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  function setupControls() {
    pauseBtn.addEventListener('click', function() {
      if (!timer) return;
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
      syncMuteButton();
      if (muted) {
        audio.stopAmbient();
      } else if (timer && timer.status === 'running') {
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
      if (!timer) {
        dialog.close();
        return;
      }
      stopSessionLoops();
      audio.stopAmbient();
      timer.abandon();
      saveSessionRecord('abandoned');
      loadHistory();
      statusRegion.textContent = '';
      playPuff();
      showSmoke();
      updateButtons();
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
      const status = timer ? timer.status : 'idle';

      if (e.code === 'Space' && !isInput && !isButtonOrLink && !isModifier) {
        e.preventDefault();
        if (status === 'idle' && !startBtn.disabled) {
          startSession();
        } else if (status === 'paused') {
          resumeSession();
        } else if (status === 'running') {
          pauseSession();
        }
      } else if (e.code === 'Escape' && !isInput && !isModifier) {
        e.preventDefault();
        if (status === 'running' || status === 'paused') {
          openGiveUpDialog();
        }
      } else if (e.code === 'KeyR' && !isInput && !isModifier) {
        e.preventDefault();
        if (status === 'completed' || status === 'abandoned') {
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
    if (timer) return;
    stopIdleLoop();
    audio.ensureContext();
    sessionStartedAtWall = Date.now();
    timer = createTimer({
      durationSec: durationSec,
      clock: function() { return performance.now(); }
    });
    timer.start();
    audio.startAmbient();
    statusRegion.textContent = '';
    tickIntervalId = setInterval(function() {
      tick();
    }, TICK_INTERVAL);
    lastFrame = 0;
    updateDisplay();
    updateButtons();
    frameLoop();
  }

  function stopSessionLoops() {
    if (tickIntervalId) {
      clearInterval(tickIntervalId);
      tickIntervalId = null;
    }
    if (frameRequestId) {
      cancelAnimationFrame(frameRequestId);
      frameRequestId = null;
    }
    stopIdleLoop();
  }

  function startIdleLoop() {
    if (idleIntervalId) return;
    idleIntervalId = setInterval(function() {
      if (!timer) {
        drawIdle();
      } else if (timer.status === 'paused') {
        drawCurrentState();
      }
    }, IDLE_REDRAW_INTERVAL);
  }

  function stopIdleLoop() {
    if (idleIntervalId) {
      clearInterval(idleIntervalId);
      idleIntervalId = null;
    }
  }

  function pauseSession() {
    if (!timer) return;
    timer.pause();
    if (tickIntervalId) {
      clearInterval(tickIntervalId);
      tickIntervalId = null;
    }
    if (frameRequestId) {
      cancelAnimationFrame(frameRequestId);
      frameRequestId = null;
    }
    audio.stopAmbient();
    updateDisplay();
    updateButtons();
    startIdleLoop();
  }

  function resumeSession() {
    if (!timer) return;
    stopIdleLoop();
    timer.resume();
    audio.startAmbient();
    tickIntervalId = setInterval(function() {
      tick();
    }, TICK_INTERVAL);
    lastFrame = 0;
    updateDisplay();
    updateButtons();
    frameLoop();
  }

  function tick() {
    if (!timer) return;
    const result = timer.tick();
    if (result && result.type === 'completed') {
      completeSession();
      return;
    }
    updateDisplay();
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
    if (!timer || timer.status !== 'running') {
      return;
    }

    drawCurrentState();
    lastFrame = performance.now();
    frameRequestId = requestAnimationFrame(frameLoop);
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

  function completeSession() {
    stopSessionLoops();
    audio.stopAmbient();
    if (!state.loadMuted()) {
      playChime();
    }
    saveSessionRecord('completed');
    loadHistory();
    statusRegion.textContent = 'Session complete! Well done.';
    updateDisplay();
    candle.draw({
      mode: 'completed',
      heightFraction: 0.12,
      flameLevel: 0,
      time: performance.now() / 1000,
      smokeProgress: null,
      reduceMotion: reduceMotion
    });
    updateButtons();
  }

  function recordId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    recordSeq += 1;
    return 'rec-' + Date.now() + '-' + recordSeq;
  }

  function saveSessionRecord(status) {
    state.saveRecord({
      id: recordId(),
      startedAt: sessionStartedAtWall || Date.now(),
      endedAt: Date.now(),
      durationSec: timer.durationSec,
      focusedSec: Math.round(timer.focusedSec),
      status: status
    });
  }

  function updateButtons() {
    const status = timer ? timer.status : 'idle';
    const active = status === 'running' || status === 'paused';
    const finished = status === 'completed' || status === 'abandoned';
    startBtn.hidden = status !== 'idle';
    pauseBtn.hidden = !active;
    giveUpBtn.hidden = !active;
    lightAnotherBtn.hidden = !finished;
    pauseBtn.textContent = status === 'paused' ? 'Resume' : 'Pause';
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
    stopSessionLoops();
    timer = null;
    sessionStartedAtWall = null;
    statusRegion.textContent = '';
    document.body.style.backgroundColor = '';
    showPlannedDuration();
    updateButtons();
    drawIdle();
    startIdleLoop();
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
    if (!timer) return;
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

if (typeof document !== "undefined" && document.querySelector(".candlelight-app")) {
  createApp().init();
}
