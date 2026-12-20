type Cue = 'boot' | 'rotor' | 'scan' | 'alert' | 'analyze' | 'assign' | 'end';

export class CinematicAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private rotor: OscillatorNode | null = null;
  private rotorGain: GainNode | null = null;
  muted = false;

  async unlock(): Promise<void> {
    try {
      if (!this.ctx) {
        const ctx = new AudioContext();
        const master = ctx.createGain();
        master.gain.value = 0.18;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
      }
      if (this.ctx.state === 'suspended') await this.ctx.resume();
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.18;
  }

  play(cue: Cue): void {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    if (cue === 'rotor') {
      this.startRotor();
      return;
    }
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.master);
    const table: Record<Exclude<Cue, 'rotor'>, { freq: number; dur: number; type: OscillatorType }> = {
      boot: { freq: 196, dur: 0.7, type: 'sine' },
      scan: { freq: 740, dur: 0.12, type: 'triangle' },
      alert: { freq: 220, dur: 0.45, type: 'square' },
      analyze: { freq: 392, dur: 0.28, type: 'sine' },
      assign: { freq: 523, dur: 0.35, type: 'triangle' },
      end: { freq: 262, dur: 0.9, type: 'sine' },
    };
    const spec = table[cue];
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freq, now);
    if (cue === 'boot') osc.frequency.exponentialRampToValueAtTime(392, now + spec.dur);
    if (cue === 'alert') osc.frequency.setValueAtTime(180, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(cue === 'alert' ? 0.22 : 0.16, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.dur);
    osc.start(now);
    osc.stop(now + spec.dur + 0.02);
  }

  setRotorLevel(level: number): void {
    if (!this.rotorGain || !this.ctx) return;
    this.rotorGain.gain.setTargetAtTime(this.muted ? 0 : Math.max(0, Math.min(0.05, level)), this.ctx.currentTime, 0.08);
  }

  stop(): void {
    this.rotor?.stop();
    this.rotor = null;
    this.rotorGain = null;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  private startRotor(): void {
    if (!this.ctx || !this.master || this.rotor) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 78;
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    this.rotor = osc;
    this.rotorGain = gain;
  }
}
