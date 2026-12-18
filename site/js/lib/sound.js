// Synthesised UI sounds (no audio files). Respects the "Sound effects" setting.
let ctx = null;
let enabled = true;
let volume = 0.5;
export function configureSound(on, vol = 0.5) { enabled = on; volume = vol; }

function tone(freq, start, dur, type = 'sine', gain = 0.18) {
  const t0 = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain * volume, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export function play(name) {
  if (!enabled) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    switch (name) {
      case 'success': tone(660, 0, 0.14, 'triangle'); tone(880, 0.09, 0.16, 'triangle'); tone(1320, 0.18, 0.3, 'triangle', 0.12); break;
      case 'fail': tone(220, 0, 0.18, 'sawtooth', 0.07); tone(185, 0.12, 0.25, 'sawtooth', 0.06); break;
      case 'levelup': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.13)); break;
      case 'achievement': tone(988, 0, 0.12, 'sine'); tone(1319, 0.1, 0.35, 'sine', 0.14); break;
      case 'click': tone(1200, 0, 0.04, 'square', 0.03); break;
      case 'correct': tone(784, 0, 0.1, 'triangle'); tone(1047, 0.07, 0.18, 'triangle', 0.12); break;
      case 'wrong': tone(240, 0, 0.16, 'square', 0.05); break;
    }
  } catch { /* audio unavailable */ }
}
