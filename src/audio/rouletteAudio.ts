import type { PhysicsImpactKind } from '../roulette/physics';

/**
 * Complete Zero-Dependency Procedural Web Audio API Sound Engine for European Casino Roulette.
 * Synthesizes:
 *  - Ball rolling friction (dual bandpass-filtered noise + resonant ceramic harmonic scaled by angular velocity)
 *  - Wood rotor low-frequency bearing hum scaled by wheel RPM
 *  - Metallic diamond deflector clacks (inharmonic metallic partials + sharp transient)
 *  - Brass pocket fret clicks (crisp velocity-scaled metallic ticks)
 *  - Pocket drop settlement clack (ceramic-on-mahogany thud + micro-settle)
 *  - Layered ceramic casino chip clinks & subtle win harp chime
 */
export class RouletteSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = false;

  // Continuous rolling friction nodes
  private rollNoiseSource: AudioBufferSourceNode | null = null;
  private rollWoodFilter: BiquadFilterNode | null = null;
  private rollCeramicFilter: BiquadFilterNode | null = null;
  private rollOsc: OscillatorNode | null = null;
  private rollGain: GainNode | null = null;
  private rollOscGain: GainNode | null = null;

  // Continuous wood rotor hum nodes
  private rotorOsc: OscillatorNode | null = null;
  private rotorSubOsc: OscillatorNode | null = null;
  private rotorFilter: BiquadFilterNode | null = null;
  private rotorGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private isSpinLoopActive = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Safely initializes or resumes the AudioContext on a user gesture.
   */
  public setEnabled(next: boolean): boolean {
    this.enabled = next;
    if (next) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.85, this.ctx.currentTime, 0.04);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.04);
    }
    return this.enabled;
  }

  public unlockIfEnabled(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private ensureInitialized(): void {
    if (this.ctx) return;
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.85 : 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Create 2-second procedural white/pinkish noise buffer for rolling friction & transients
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.45) * 0.16;
    }
    this.noiseBuffer = buffer;
  }

  public startContinuousLoops(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.isSpinLoopActive) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Ball Rolling Friction Bus
    const rollGain = ctx.createGain();
    rollGain.gain.setValueAtTime(0.0001, now);
    rollGain.connect(this.masterGain);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;

    const woodFilter = ctx.createBiquadFilter();
    woodFilter.type = 'bandpass';
    woodFilter.frequency.setValueAtTime(920, now);
    woodFilter.Q.setValueAtTime(3.2, now);

    const ceramicFilter = ctx.createBiquadFilter();
    ceramicFilter.type = 'bandpass';
    ceramicFilter.frequency.setValueAtTime(3200, now);
    ceramicFilter.Q.setValueAtTime(4.5, now);

    const ceramicMix = ctx.createGain();
    ceramicMix.gain.value = 0.42;

    noiseSrc.connect(woodFilter);
    noiseSrc.connect(ceramicFilter);
    woodFilter.connect(rollGain);
    ceramicFilter.connect(ceramicMix);
    ceramicMix.connect(rollGain);

    // Subtle resonant track hum harmonic
    const rollOsc = ctx.createOscillator();
    rollOsc.type = 'sine';
    rollOsc.frequency.setValueAtTime(280, now);
    const rollOscGain = ctx.createGain();
    rollOscGain.gain.setValueAtTime(0.0001, now);
    rollOsc.connect(rollOscGain);
    rollOscGain.connect(this.masterGain);

    noiseSrc.start(now);
    rollOsc.start(now);

    this.rollNoiseSource = noiseSrc;
    this.rollWoodFilter = woodFilter;
    this.rollCeramicFilter = ceramicFilter;
    this.rollOsc = rollOsc;
    this.rollGain = rollGain;
    this.rollOscGain = rollOscGain;

    // 2. Wood Rotor Hum Bus
    const rotorGain = ctx.createGain();
    rotorGain.gain.setValueAtTime(0.0001, now);
    rotorGain.connect(this.masterGain);

    const rotorFilter = ctx.createBiquadFilter();
    rotorFilter.type = 'lowpass';
    rotorFilter.frequency.setValueAtTime(140, now);
    rotorFilter.connect(rotorGain);

    const rotorOsc = ctx.createOscillator();
    rotorOsc.type = 'triangle';
    rotorOsc.frequency.setValueAtTime(64, now);
    rotorOsc.connect(rotorFilter);

    const rotorSubOsc = ctx.createOscillator();
    rotorSubOsc.type = 'sine';
    rotorSubOsc.frequency.setValueAtTime(38, now);
    rotorSubOsc.connect(rotorFilter);

    rotorOsc.start(now);
    rotorSubOsc.start(now);

    this.rotorOsc = rotorOsc;
    this.rotorSubOsc = rotorSubOsc;
    this.rotorFilter = rotorFilter;
    this.rotorGain = rotorGain;

    this.isSpinLoopActive = true;
  }

  /**
   * Modulates ball rolling friction and wood rotor hum in real time from physical kinematics.
   */
  public updateContinuousPhysics(
    ballSurfaceSpeed: number,
    wheelOmega: number,
    isTouchingSurface: boolean,
    isActiveSpin: boolean
  ): void {
    if (!this.enabled || !this.ctx) return;

    if (isActiveSpin && !this.isSpinLoopActive) {
      this.startContinuousLoops();
    }
    if (!this.isSpinLoopActive) return;

    const now = this.ctx.currentTime;

    // Map ball surface speed (0..55 world units/s) -> normalized intensity (0..1)
    const speedNorm = Math.min(1, Math.max(0, ballSurfaceSpeed / 48));
    const targetRollGain =
      isTouchingSurface && speedNorm > 0.03 ? 0.02 + speedNorm * 0.24 : 0.0001;

    if (this.rollGain) {
      this.rollGain.gain.setTargetAtTime(targetRollGain, now, 0.035);
    }
    if (this.rollWoodFilter) {
      this.rollWoodFilter.frequency.setTargetAtTime(
        520 + speedNorm * 1180,
        now,
        0.04
      );
    }
    if (this.rollCeramicFilter) {
      this.rollCeramicFilter.frequency.setTargetAtTime(
        1950 + speedNorm * 2850,
        now,
        0.04
      );
    }
    if (this.rollOsc && this.rollOscGain) {
      this.rollOsc.frequency.setTargetAtTime(140 + speedNorm * 310, now, 0.04);
      this.rollOscGain.gain.setTargetAtTime(
        isTouchingSurface && speedNorm > 0.08 ? speedNorm * 0.026 : 0.0001,
        now,
        0.04
      );
    }

    // Rotor low-frequency mahogany/bearing hum proportional to wheel RPM
    const rotorNorm = Math.min(1, Math.max(0, Math.abs(wheelOmega) / 2.4));
    if (this.rotorGain && this.rotorOsc && this.rotorSubOsc && this.rotorFilter) {
      const targetRotorGain = isActiveSpin ? 0.012 + rotorNorm * 0.045 : 0.008;
      this.rotorGain.gain.setTargetAtTime(targetRotorGain, now, 0.08);
      this.rotorOsc.frequency.setTargetAtTime(48 + rotorNorm * 42, now, 0.08);
      this.rotorSubOsc.frequency.setTargetAtTime(28 + rotorNorm * 22, now, 0.08);
      this.rotorFilter.frequency.setTargetAtTime(95 + rotorNorm * 90, now, 0.08);
    }
  }

  public stopContinuousLoops(): void {
    if (!this.isSpinLoopActive || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.rollGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rollOscGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rotorGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rollNoiseSource?.stop(now + 0.12);
      this.rollOsc?.stop(now + 0.12);
      this.rotorOsc?.stop(now + 0.12);
      this.rotorSubOsc?.stop(now + 0.12);
    } catch {
      // Ignore already-stopped nodes
    }
    this.rollNoiseSource = null;
    this.rollOsc = null;
    this.rotorOsc = null;
    this.rotorSubOsc = null;
    this.isSpinLoopActive = false;
  }

  public playImpact(kind: PhysicsImpactKind, intensity: number): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const clamped = Math.min(1, Math.max(0.12, intensity));
    if (kind === 'deflector') {
      this.playDeflectorClack(clamped);
    } else if (kind === 'fret') {
      this.playFretClick(clamped);
    } else {
      this.playPocketDropClack(clamped);
    }
  }

  private playDeflectorClack(intensity: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    // Bright metallic diamond ring (inharmonic brass/chrome partials)
    const freqs = [2680 * jitter, 4720 * jitter, 6850 * jitter];
    const gains = [0.22, 0.14, 0.08];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.055);

      const g = ctx.createGain();
      const peak = gains[idx] * intensity;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.048 + idx * 0.014);

      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.08);
    });

    // Crisp transient noise click
    this.triggerTransientClick(now, 3200, 0.22 * intensity, 0.018);
  }

  private playFretClick(intensity: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const jitter = 0.9 + Math.random() * 0.2;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1950 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(980 * jitter, now + 0.028);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16 * intensity, now + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(g);
    g.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.04);

    // Secondary high brass overtone
    const hi = ctx.createOscillator();
    hi.type = 'sine';
    hi.frequency.setValueAtTime(4150 * jitter, now);
    const hiG = ctx.createGain();
    hiG.gain.setValueAtTime(0.0001, now);
    hiG.gain.linearRampToValueAtTime(0.09 * intensity, now + 0.001);
    hiG.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    hi.connect(hiG);
    hiG.connect(this.masterGain!);
    hi.start(now);
    hi.stop(now + 0.03);

    this.triggerTransientClick(now, 2400, 0.14 * intensity, 0.014);
  }

  private playPocketDropClack(intensity: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    // Primary resonant mahogany wood body knock
    const woodOsc = ctx.createOscillator();
    woodOsc.type = 'sine';
    woodOsc.frequency.setValueAtTime(370, now);
    woodOsc.frequency.exponentialRampToValueAtTime(155, now + 0.065);

    const woodGain = ctx.createGain();
    woodGain.gain.setValueAtTime(0.0001, now);
    woodGain.gain.linearRampToValueAtTime(0.32 * intensity, now + 0.002);
    woodGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    woodOsc.connect(woodGain);
    woodGain.connect(this.masterGain!);
    woodOsc.start(now);
    woodOsc.stop(now + 0.095);

    // Ceramic ball contact tap
    const ceramicOsc = ctx.createOscillator();
    ceramicOsc.type = 'triangle';
    ceramicOsc.frequency.setValueAtTime(1740, now);
    ceramicOsc.frequency.exponentialRampToValueAtTime(1220, now + 0.026);

    const ceramicGain = ctx.createGain();
    ceramicGain.gain.setValueAtTime(0.0001, now);
    ceramicGain.gain.linearRampToValueAtTime(0.18 * intensity, now + 0.0012);
    ceramicGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);

    ceramicOsc.connect(ceramicGain);
    ceramicGain.connect(this.masterGain!);
    ceramicOsc.start(now);
    ceramicOsc.stop(now + 0.036);

    // Realistic micro-settle second tap 68ms later
    const t2 = now + 0.068;
    const settleOsc = ctx.createOscillator();
    settleOsc.type = 'sine';
    settleOsc.frequency.setValueAtTime(340, t2);
    settleOsc.frequency.exponentialRampToValueAtTime(175, t2 + 0.038);
    const settleGain = ctx.createGain();
    settleGain.gain.setValueAtTime(0.0001, t2);
    settleGain.gain.linearRampToValueAtTime(0.14 * intensity, t2 + 0.0015);
    settleGain.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.045);
    settleOsc.connect(settleGain);
    settleGain.connect(this.masterGain!);
    settleOsc.start(t2);
    settleOsc.stop(t2 + 0.055);
  }

  /**
   * Layered high-frequency ceramic casino chip clink + soft felt thump.
   */
  public playChipPlace(stackHeight = 1): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pitchShift = 1 + Math.min(stackHeight - 1, 5) * 0.035 + (Math.random() - 0.5) * 0.04;

    // Ceramic clink partials (2 tiny offset hits for realistic clay/ceramic chip chatter)
    [0, 0.016].forEach((offset, hitIdx) => {
      const t = now + offset;
      const amp = hitIdx === 0 ? 0.16 : 0.08;
      const baseFreqs = [3350, 5120];
      baseFreqs.forEach((bf, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(bf * pitchShift * (1 + hitIdx * 0.04), t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(amp * (i === 0 ? 1 : 0.55), t + 0.001);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.04);
      });
    });

    // Subtle soft felt placement thud
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(140, now);
    thump.frequency.exponentialRampToValueAtTime(65, now + 0.035);
    const thumpG = ctx.createGain();
    thumpG.gain.setValueAtTime(0.0001, now);
    thumpG.gain.linearRampToValueAtTime(0.11, now + 0.002);
    thumpG.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    thump.connect(thumpG);
    thumpG.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.045);
  }

  public playUiTick(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.022);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.07, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /**
   * Subtle, refined Monte Carlo salon casino chime on winning spin.
   */
  public playWinChime(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Warm D major 9th arpeggio
    const notes = [587.33, 739.99, 880.0, 1108.73, 1318.51];

    notes.forEach((freq, i) => {
      const start = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 2, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.11, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);

      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, start);
      sg.gain.linearRampToValueAtTime(0.035, start + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);

      osc.connect(g);
      shimmer.connect(sg);
      g.connect(this.masterGain!);
      sg.connect(this.masterGain!);

      osc.start(start);
      shimmer.start(start);
      osc.stop(start + 0.72);
      shimmer.stop(start + 0.36);
    });
  }

  private triggerTransientClick(
    when: number,
    centerFreq: number,
    peakGain: number,
    duration: number
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centerFreq, when);
    bp.Q.setValueAtTime(2.5, when);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peakGain, when + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(when, Math.random() * 0.5, duration + 0.01);
  }

  public dispose(): void {
    this.stopContinuousLoops();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const soundEngine = new RouletteSoundEngine();
