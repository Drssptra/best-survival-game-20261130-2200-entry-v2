// Emberfall Vale — all sound is synthesized with WebAudio: no audio files,
// no network, just short oscillator and noise envelopes. Silent until the
// player first interacts, as browsers require.
let ctx = null;
let muted = false;

function audio() {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, dur, type, vol, slideTo) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol || 0.12, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol, lowpass) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass || 900;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(vol || 0.15, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  chop() { noise(0.09, 0.2, 1400); tone(140, 0.08, 'triangle', 0.1, 70); },
  pickup() { tone(620, 0.09, 'sine', 0.12, 940); },
  eat() { tone(420, 0.12, 'sine', 0.12, 300); tone(520, 0.1, 'sine', 0.08, 700); },
  build() { tone(220, 0.12, 'square', 0.07, 330); tone(330, 0.14, 'square', 0.06, 440); },
  fire() { noise(0.5, 0.12, 500); tone(90, 0.4, 'sawtooth', 0.05, 60); },
  hurt() { tone(180, 0.25, 'sawtooth', 0.14, 60); },
  swing() { noise(0.12, 0.14, 2400); },
  wolf() { tone(110, 0.7, 'sawtooth', 0.09, 70); noise(0.5, 0.07, 400); },
  wolfDie() { tone(220, 0.4, 'sawtooth', 0.1, 50); },
  dawn() { tone(392, 0.3, 'sine', 0.1); tone(523, 0.4, 'sine', 0.1); tone(659, 0.5, 'sine', 0.08); },
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'sine', 0.12), i * 160)); },
  lose() { [330, 262, 196, 131].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'triangle', 0.1), i * 200)); },
  denied() { tone(160, 0.12, 'square', 0.08, 120); },
};

export function toggleMute() {
  muted = !muted;
  return muted;
}
