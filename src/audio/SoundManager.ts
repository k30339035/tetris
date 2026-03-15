/** Web Audio로 발사/배치/라인클리어/게임오버 효과음 재생 */
export class SoundManager {
  private static ctx: AudioContext | null = null;
  private static masterGain: GainNode | null = null;
  private static mediaDestination: MediaStreamAudioDestinationNode | null = null;
  private static cooldowns = new Map<string, number>();

  private static getContext(): AudioContext {
    if (!SoundManager.ctx) {
      SoundManager.ctx = new AudioContext();
      SoundManager.masterGain = SoundManager.ctx.createGain();
      SoundManager.masterGain.gain.value = 0.22;
      SoundManager.masterGain.connect(SoundManager.ctx.destination);
      SoundManager.mediaDestination = SoundManager.ctx.createMediaStreamDestination();
      SoundManager.masterGain.connect(SoundManager.mediaDestination);
    }
    return SoundManager.ctx;
  }

  static getRecordingStream(): MediaStream | null {
    SoundManager.getContext();
    return SoundManager.mediaDestination?.stream ?? null;
  }

  /** 브라우저 정책: 사용자 제스처 후 호출해야 소리가 남. 발사/클릭 시 한 번 호출 권장 */
  static async resumeAudioContext(): Promise<void> {
    try {
      const ctx = SoundManager.getContext();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      const gain = SoundManager.masterGain;
      if (gain) {
        const osc = ctx.createOscillator();
        const clickGain = ctx.createGain();
        clickGain.gain.value = 0.00001;
        osc.connect(clickGain);
        clickGain.connect(gain);
        osc.start();
        osc.stop(ctx.currentTime + 0.01);
      }
    } catch {
      // ignore
    }
  }

  private static beep(
    freq: number,
    durationMs: number,
    type: OscillatorType = "sine",
    volume = 0.15,
    detune = 0
  ): void {
    try {
      const ctx = SoundManager.getContext();
      if (ctx.state === "suspended") {
        void SoundManager.resumeAudioContext().then(() => {
          SoundManager.beep(freq, durationMs, type, volume, detune);
        });
        return;
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(SoundManager.masterGain ?? ctx.destination);
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const startTime = ctx.currentTime + 0.01;
      gain.gain.setValueAtTime(Math.max(volume, 0.0001), startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationMs / 1000);
      osc.start(startTime);
      osc.stop(startTime + durationMs / 1000);
    } catch {
      // ignore
    }
  }

  private static shouldPlay(key: string, cooldownMs: number): boolean {
    const now = performance.now();
    const last = SoundManager.cooldowns.get(key) ?? 0;
    if (now - last < cooldownMs) return false;
    SoundManager.cooldowns.set(key, now);
    return true;
  }

  static playSpawn(): void {
    SoundManager.beep(310, 80, "triangle", 0.08);
    SoundManager.beep(465, 120, "triangle", 0.06);
  }

  static playMove(): void {
    if (!SoundManager.shouldPlay("move", 45)) return;
    SoundManager.beep(520, 35, "square", 0.05);
  }

  static playRotate(): void {
    if (!SoundManager.shouldPlay("rotate", 70)) return;
    SoundManager.beep(360, 45, "triangle", 0.05, -150);
    SoundManager.beep(480, 60, "triangle", 0.04, 100);
  }

  static playShoot(): void {
    SoundManager.beep(400, 80, "square", 0.12);
  }

  static playPlace(): void {
    SoundManager.beep(220, 100, "sine", 0.18);
  }

  static playLineClear(): void {
    try {
      const ctx = SoundManager.getContext();
      if (ctx.state === "suspended") {
        void SoundManager.resumeAudioContext().then(() => SoundManager.playLineClear());
        return;
      }
      const gain = ctx.createGain();
      const startTime = ctx.currentTime + 0.01;
      gain.gain.setValueAtTime(0.24, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.25);
      gain.connect(SoundManager.masterGain ?? ctx.destination);
      [523, 659, 784].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.connect(gain);
        osc.type = "sine";
        osc.frequency.value = freq;
        osc.start(startTime + i * 0.06);
        osc.stop(startTime + 0.25);
      });
    } catch {
      // ignore
    }
  }

  static playGameOver(): void {
    SoundManager.beep(150, 400, "sawtooth", 0.15);
  }

  static playBlocked(): void {
    if (!SoundManager.shouldPlay("blocked", 90)) return;
    SoundManager.beep(180, 80, "sawtooth", 0.08);
    SoundManager.beep(140, 120, "sawtooth", 0.06);
  }

  static playRestart(): void {
    SoundManager.beep(392, 70, "triangle", 0.08);
    SoundManager.beep(523, 90, "triangle", 0.07);
    SoundManager.beep(659, 120, "triangle", 0.06);
  }

  static playDrop(): void {
    if (!SoundManager.shouldPlay("drop", 80)) return;
    SoundManager.beep(260, 70, "triangle", 0.08);
    SoundManager.beep(180, 110, "sine", 0.07);
  }
}
