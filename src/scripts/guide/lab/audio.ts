export class LabAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  toggle(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  snap() {
    this.blip(420, 0.05, "triangle", 0.04);
  }

  chime() {
    this.blip(523, 0.12, "sine", 0.05);
    this.blip(784, 0.16, "sine", 0.04, 0.08);
  }

  buzz() {
    this.blip(90, 0.28, "sawtooth", 0.06);
  }

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private blip(freq: number, duration: number, type: OscillatorType, gainValue: number, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = gainValue;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const start = ctx.currentTime + delay;
    osc.start(start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.stop(start + duration + 0.02);
  }
}
