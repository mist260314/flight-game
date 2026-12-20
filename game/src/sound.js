// AURORA POST — WebAudio synthesis. No samples: the engine is a
// puttering oscillator, the wind is filtered noise that follows
// airspeed, and every postal event gets its own small chime.
//
// The palette is deliberately postal and nocturnal: brass bells for
// deliveries, a wooden stamp thock for the grade, paper-soft pops
// for canopies, and — for the sky itself — a slow aurora shimmer
// (detuned sine pair, barely there), ice crackle when rime grows
// fast, and a rising combo scale so a streak is audible before it
// is readable. Everything routes through one master gain so M
// silences the whole night at once.

export class PostSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.windGain = null;
    this.auroraGain = null;
    this.lastCrackle = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    // Engine: sawtooth putter through a lowpass, pitch by throttle.
    // A second oscillator an octave down, quieter, gives the little
    // radial its chest.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'triangle';
    this.engineSub.frequency.value = 31;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass'; engFilter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(engFilter);
    this.engineSub.connect(engFilter);
    engFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineSub.start();

    // Wind: looping noise buffer, gain + brightness by airspeed.
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 600; this.windFilter.Q.value = 0.6;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();

    // Aurora shimmer: two detuned sines beating slowly, gain set by
    // the sky's intensity each frame. Kept very quiet — it should
    // feel like the night humming, not like an instrument.
    this.auroraOscA = this.ctx.createOscillator();
    this.auroraOscB = this.ctx.createOscillator();
    this.auroraOscA.type = 'sine';
    this.auroraOscB.type = 'sine';
    this.auroraOscA.frequency.value = 523.25;
    this.auroraOscB.frequency.value = 523.25 * 1.003;
    this.auroraGain = this.ctx.createGain();
    this.auroraGain.gain.value = 0.0;
    const auroraFilter = this.ctx.createBiquadFilter();
    auroraFilter.type = 'lowpass'; auroraFilter.frequency.value = 1400;
    this.auroraOscA.connect(auroraFilter);
    this.auroraOscB.connect(auroraFilter);
    auroraFilter.connect(this.auroraGain).connect(this.master);
    this.auroraOscA.start();
    this.auroraOscB.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  // Called every frame while flying. aurora is 0..1 sky intensity,
  // gust is m/s of gust this step (sign ignored, size matters).
  update(throttle, speed, flying, aurora = 0, gust = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const engineHz = 52 + throttle * 74;
    this.engineOsc.frequency.setTargetAtTime(engineHz, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(engineHz / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0.012, t, 0.1);
    const windLevel = Math.min(0.16, Math.max(0, (speed - 18)) * 0.0032 + Math.abs(gust) * 0.006);
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 16, t, 0.2);
    if (this.auroraGain) {
      this.auroraGain.gain.setTargetAtTime(aurora * aurora * 0.016, t, 0.6);
      const base = 493.88 * (1 + aurora * 0.06); // B4, rising with the flare
      this.auroraOscA.frequency.setTargetAtTime(base, t, 0.8);
      this.auroraOscB.frequency.setTargetAtTime(base * 1.003, t, 0.8);
    }
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  // Short filtered-noise burst: paper, snow, ice, wood.
  noiseBurst(dur, freq, gain, when = 0, type = 'bandpass', q = 1.1) {
    if (!this.ctx || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  // --- Postal events ---------------------------------------------------
  drop() { this.tone(880, 0.35, 'sine', 0.1, 0, 320); }                    // parcel whistle
  canopy() { this.noiseBurst(0.16, 900, 0.12); this.tone(240, 0.18, 'triangle', 0.14); } // soft pop
  bullseye() { [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.15, i * 0.07)); }
  delivered() { [784, 1046, 1318].forEach((f, i) => this.tone(f, 0.42, 'sine', 0.14, i * 0.08)); }
  nearly() { this.tone(523, 0.3, 'triangle', 0.12); this.tone(440, 0.4, 'triangle', 0.1, 0.12); }
  lost() { this.tone(330, 0.5, 'triangle', 0.1, 0, 196); this.noiseBurst(0.3, 500, 0.05, 0.05, 'lowpass'); }
  hook() { this.tone(1568, 0.22, 'square', 0.06); this.tone(2093, 0.4, 'sine', 0.14, 0.06); }
  hookReady() { this.tone(1318, 0.16, 'sine', 0.07); }                     // window approaching
  land() { this.tone(98, 0.3, 'sine', 0.22); this.tone(147, 0.35, 'triangle', 0.1, 0.03); this.noiseBurst(0.22, 700, 0.06, 0, 'lowpass'); }
  scrape() { this.tone(180, 0.25, 'sawtooth', 0.12, 0, 70); this.noiseBurst(0.28, 1600, 0.1, 0, 'highpass'); }
  stall() { this.tone(1175, 0.13, 'square', 0.045); }
  thunder() { this.tone(58, 1.4, 'sine', 0.3, 0, 34); this.tone(82, 0.9, 'triangle', 0.16, 0.05, 41); this.noiseBurst(1.1, 220, 0.12, 0.02, 'lowpass'); }
  stamp() { this.tone(196, 0.16, 'sine', 0.26); this.tone(784, 0.3, 'triangle', 0.08, 0.05); this.noiseBurst(0.09, 1100, 0.1); }
  fanfare() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.15, i * 0.13)); }
  crash() { this.tone(72, 0.9, 'sawtooth', 0.24, 0, 30); this.noiseBurst(0.7, 300, 0.2, 0, 'lowpass'); }

  // --- Sky and weather ---------------------------------------------------
  // Rime growing fast on the wing: a dry crystalline crackle,
  // throttled so it textures rather than chatters.
  iceCrackle(now) {
    if (!this.ctx || now - this.lastCrackle < 0.4) return;
    this.lastCrackle = now;
    this.noiseBurst(0.07, 3400 + Math.random() * 1600, 0.035, 0, 'highpass', 0.7);
    if (Math.random() < 0.5) this.noiseBurst(0.05, 4200, 0.025, 0.06, 'highpass', 0.7);
  }

  // Ice shedding in a thermal: soft steam hiss.
  steam() { this.noiseBurst(0.5, 2400, 0.045, 0, 'bandpass', 0.6); }

  // A gust shouldering the plane sideways.
  gustWhoosh(strength = 1) {
    this.noiseBurst(0.6, 480 + strength * 220, 0.05 + strength * 0.03, 0, 'bandpass', 0.8);
  }

  // Delivery under a full aurora flare, or as a meteor crosses:
  // a slow glassy arpeggio above the usual chime.
  auroraChime() {
    [987.77, 1174.66, 1479.98, 1975.53].forEach((f, i) => {
      this.tone(f, 0.9, 'sine', 0.09, i * 0.11);
      this.tone(f * 2, 0.5, 'sine', 0.03, i * 0.11);
    });
  }

  // Combo climbing: one rung of a pentatonic ladder per multiplier,
  // so x5 sounds like the top of the stairs.
  comboUp(combo) {
    const ladder = [659.25, 783.99, 880.0, 1046.5, 1318.5];
    const f = ladder[Math.min(Math.max(combo - 1, 0), ladder.length - 1)];
    this.tone(f, 0.34, 'triangle', 0.11);
    this.tone(f * 1.5, 0.28, 'sine', 0.05, 0.05);
  }

  // Passing a landmark: a distant bell, the pilot's checkpoint.
  landmarkBell() {
    this.tone(659.25, 1.1, 'sine', 0.08);
    this.tone(1318.5, 0.7, 'sine', 0.035, 0.02);
    this.tone(1975.5, 0.4, 'sine', 0.018, 0.04);
  }

  // Threading an aurora hoop: a green-fire whoosh with a bell in
  // it. The heart of the hoop rings the full chord.
  hoop(centre = false) {
    this.noiseBurst(0.34, 1500, 0.10, 0, 'bandpass', 0.8);
    const notes = centre ? [1046.5, 1318.5, 1568, 2093] : [880, 1174.66, 1568];
    notes.forEach((f, i) => this.tone(f, 0.55, 'sine', 0.12, i * 0.055));
    if (centre) this.tone(2637, 0.7, 'sine', 0.06, 0.2);
  }

  // Catching Vesper's slipstream: prop wash smoothing into a
  // rising hum as the drag falls away.
  slipstream(strength = 0.6) {
    this.noiseBurst(0.5, 700 + strength * 700, 0.07 + strength * 0.05, 0, 'bandpass', 0.7);
    this.tone(392, 0.45, 'sine', 0.05, 0, 587.33);
  }

  // Passing Vesper (or being passed): two wireless blips, up for
  // an overtake, down when she takes the lead back.
  overtake(leading = true) {
    const notes = leading ? [783.99, 1174.66] : [1174.66, 783.99];
    notes.forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.10, i * 0.11));
  }
}
