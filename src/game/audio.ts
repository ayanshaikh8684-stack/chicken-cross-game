export class GameAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Buoyant feather hop + tiny ground thump */
  public playHop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Soft upward chirp
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.085);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.13);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);

    // Subtle puff thump
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(140, t);
    thud.frequency.exponentialRampToValueAtTime(58, t + 0.07);
    thudGain.gain.setValueAtTime(0.11, t);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(t);
    thud.stop(t + 0.09);
  }

  /** Rising metallic chime when landing safely on a lane */
  public playCoin(laneIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.08; // slightly delayed to land right on touchdown
    const semitoneOffset = Math.min(laneIndex, 12);
    const base = 523.25 * Math.pow(2, semitoneOffset / 12); // C5 climbing scale

    const freqs = [base, base * 1.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + idx * 0.045);
      gain.gain.setValueAtTime(0.0001, t + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.11, t + idx * 0.045 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.045 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + idx * 0.045);
      osc.stop(t + idx * 0.045 + 0.24);
    });
  }

  /** Joyous coin arpeggio for Cash Out */
  public playCashOut(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];

    notes.forEach((freq, i) => {
      const start = t + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /** Realistic dual-tone car horn beep for near misses */
  public playHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const freqs = [392, 493.88]; // G4 + B4 classic horn interval
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.linearRampToValueAtTime(0.08, t + 0.018);
    master.gain.setValueAtTime(0.075, t + 0.14);
    master.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

    filter.connect(master);
    master.connect(ctx.destination);

    freqs.forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * 0.96, t + 0.22); // subtle Doppler dip
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Crash impact crunch + descending comedic arcade thump */
  public playCrash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // White noise burst through bandpass for tire screech / crunch
    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(1900, t);
    bp.frequency.exponentialRampToValueAtTime(180, t + 0.26);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(t);

    // Low impact boom
    const boom = ctx.createOscillator();
    const bGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(155, t);
    boom.frequency.exponentialRampToValueAtTime(34, t + 0.32);
    bGain.gain.setValueAtTime(0.32, t);
    bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    boom.connect(bGain);
    bGain.connect(ctx.destination);
    boom.start(t);
    boom.stop(t + 0.36);

    // Brief startled squawk
    const squawk = ctx.createOscillator();
    const sGain = ctx.createGain();
    squawk.type = 'square';
    squawk.frequency.setValueAtTime(760, t + 0.04);
    squawk.frequency.exponentialRampToValueAtTime(220, t + 0.22);
    const sFilter = ctx.createBiquadFilter();
    sFilter.type = 'lowpass';
    sFilter.frequency.value = 1200;
    sGain.gain.setValueAtTime(0.0001, t + 0.04);
    sGain.gain.linearRampToValueAtTime(0.07, t + 0.06);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    squawk.connect(sFilter);
    sFilter.connect(sGain);
    sGain.connect(ctx.destination);
    squawk.start(t + 0.04);
    squawk.stop(t + 0.25);
  }

  /** Celebratory win fanfare for crossing the entire road */
  public playWin(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const melody = [
      { f: 523.25, at: 0, dur: 0.12 },
      { f: 659.25, at: 0.1, dur: 0.12 },
      { f: 783.99, at: 0.2, dur: 0.14 },
      { f: 1046.5, at: 0.33, dur: 0.36 },
      { f: 783.99, at: 0.48, dur: 0.14 },
      { f: 1046.5, at: 0.6, dur: 0.55 },
    ];

    melody.forEach((n) => {
      const start = t + n.at;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    });
  }

  /** Soft UI click */
  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.045);
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }
}
