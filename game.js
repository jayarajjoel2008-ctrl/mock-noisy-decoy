'use strict';

// Logical canvas dimensions (16:9). All drawing uses these coordinates.
const GAME_CONFIG = {
  width: 1280,
  height: 720,
  maxDelta: 0.05,
  maxDpr: 2,
  gridSize: 40,
};

const canvas = document.getElementById('gameCanvas');
const ctx = canvas ? canvas.getContext('2d') : null;

if (!canvas || !ctx) {
  throw new Error('Could not initialize HTML5 2D Canvas context.');
}

const state = {
  running: false,
  elapsed: 0,
  lastTimestamp: 0,
  dpr: 1,
  fps: 0,
  frameCount: 0,
  fpsTimer: 0,
  input: {
    keys: new Set(),
    pointer: {
      x: GAME_CONFIG.width / 2,
      y: GAME_CONFIG.height / 2,
      inside: false,
      down: false,
    },
  },
};

/**
 * Resizes the canvas backing store to match its displayed CSS size
 * multiplied by devicePixelRatio, then maps the 2D context back to
 * the fixed logical coordinate system (1280x720).
 */
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return;
  }

  // Cap DPR at 2 for crisp rendering without excessive fill-rate cost.
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, GAME_CONFIG.maxDpr));
  const targetWidth = Math.round(rect.width * dpr);
  const targetHeight = Math.round(rect.height * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  state.dpr = dpr;
  const scaleX = canvas.width / GAME_CONFIG.width;
  const scaleY = canvas.height / GAME_CONFIG.height;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
}

function updatePointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return;
  }

  state.input.pointer.x = ((event.clientX - rect.left) / rect.width) * GAME_CONFIG.width;
  state.input.pointer.y = ((event.clientY - rect.top) / rect.height) * GAME_CONFIG.height;
}

function bindEvents() {
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvas);
  } else {
    window.addEventListener('resize', resizeCanvas);
  }

  window.addEventListener('keydown', (event) => {
    state.input.keys.add(event.code);
  });

  window.addEventListener('keyup', (event) => {
    state.input.keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    state.input.keys.clear();
    state.input.pointer.down = false;
  });

  canvas.addEventListener('pointerenter', (event) => {
    state.input.pointer.inside = true;
    updatePointerPosition(event);
  });

  canvas.addEventListener('pointerleave', () => {
    state.input.pointer.inside = false;
    state.input.pointer.down = false;
  });

  canvas.addEventListener('pointermove', updatePointerPosition);

  canvas.addEventListener('pointerdown', (event) => {
    state.input.pointer.down = true;
    updatePointerPosition(event);
  });

  window.addEventListener('pointerup', () => {
    state.input.pointer.down = false;
  });
}

function update(dt) {
  state.elapsed += dt;
  state.frameCount += 1;
  state.fpsTimer += dt;

  if (state.fpsTimer >= 0.5) {
    state.fps = Math.round(state.frameCount / state.fpsTimer);
    state.frameCount = 0;
    state.fpsTimer = 0;
  }
}

function drawGrid() {
  const { width, height, gridSize } = GAME_CONFIG;

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();

  for (let x = gridSize; x < width; x += gridSize) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }

  for (let y = gridSize; y < height; y += gridSize) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }

  ctx.stroke();
  ctx.restore();
}

function drawCornerBrackets() {
  const { width, height } = GAME_CONFIG;
  const pad = 28;
  const len = 24;

  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();

  // Top-left
  ctx.moveTo(pad, pad + len);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + len, pad);

  // Top-right
  ctx.moveTo(width - pad - len, pad);
  ctx.lineTo(width - pad, pad);
  ctx.lineTo(width - pad, pad + len);

  // Bottom-left
  ctx.moveTo(pad, height - pad - len);
  ctx.lineTo(pad, height - pad);
  ctx.lineTo(pad + len, height - pad);

  // Bottom-right
  ctx.moveTo(width - pad - len, height - pad);
  ctx.lineTo(width - pad, height - pad);
  ctx.lineTo(width - pad, height - pad - len);

  ctx.stroke();
  ctx.restore();
}

function render() {
  const { width, height } = GAME_CONFIG;
  const centerX = width / 2;
  const centerY = height / 2;

  ctx.clearRect(0, 0, width, height);

  // Background fill
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  drawGrid();
  drawCornerBrackets();

  // Subtle pulsing ring to confirm the animation loop is running.
  const pulse = (Math.sin(state.elapsed * 2.2) + 1) / 2;
  ctx.save();
  ctx.strokeStyle = `rgba(56, 189, 248, ${0.18 + pulse * 0.25})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 130 + pulse * 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(
    centerX,
    centerY,
    112,
    state.elapsed * 0.6,
    state.elapsed * 0.6 + Math.PI * 0.75
  );
  ctx.stroke();
  ctx.restore();

  // Pointer indicator inside logical coordinate space
  if (state.input.pointer.inside) {
    const { x, y, down } = state.input.pointer;
    ctx.save();
    ctx.strokeStyle = down ? '#38bdf8' : 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, down ? 10 : 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Title text
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 42px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Mock Noisy Decoy', centerX, centerY - 12);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '400 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('HTML5 Canvas configured and ready', centerX, centerY + 28);
  ctx.restore();

  // Compact status readout
  ctx.save();
  ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
  ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    `Logical: ${width}x${height}  |  Buffer: ${canvas.width}x${canvas.height}  |  DPR: ${state.dpr.toFixed(2)}  |  FPS: ${state.fps}`,
    40,
    height - 34
  );
  ctx.restore();
}

function gameLoop(timestamp) {
  if (!state.running) {
    return;
  }

  if (state.lastTimestamp === 0) {
    state.lastTimestamp = timestamp;
  }

  const rawDelta = (timestamp - state.lastTimestamp) / 1000;
  const dt = Math.min(Math.max(rawDelta, 0), GAME_CONFIG.maxDelta);
  state.lastTimestamp = timestamp;

  update(dt);
  render();

  window.requestAnimationFrame(gameLoop);
}

function init() {
  resizeCanvas();
  bindEvents();
  state.running = true;
  render();
  window.requestAnimationFrame(gameLoop);
}

init();
