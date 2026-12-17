// All sound is synthesized with WebAudio — zero audio files.
// Engine = sawtooth oscillator whose pitch follows RPM.
// Effects = short oscillator envelopes. Music = a gentle chord loop.
// Browsers require a user gesture before audio, so init() is lazy.

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private musicTimer: number | null = null;
  private chordIdx = 0;
  soundOn = true;
  musicOn = true;

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
    if (!this.ctx || !this.master || !this.soundOn) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  click(): void { this.tone(720, 0.07, 'triangle', 0.12, 520); }
  coin(): void { this.tone(1320, 0.09, 'sine', 0.14); this.tone(1760, 0.14, 'sine', 0.12, undefined, 0.05); }
  gem(): void { [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.13, undefined, i * 0.06)); }
  fuel(): void { this.tone(440, 0.16, 'triangle', 0.16, 660); this.tone(660, 0.2, 'triangle', 0.16, 880, 0.1); }
  nitro(): void { this.tone(220, 0.45, 'sawtooth', 0.1, 980); }
  flip(): void { [659, 880, 1174].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.15, undefined, i * 0.07)); }
  checkpoint(): void { this.tone(880, 0.12, 'square', 0.07); this.tone(1174, 0.18, 'square', 0.07, undefined, 0.1); }
  lowFuel(): void { this.tone(980, 0.12, 'square', 0.06); this.tone(980, 0.12, 'square', 0.06, undefined, 0.18); }
  unlock(): void { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.15, undefined, i * 0.09)); }
  crash(): void {
    this.tone(140, 0.4, 'sawtooth', 0.22, 45);
    this.tone(90, 0.5, 'square', 0.16, 38, 0.03);
  }
  thud(strength = 0.5): void { this.tone(95, 0.16, 'sine', 0.1 + strength * 0.14, 48); }
  /** Fuel-station refill glug — called repeatedly while the tank fills. */
  refill(): void { this.tone(300 + Math.random() * 160, 0.14, 'sine', 0.07, 520); }
  refillDone(): void { this.tone(660, 0.14, 'triangle', 0.15); this.tone(990, 0.22, 'triangle', 0.15, undefined, 0.1); }
  pickupPackage(): void { this.tone(523, 0.12, 'triangle', 0.14); this.tone(784, 0.16, 'triangle', 0.14, undefined, 0.08); }
  deliveryDone(): void { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.14, undefined, i * 0.07)); }
  ramp(): void { this.tone(330, 0.3, 'sawtooth', 0.07, 880); }

  /** Continuous engine loop; rpm01 in [0,1]. Call startEngine once per run. */
  startEngine(): void {
    if (!this.ctx || !this.master || this.engineOsc) return;
    const ctx = this.ctx;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 28;
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(g2).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  setEngine(rpm01: number, throttle: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineOsc2 || !this.engineGain || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    const freq = 52 + rpm01 * 165 + (throttle ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(500 + rpm01 * 1600, t, 0.08);
    const vol = this.soundOn ? 0.035 + rpm01 * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.09);
  }

  stopEngine(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, t, 0.05);
    const osc = this.engineOsc;
    const osc2 = this.engineOsc2;
    window.setTimeout(() => { try { osc?.stop(); osc2?.stop(); } catch { /* already stopped */ } }, 250);
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
  }

  /** Relaxed synthesized chord-pad loop (C – G – Am – F). */
  startMusic(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    const chords = [
      [261.6, 329.6, 392.0],
      [196.0, 246.9, 392.0],
      [220.0, 261.6, 329.6],
      [174.6, 220.0, 349.2],
    ];
    const playChord = () => {
      if (!this.musicOn || !this.ctx || !this.master) return;
      const chord = chords[this.chordIdx % chords.length];
      this.chordIdx += 1;
      chord.forEach((f, i) => {
        if (!this.ctx || !this.master) return;
        const t0 = this.ctx.currentTime + i * 0.12;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.028, t0 + 0.4);
        gain.gain.linearRampToValueAtTime(0.0001, t0 + 2.3);
        osc.connect(gain).connect(this.master);
        osc.start(t0);
        osc.stop(t0 + 2.4);
      });
    };
    playChord();
    this.musicTimer = window.setInterval(playChord, 2400);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new GameAudio();
