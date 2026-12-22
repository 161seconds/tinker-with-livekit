// Live levels of both sides of the call: the caller rises from the axis, the assistant hangs below it.
const waveCanvas = document.querySelector('#wave');
const callTime = document.querySelector('#call-time');
const waveColors = getComputedStyle(document.documentElement);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const WAVE_STEP = 7;
const WAVE_BAR = 4;
let waveInputs = {};
let waveLevels = [];
let waveTimer;

function waveLevel(input) {
  if (!input) return 0;
  input.analyser.getFloatTimeDomainData(input.samples);
  const power = input.samples.reduce((sum, value) => sum + value * value, 0) / input.samples.length;
  // Speech RMS sits around 0.02-0.2; the root keeps quiet voices visible.
  return Math.min(1, Math.sqrt(Math.sqrt(power) * 3.5));
}

function drawWave() {
  const { clientWidth: width, clientHeight: height } = waveCanvas;
  const scale = devicePixelRatio;
  waveCanvas.width = Math.round(width * scale);
  waveCanvas.height = Math.round(height * scale);
  const context = waveCanvas.getContext('2d');
  context.scale(scale, scale);
  const axis = height / 2;
  const columns = Math.ceil(width / WAVE_STEP);
  const latest = waveLevels.at(-1);
  const ink = waveColors.getPropertyValue('--ink');
  const agent = waveColors.getPropertyValue('--agent');
  for (let column = 0; column < columns; column += 1) {
    // Without scrolling, every column shows the current level.
    const level = reducedMotion.matches ? latest : waveLevels[waveLevels.length - 1 - column];
    const x = width - (column + 1) * WAVE_STEP;
    const you = 3 + (level?.you ?? 0) * (axis - 6);
    const reply = 3 + (level?.agent ?? 0) * (axis - 6);
    context.fillStyle = ink;
    context.fillRect(x, axis - 1 - you, WAVE_BAR, you);
    context.fillStyle = agent;
    context.fillRect(x, axis + 1, WAVE_BAR, reply);
  }
}

function startWave() {
  stopWave();
  waveLevels = [];
  const started = Date.now();
  callTime.hidden = false;
  const tick = () => {
    waveLevels.push({ you: waveLevel(waveInputs.you), agent: waveLevel(waveInputs.agent) });
    if (waveLevels.length > 1000) waveLevels.shift();
    const seconds = Math.floor((Date.now() - started) / 1000);
    callTime.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    drawWave();
  };
  tick();
  waveTimer = setInterval(tick, 50);
}

function connectWave(side, track) {
  waveInputs[side]?.cleanup();
  const input = window.LivekitClient.createAudioAnalyser(track, { fftSize: 2048 });
  waveInputs[side] = { ...input, samples: new Float32Array(input.analyser.fftSize) };
}

function stopWave() {
  clearInterval(waveTimer);
  for (const input of Object.values(waveInputs)) input.cleanup();
  waveInputs = {};
  waveLevels = [];
  callTime.hidden = true;
  drawWave();
}

new ResizeObserver(drawWave).observe(waveCanvas);
