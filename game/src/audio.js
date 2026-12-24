// Synthesized WebAudio: no audio files. A gentle pentatonic pad, birdsong
// chirps, water and wind noise, and little chimes for quest moments.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.padTimer = 0;
    this.chordIndex = 0;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined' || !window.AudioContext) return;
    this.ctx = new window.AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbience();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur = 0.35, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur = 0.4, gain = 0.05, filterFreq = 800, when = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  startAmbience() {
    // Slow pad chords (C major pentatonic colours) + occasional birdsong.
    const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
    const playChord = () => {
      if (!this.ctx) return;
      const chord = chords[this.chordIndex++ % chords.length];
      chord.forEach((f) => this.tone(f, 6.5, 'triangle', 0.028));
      this.tone(chord[0] / 2, 6.5, 'sine', 0.035);
      if (Math.random() < 0.75) {
        const base = 2400 + Math.random() * 1400;
        this.tone(base, 0.14, 'sine', 0.022, 1 + Math.random() * 3, base * 1.3);
        this.tone(base * 1.12, 0.12, 'sine', 0.018, 1.35 + Math.random() * 3, base * 0.9);
      }
      this.noise(5.5, 0.012, 420); // soft wind / shore wash
      this.padTimer = setTimeout(playChord, 5600);
    };
    playChord();
  }

  play(event) {
    if (!this.ctx) return;
    switch (event) {
      case 'pickup': [523.3, 659.3, 784].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.14, i * 0.09)); break;
      case 'deliver': [659.3, 784, 1046.5].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, i * 0.1)); this.noise(0.3, 0.03, 2400); break;
      case 'complete': [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.16, i * 0.16)); break;
      case 'shard': this.tone(1568, 0.55, 'sine', 0.13); this.tone(2093, 0.7, 'sine', 0.09, 0.08); break;
      case 'discover': [392, 523.3].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.13, i * 0.14)); break;
      case 'talk': this.tone(880, 0.16, 'sine', 0.07, 0, 990); break;
      case 'enter': this.noise(0.35, 0.05, 700); this.tone(330, 0.3, 'triangle', 0.09, 0.05); break;
      case 'exit': this.noise(0.3, 0.045, 900); this.tone(262, 0.28, 'triangle', 0.08, 0.04); break;
      case 'dash': this.noise(0.22, 0.055, 1600); break;
      default: break;
    }
  }
}
