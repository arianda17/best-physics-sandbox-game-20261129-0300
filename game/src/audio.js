// Tiny synthesized WebAudio sound effects. No audio files, all generated on the fly.

let audioContext = null;
let masterGain = null;

export function initAudio() {
  if (audioContext) return audioContext;
  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioContext.createGain();
    masterGain.gain.value = 0.3;
    masterGain.connect(audioContext.destination);
    // Resume on user interaction
    const resume = () => {
      if (audioContext.state === 'suspended') audioContext.resume();
      document.removeEventListener('click', resume);
      document.removeEventListener('keydown', resume);
    };
    document.addEventListener('click', resume);
    document.addEventListener('keydown', resume);
    return audioContext;
  } catch (e) {
    console.warn('WebAudio not available:', e);
    return null;
  }
}

function ensureContext() {
  if (!audioContext) initAudio();
  return audioContext;
}

/** Play a short tone. */
function playTone(freq, duration, type = 'sine', gain = 0.1, startTime = 0, pitchDecay = 0) {
  const ctx = ensureContext();
  if (!ctx) return;
  const now = ctx.currentTime + startTime;
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  if (pitchDecay) {
    osc.frequency.exponentialRampToValueAtTime(freq * 0.3, now + duration);
  }
  gainNode.gain.value = gain;
  gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gainNode);
  gainNode.connect(masterGain);
  osc.start(now);
  osc.stop(now + duration);
}

/** Play noise burst. */
function playNoise(duration, gain = 0.1, filterFreq = 2000, filterType = 'lowpass') {
  const ctx = ensureContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = filterFreq;
  const gainNode = ctx.createGain();
  gainNode.gain.value = gain;
  gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration);
  source.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(masterGain);
  source.start(now);
  source.stop(now + duration);
}

// --- Sound Effects ---

/** Impact sound (thud) based on magnitude 0-1. */
export function playImpactSound(magnitude) {
  const mag = Math.min(1, Math.max(0, magnitude));
  const freq = 80 + mag * 120;
  playTone(freq, 0.15 + mag * 0.15, 'sine', 0.08 * mag, 0, 0.5);
  playNoise(0.05 + mag * 0.1, 0.04 * mag, 200, 'lowpass');
}

/** Break sound (snap/creak). */
export function playBreakSound() {
  // Sharp crack
  playTone(800, 0.05, 'square', 0.12);
  playTone(400, 0.1, 'sawtooth', 0.08, 0, 0.8);
  playNoise(0.15, 0.1, 800, 'highpass');
}

/** Place part sound. */
export function playPlaceSound() {
  playTone(300, 0.08, 'sine', 0.06, 0, 0.3);
  playTone(450, 0.05, 'sine', 0.04, 0.03, 0.5);
}

/** Tool select sound. */
export function playToolSelectSound() {
  playTone(523, 0.05, 'sine', 0.04);
}

/** Level complete fanfare. */
export function playLevelCompleteSound() {
  const notes = [523, 659, 784, 1047]; // C5, E5, G5, C6
  notes.forEach((freq, i) => {
    playTone(freq, 0.2, 'sine', 0.08, i * 0.1);
  });
}

/** Gravity flip sound. */
export function playGravityFlipSound() {
  playTone(200, 0.2, 'sawtooth', 0.1, 0, 0.7);
  playTone(100, 0.3, 'sine', 0.06, 0.1, 0.5);
}

/** Bomb explosion. */
export function playExplosionSound() {
  playNoise(0.5, 0.3, 150, 'lowpass');
  playTone(60, 0.4, 'sine', 0.15, 0, 0.9);
  for (let i = 0; i < 5; i++) {
    playNoise(0.1, 0.1, 800 + i * 200, 'bandpass');
  }
}

/** Erase sound. */
export function playEraseSound() {
  playTone(150, 0.1, 'sine', 0.05, 0, 0.5);
  playNoise(0.05, 0.03, 2000, 'highpass');
}

/** Pin place/remove sound. */
export function playPinSound(placing) {
  if (placing) {
    playTone(600, 0.05, 'square', 0.06);
    playTone(800, 0.03, 'sine', 0.04, 0.02);
  } else {
    playTone(400, 0.05, 'square', 0.05);
    playTone(300, 0.08, 'sine', 0.04, 0.02);
  }
}

/** Clean up. */
export function cleanupAudio() {
  if (audioContext) {
    audioContext.close();
    audioContext = null;
    masterGain = null;
  }
}