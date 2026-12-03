export function createCandle(canvas) {
  let dpr = 1;
  let resizeObserver = null;

  function resize() {
    dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(frame) {
    const ctx = canvas.getContext('2d');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    ctx.clearRect(0, 0, width, height);

    const candleWidth = Math.min(width * 0.4, 60);
    const fullHeight = height * 0.58;
    const candleHeight = frame.heightFraction * fullHeight;

    const centerX = width / 2;
    const candleBottomY = height * 0.88;

    drawGlow(ctx, centerX, candleBottomY, candleWidth, candleHeight, frame.mode, frame.reduceMotion);
    drawLightPool(ctx, centerX, candleBottomY, candleWidth, frame.flameLevel, frame.reduceMotion);
    drawWaxBody(ctx, centerX, candleBottomY, candleWidth, candleHeight, frame.reduceMotion);
    drawWick(ctx, centerX, candleBottomY, candleWidth, candleHeight);
    drawFlame(ctx, centerX, candleBottomY, candleWidth, candleHeight, frame.flameLevel, frame.reduceMotion, frame.time);

    if (frame.smokeProgress > 0 && !frame.reduceMotion) {
      drawSmoke(ctx, centerX, candleBottomY, candleHeight, frame.smokeProgress, frame.reduceMotion);
    }
  }

  function drawGlow(ctx, cx, cy, width, height, mode, reduceMotion) {
    const opacity = mode === 'running' ? 0.15 : mode === 'paused' ? 0.08 : mode === 'idle' ? 0.05 : 0;
    ctx.beginPath();
    ctx.fillStyle = `rgba(255, 107, 26, ${opacity})`;
    ctx.arc(cx, cy - height * 0.8, width * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLightPool(ctx, cx, cy, width, flameLevel, reduceMotion) {
    const opacity = flameLevel > 0 ? 0.1 : 0;
    ctx.beginPath();
    ctx.fillStyle = `rgba(255, 179, 71, ${opacity})`;
    ctx.ellipse(cx, cy, width * 0.8, width * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWaxBody(ctx, cx, cy, width, height, reduceMotion) {
    ctx.fillStyle = '#e8d8b8';
    ctx.beginPath();
    ctx.roundRect(cx - width / 2, cy - height, width, height, [5, 5, 0, 0]);
    ctx.fill();

    if (!reduceMotion) {
      const time = performance.now() / 1000;
      const dripCount = 3;
      for (let i = 0; i < dripCount; i++) {
        const offset = (i / dripCount - 0.5) * width * 0.6;
        const dripHeight = height * 0.2 * Math.sin(time + i);
        ctx.beginPath();
        ctx.fillStyle = '#dcc6a0';
        ctx.roundRect(cx - width / 4 + offset, cy - height * 0.6 + dripHeight, width * 0.15, height * 0.2, [2]);
        ctx.fill();
      }
    }
  }

  function drawWick(ctx, cx, cy, width, height) {
    ctx.strokeStyle = '#5c4033';
    ctx.lineWidth = width * 0.15;
    ctx.beginPath();
    ctx.moveTo(cx, cy - height);
    ctx.lineTo(cx, cy - height * 1.05);
    ctx.stroke();
  }

  function drawFlame(ctx, cx, cy, width, height, flameLevel, reduceMotion, time) {
    if (flameLevel <= 0) {
      return;
    }

    const baseHeight = height * 0.35;
    const baseWidth = width * 0.4;

    ctx.save();
    ctx.translate(cx, cy - height);

    if (!reduceMotion) {
      const flickerX = Math.sin(time * 15) * baseWidth * 0.1;
      const flickerY = Math.sin(time * 12) * baseHeight * 0.05;
      const flickerWidth = 1 + Math.sin(time * 20) * 0.1;
      ctx.translate(flickerX, flickerY);
      ctx.scale(flickerWidth, flickerWidth);
    }

    ctx.beginPath();
    ctx.fillStyle = '#ff6b1a';
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(baseWidth / 2, -baseHeight / 2, baseWidth / 2, -baseHeight * 0.8, 0, -baseHeight);
    ctx.bezierCurveTo(-baseWidth / 2, -baseHeight * 0.8, -baseWidth / 2, -baseHeight / 2, 0, 0);
    ctx.fill();

    ctx.beginPath();
    ctx.fillStyle = '#ffb347';
    ctx.moveTo(0, -baseHeight * 0.2);
    ctx.bezierCurveTo(baseWidth / 3, -baseHeight * 0.5, baseWidth / 3, -baseHeight * 0.8, 0, -baseHeight * 0.9);
    ctx.bezierCurveTo(-baseWidth / 3, -baseHeight * 0.8, -baseWidth / 3, -baseHeight * 0.5, 0, -baseHeight * 0.2);
    ctx.fill();

    ctx.beginPath();
    ctx.fillStyle = '#fff4c2';
    ctx.ellipse(0, -baseHeight * 0.7, baseWidth * 0.15, baseWidth * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawSmoke(ctx, cx, cy, height, progress, reduceMotion) {
    if (reduceMotion) {
      return;
    }

    const particles = 8;
    const baseY = cy - height - 8;
    for (let i = 0; i < particles; i++) {
      const alpha = Math.max(0, 1 - progress);
      const size = 5 + progress * 16;
      const x = cx + (Math.random() - 0.5) * 30;
      const y = baseY - progress * 70 * (0.4 + (i / particles) * 0.6);

      ctx.beginPath();
      ctx.fillStyle = `rgba(150, 150, 150, ${alpha})`;
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if ('ResizeObserver' in globalThis) {
    resizeObserver = new ResizeObserver(() => {
      resize();
    });
    resizeObserver.observe(canvas);
  } else {
    window.addEventListener('resize', resize);
  }

  return { resize, draw, dispose() {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    window.removeEventListener('resize', resize);
  } };
}
