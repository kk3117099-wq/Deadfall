import { WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private ambientNode: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;
  private lastGroanTime = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      // 2-second white noise buffer reused across gunshots, explosions, and wind
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.startAmbientWind();
    } catch {
      this.ctx = null;
    }
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.ambientNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 185;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.055;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.ambientNode = src;
    this.ambientGain = gain;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playGunshot(weaponId: WeaponId): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    if (weaponId === 'pistol') {
      this.burstNoise(now, 0.14, 1900, 0.85, 0.36, 'bandpass');
      this.burstNoise(now, 0.09, 320, 0.5, 0.24, 'lowpass');
      this.toneDrop(now, 195, 58, 0.11, 0.28, 'triangle');
    } else if (weaponId === 'smg') {
      const pitchJitter = 0.94 + Math.random() * 0.12;
      this.burstNoise(now, 0.09, 2300 * pitchJitter, 1.0, 0.26, 'bandpass');
      this.burstNoise(now, 0.06, 420, 0.5, 0.16, 'lowpass');
      this.toneDrop(now, 165 * pitchJitter, 54, 0.075, 0.19, 'square');
    } else {
      // Heavy shotgun boom
      this.burstNoise(now, 0.34, 1100, 0.65, 0.55, 'lowpass');
      this.burstNoise(now, 0.22, 2600, 0.9, 0.34, 'bandpass');
      this.toneDrop(now, 130, 32, 0.26, 0.48, 'sine');
      // Subtle pump rack after shot
      this.toneClick(now + 0.28, 720, 0.04, 0.09);
      this.toneClick(now + 0.39, 510, 0.05, 0.11);
    }
  }

  public playDryFire(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.toneClick(this.ctx.currentTime, 1280, 0.03, 0.16);
  }

  public playReloadStart(weaponId: WeaponId): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneClick(now, 540, 0.045, 0.14);
    this.toneClick(now + 0.12, weaponId === 'shotgun' ? 390 : 320, 0.04, 0.12);
  }

  public playReloadEnd(weaponId: WeaponId): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (weaponId === 'shotgun') {
      this.toneClick(now, 660, 0.05, 0.16);
      this.toneClick(now + 0.11, 880, 0.05, 0.18);
    } else {
      this.toneClick(now, 440, 0.045, 0.16);
      this.toneClick(now + 0.13, 980, 0.055, 0.18);
    }
  }

  public playHitmarker(kind: 'normal' | 'headshot' | 'kill'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (kind === 'headshot') {
      // Crisp crunch + metallic headshot ding
      this.burstNoise(now, 0.055, 2900, 1.5, 0.18, 'bandpass');
      this.toneDrop(now, 1680, 1120, 0.08, 0.14, 'sine');
      this.toneDrop(now + 0.02, 2240, 1820, 0.11, 0.09, 'triangle');
    } else if (kind === 'kill') {
      this.toneDrop(now, 740, 420, 0.08, 0.14, 'triangle');
      this.burstNoise(now, 0.06, 1500, 1.0, 0.12, 'bandpass');
    } else {
      this.toneDrop(now, 1150, 780, 0.035, 0.1, 'triangle');
    }
  }

  public playExplosion(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    this.burstNoise(now, 1.05, 420, 0.4, 0.68, 'lowpass');
    this.burstNoise(now, 0.55, 1150, 0.7, 0.34, 'bandpass');
    this.toneDrop(now, 96, 22, 0.62, 0.6, 'sine');
  }

  public playZombieGroan(distance: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGroanTime < 2.2) return;
    this.lastGroanTime = now;

    const atten = Math.max(0, Math.min(1, 1 - distance / 34));
    if (atten < 0.08) return;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const base = 76 + Math.random() * 34;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 0.72, now + 0.58);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280 + Math.random() * 140, now);
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 * atten, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.68);
  }

  public playPlayerHurt(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneDrop(now, 128, 36, 0.24, 0.36, 'sine');
    this.burstNoise(now, 0.16, 620, 0.8, 0.22, 'lowpass');
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneDrop(now, 520, 740, 0.11, 0.16, 'sine');
    this.toneDrop(now + 0.08, 780, 1040, 0.15, 0.16, 'triangle');
  }

  public playWaveHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc2.frequency.setValueAtTime(138.5, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.linearRampToValueAtTime(520, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(160, now + 1.5);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.7);
    osc2.stop(now + 1.7);
  }

  private burstNoise(
    startTime: number,
    duration: number,
    freq: number,
    q: number,
    volume: number,
    type: BiquadFilterType,
  ): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime, Math.random() * 0.8, duration + 0.02);
  }

  private toneDrop(
    startTime: number,
    f0: number,
    f1: number,
    duration: number,
    volume: number,
    type: OscillatorType,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, f1), startTime + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private toneClick(startTime: number, freq: number, duration: number, volume: number): void {
    this.toneDrop(startTime, freq, freq * 0.45, duration, volume, 'square');
  }

  public dispose(): void {
    try {
      this.ambientNode?.stop();
      this.ambientGain?.disconnect();
      this.ctx?.close();
    } catch {
      // ignore close errors
    }
    this.ctx = null;
    this.ambientNode = null;
    this.ambientGain = null;
    this.masterGain = null;
    this.noiseBuffer = null;
  }
}
