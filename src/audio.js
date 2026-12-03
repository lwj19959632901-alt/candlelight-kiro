export function createAudioEngine({ isMuted = () => false, AudioCtx = globalThis.AudioContext } = {}) {
  let ctx = null;
  let ambientSource = null;
  let ambientGain = null;
  let ambientFilter = null;

  function ensureContext() {
    if (isMuted()) {
      return;
    }
    if (ctx) {
      return;
    }
    if (!AudioCtx) {
      return;
    }
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
  }

  function startAmbient() {
    if (isMuted() || !ctx) {
      return;
    }
    if (ambientSource) {
      return;
    }

    const bufferSize = 2 * ctx.sampleRate;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }

    ambientSource = ctx.createBufferSource();
    ambientSource.buffer = buffer;
    ambientSource.loop = true;

    ambientFilter = ctx.createBiquadFilter();
    ambientFilter.type = 'lowpass';
    ambientFilter.frequency.value = 400;
    ambientFilter.Q.value = 0.7;

    ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.03;

    ambientSource.connect(ambientFilter);
    ambientFilter.connect(ambientGain);
    ambientGain.connect(ctx.destination);

    ambientSource.start();
  }

  function stopAmbient() {
    if (!ambientGain || !ambientSource) {
      return;
    }

    const now = ctx ? ctx.currentTime : 0;
    ambientGain.gain.setTargetAtTime(0, now, 0.3);
    const source = ambientSource;
    const filter = ambientFilter;
    const gain = ambientGain;

    setTimeout(() => {
      try {
        source.stop();
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch (e) {
        console.warn('Failed to disconnect ambient nodes:', e);
      }
      ambientSource = null;
      ambientFilter = null;
      ambientGain = null;
    }, 300 + 50);
  }

  function playPuff() {
    if (isMuted() || !ctx) {
      return;
    }

    const bufferSize = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2000, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 1.2);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    source.start();
    source.stop(ctx.currentTime + 1.2);

    setTimeout(() => {
      try {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch (e) {
        console.warn('Failed to disconnect puff nodes:', e);
      }
    }, 1300);
  }

  function playChime() {
    if (isMuted() || !ctx) {
      return;
    }

    const frequencies = [523.25, 659.25, 783.99];
    const nodes = [];

    frequencies.forEach(freq => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 2.5);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 2.5);

      nodes.push(osc, gain);
    });

    setTimeout(() => {
      try {
        nodes.forEach(node => node.disconnect());
      } catch (e) {
        console.warn('Failed to disconnect chime nodes:', e);
      }
    }, 2600);
  }

  function destroy() {
    if (ambientGain) {
      try {
        ambientSource?.stop();
        ambientSource?.disconnect();
        ambientFilter?.disconnect();
        ambientGain.disconnect();
      } catch (e) {
        console.warn('Failed to disconnect ambient nodes:', e);
      }
      ambientSource = null;
      ambientFilter = null;
      ambientGain = null;
    }
    if (ctx) {
      try {
        ctx.close();
      } catch (e) {
        console.warn('Failed to close AudioContext:', e);
      }
      ctx = null;
    }
  }

  return { ensureContext, startAmbient, stopAmbient, playPuff, playChime, destroy };
}
