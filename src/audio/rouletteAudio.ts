import type { PhysicsImpactKind } from '../roulette/physics';

const CASINO_ROULETTE_SAMPLE_URL =
  '/assets/aistudio/roulette-in-the-casino-spinning-the-ball_0cccded7.mp3';

interface RouletteSampleBank {
  release: AudioBuffer;
  rollFast: AudioBuffer;
  rollMid: AudioBuffer;
  deflectors: AudioBuffer[];
  frets: AudioBuffer[];
  pocketDrop: AudioBuffer;
}

/**
 * Slices a seamless equal-power crossfaded loop AudioBuffer from a decoded recording.
 */
function buildSeamlessLoopBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  startSec: number,
  endSec: number,
  crossfadeSec = 0.08
): AudioBuffer {
  const sr = source.sampleRate;
  const startIdx = Math.max(0, Math.floor(startSec * sr));
  const endIdx = Math.min(source.length, Math.floor(endSec * sr));
  const fadeSamples = Math.min(
    Math.floor(crossfadeSec * sr),
    Math.floor((endIdx - startIdx) / 4)
  );
  const outLength = Math.max(1, endIdx - startIdx - fadeSamples);
  const channels = source.numberOfChannels;
  const out = ctx.createBuffer(channels, outLength, sr);

  for (let ch = 0; ch < channels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    for (let i = 0; i < outLength; i++) {
      if (i < fadeSamples) {
        const t = i / fadeSamples;
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const head = srcData[startIdx + i] ?? 0;
        const tail = srcData[startIdx + outLength + i] ?? 0;
        dstData[i] = head * fadeIn + tail * fadeOut;
      } else {
        dstData[i] = srcData[startIdx + i] ?? 0;
      }
    }
  }

  return out;
}

/**
 * Slices a clean, peak-normalized one-shot AudioBuffer with gentle edge fades (zero click).
 */
function buildOneShotBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  startSec: number,
  endSec: number,
  targetPeak = 0.9,
  fadeInSec = 0.003,
  fadeOutSec = 0.015
): AudioBuffer {
  const sr = source.sampleRate;
  const startIdx = Math.max(0, Math.floor(startSec * sr));
  const endIdx = Math.min(source.length, Math.floor(endSec * sr));
  const length = Math.max(1, endIdx - startIdx);
  const channels = source.numberOfChannels;
  const out = ctx.createBuffer(channels, length, sr);

  let maxAbs = 0;
  for (let ch = 0; ch < channels; ch++) {
    const srcData = source.getChannelData(ch);
    for (let i = startIdx; i < endIdx; i++) {
      const a = Math.abs(srcData[i] ?? 0);
      if (a > maxAbs) maxAbs = a;
    }
  }
  const normScale = maxAbs > 0.001 ? targetPeak / maxAbs : 1;
  const fadeInSamples = Math.min(Math.floor(fadeInSec * sr), Math.floor(length / 3));
  const fadeOutSamples = Math.min(Math.floor(fadeOutSec * sr), Math.floor(length / 2));

  for (let ch = 0; ch < channels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      let env = 1;
      if (i < fadeInSamples) {
        env *= i / Math.max(1, fadeInSamples);
      }
      if (i >= length - fadeOutSamples) {
        env *= (length - 1 - i) / Math.max(1, fadeOutSamples);
      }
      dstData[i] = (srcData[startIdx + i] ?? 0) * normScale * Math.max(0, env);
    }
  }

  return out;
}

/**
 * Real Casino Foley + Web Audio Physics-Driven Sound Engine.
 * Decodes the authentic casino roulette recording into seamless rim-roll loops,
 * ball release, deflector impacts, fret clicks, and pocket-drop settle rattle,
 * modulated in real time by Rapier3D physics speed, surface contact, and ball angle.
 * Includes a procedural Web Audio fallback if the sample is still loading.
 */
export class RouletteSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = false;

  // Authentic casino sample bank sliced from the real roulette recording
  private sampleBank: RouletteSampleBank | null = null;
  private sampleLoadPromise: Promise<void> | null = null;

  // Active real-sample rolling loop nodes (fast rim + mid/slow bowl crossfade)
  private rollFastSrc: AudioBufferSourceNode | null = null;
  private rollFastGain: GainNode | null = null;
  private rollMidSrc: AudioBufferSourceNode | null = null;
  private rollMidGain: GainNode | null = null;
  private rollSampleFilter: BiquadFilterNode | null = null;
  private rollPanner: StereoPannerNode | null = null;

  // Fallback procedural track & rotor resonance (active only before sample finishes decoding)
  private rollTrackOsc: OscillatorNode | null = null;
  private rollTrackBodyOsc: OscillatorNode | null = null;
  private rollTrackFilter: BiquadFilterNode | null = null;
  private rollTrackGain: GainNode | null = null;

  private rotorOsc: OscillatorNode | null = null;
  private rotorFilter: BiquadFilterNode | null = null;
  private rotorGain: GainNode | null = null;

  private isSpinLoopActive = false;
  private nextRollTickTime = 0;
  private deflectorCursor = 0;
  private fretCursor = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): boolean {
    this.enabled = next;
    if (next) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.92, this.ctx.currentTime, 0.04);
      }
      this.preloadSamples();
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
    this.preloadSamples();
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

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.002, ctx.currentTime);
    compressor.release.setValueAtTime(0.12, ctx.currentTime);
    compressor.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.92 : 0;
    master.connect(compressor);
    this.masterGain = master;
  }

  private preloadSamples(): void {
    if (!this.ctx || this.sampleBank || this.sampleLoadPromise) return;
    const ctx = this.ctx;

    this.sampleLoadPromise = fetch(CASINO_ROULETTE_SAMPLE_URL)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to fetch roulette audio (${res.status})`);
        }
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        if (!this.ctx) return;
        this.sampleBank = {
          release: buildOneShotBuffer(ctx, decoded, 0.0, 0.095, 0.72, 0.001, 0.015),
          rollFast: buildSeamlessLoopBuffer(ctx, decoded, 0.34, 1.38, 0.09),
          rollMid: buildSeamlessLoopBuffer(ctx, decoded, 2.9, 4.35, 0.1),
          deflectors: [
            buildOneShotBuffer(ctx, decoded, 9.74, 10.04, 0.92, 0.002, 0.025),
            buildOneShotBuffer(ctx, decoded, 10.105, 10.205, 0.9, 0.002, 0.018),
            buildOneShotBuffer(ctx, decoded, 10.21, 10.295, 0.88, 0.002, 0.018),
          ],
          frets: [
            buildOneShotBuffer(ctx, decoded, 10.445, 10.505, 0.88, 0.002, 0.012),
            buildOneShotBuffer(ctx, decoded, 10.508, 10.565, 0.92, 0.002, 0.012),
            buildOneShotBuffer(ctx, decoded, 10.568, 10.655, 0.9, 0.002, 0.014),
            buildOneShotBuffer(ctx, decoded, 10.665, 10.745, 0.88, 0.002, 0.014),
          ],
          pocketDrop: buildOneShotBuffer(ctx, decoded, 11.315, 12.04, 0.95, 0.002, 0.04),
        };
      })
      .catch(() => {
        this.sampleLoadPromise = null;
      });
  }

  private startSampleRollLoops(): void {
    if (!this.ctx || !this.masterGain || !this.sampleBank || this.rollFastSrc) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const panner =
      typeof ctx.createStereoPanner === 'function'
        ? ctx.createStereoPanner()
        : null;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(6200, now);
    filter.Q.setValueAtTime(0.7, now);

    if (panner) {
      filter.connect(panner);
      panner.connect(this.masterGain);
    } else {
      filter.connect(this.masterGain);
    }

    const fastGain = ctx.createGain();
    fastGain.gain.setValueAtTime(0.0001, now);
    fastGain.connect(filter);

    const fastSrc = ctx.createBufferSource();
    fastSrc.buffer = this.sampleBank.rollFast;
    fastSrc.loop = true;
    fastSrc.playbackRate.setValueAtTime(1.05, now);
    fastSrc.connect(fastGain);
    fastSrc.start(now);

    const midGain = ctx.createGain();
    midGain.gain.setValueAtTime(0.0001, now);
    midGain.connect(filter);

    const midSrc = ctx.createBufferSource();
    midSrc.buffer = this.sampleBank.rollMid;
    midSrc.loop = true;
    midSrc.playbackRate.setValueAtTime(1.0, now);
    midSrc.connect(midGain);
    midSrc.start(now);

    this.rollFastSrc = fastSrc;
    this.rollFastGain = fastGain;
    this.rollMidSrc = midSrc;
    this.rollMidGain = midGain;
    this.rollSampleFilter = filter;
    this.rollPanner = panner;

    // Silence procedural fallback track once authentic sample loop is running
    this.rollTrackGain?.gain.setTargetAtTime(0.0001, now, 0.03);
  }

  public startContinuousLoops(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    this.preloadSamples();
    if (this.isSpinLoopActive) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (this.sampleBank) {
      this.startSampleRollLoops();
    } else {
      // Procedural fallback while sample decodes
      const rollTrackGain = ctx.createGain();
      rollTrackGain.gain.setValueAtTime(0.0001, now);
      rollTrackGain.connect(this.masterGain);

      const rollTrackFilter = ctx.createBiquadFilter();
      rollTrackFilter.type = 'lowpass';
      rollTrackFilter.frequency.setValueAtTime(340, now);
      rollTrackFilter.Q.setValueAtTime(1.4, now);
      rollTrackFilter.connect(rollTrackGain);

      const rollTrackOsc = ctx.createOscillator();
      rollTrackOsc.type = 'sine';
      rollTrackOsc.frequency.setValueAtTime(145, now);
      rollTrackOsc.connect(rollTrackFilter);

      const rollTrackBodyOsc = ctx.createOscillator();
      rollTrackBodyOsc.type = 'triangle';
      rollTrackBodyOsc.frequency.setValueAtTime(240, now);
      rollTrackBodyOsc.connect(rollTrackFilter);

      rollTrackOsc.start(now);
      rollTrackBodyOsc.start(now);

      this.rollTrackOsc = rollTrackOsc;
      this.rollTrackBodyOsc = rollTrackBodyOsc;
      this.rollTrackFilter = rollTrackFilter;
      this.rollTrackGain = rollTrackGain;
    }

    // Subtle wood rotor bearing warmth
    const rotorGain = ctx.createGain();
    rotorGain.gain.setValueAtTime(0.0001, now);
    rotorGain.connect(this.masterGain);

    const rotorFilter = ctx.createBiquadFilter();
    rotorFilter.type = 'lowpass';
    rotorFilter.frequency.setValueAtTime(85, now);
    rotorFilter.connect(rotorGain);

    const rotorOsc = ctx.createOscillator();
    rotorOsc.type = 'sine';
    rotorOsc.frequency.setValueAtTime(48, now);
    rotorOsc.connect(rotorFilter);
    rotorOsc.start(now);

    this.rotorOsc = rotorOsc;
    this.rotorFilter = rotorFilter;
    this.rotorGain = rotorGain;

    this.nextRollTickTime = now;
    this.isSpinLoopActive = true;
  }

  /**
   * Drives the authentic casino ball-rolling recording (or fallback) in real time
   * from Rapier's ball speed, surface contact, rotor RPM, and angular position.
   */
  public updateContinuousPhysics(
    ballSurfaceSpeed: number,
    wheelOmega: number,
    isTouchingSurface: boolean,
    isActiveSpin: boolean,
    ballAngle = 0
  ): void {
    if (!this.enabled || !this.ctx) return;

    if (isActiveSpin && !this.isSpinLoopActive) {
      this.startContinuousLoops();
    }
    if (!this.isSpinLoopActive) return;

    // Upgrade seamlessly mid-spin if the real casino sample finished decoding
    if (this.sampleBank && !this.rollFastSrc) {
      this.startSampleRollLoops();
    }

    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1, Math.max(0, ballSurfaceSpeed / 44));

    if (
      this.rollFastSrc &&
      this.rollFastGain &&
      this.rollMidSrc &&
      this.rollMidGain &&
      this.rollSampleFilter
    ) {
      const contactActive = isActiveSpin && isTouchingSurface && speedNorm > 0.045;
      // Blend fast rim-roll clip and mid/slow bowl-roll clip smoothly as ball decelerates
      const fastWeight = Math.min(1, Math.max(0, (speedNorm - 0.28) / 0.45));
      const midWeight = 1 - fastWeight;
      const overallVol = contactActive
        ? 0.06 + Math.pow(speedNorm, 0.72) * 0.68
        : 0.0001;

      this.rollFastGain.gain.setTargetAtTime(
        Math.max(0.0001, overallVol * fastWeight),
        now,
        0.032
      );
      this.rollMidGain.gain.setTargetAtTime(
        Math.max(0.0001, overallVol * midWeight),
        now,
        0.032
      );

      this.rollFastSrc.playbackRate.setTargetAtTime(
        0.84 + speedNorm * 0.34,
        now,
        0.05
      );
      this.rollMidSrc.playbackRate.setTargetAtTime(
        0.74 + speedNorm * 0.46,
        now,
        0.05
      );
      this.rollSampleFilter.frequency.setTargetAtTime(
        1800 + speedNorm * 5800,
        now,
        0.05
      );
      if (this.rollPanner) {
        this.rollPanner.pan.setTargetAtTime(
          Math.sin(ballAngle) * 0.24,
          now,
          0.04
        );
      }
    } else {
      // Fallback procedural roll when sample is still loading
      const targetTrackGain =
        isTouchingSurface && speedNorm > 0.04 ? 0.008 + speedNorm * 0.042 : 0.0001;
      if (
        this.rollTrackGain &&
        this.rollTrackOsc &&
        this.rollTrackBodyOsc &&
        this.rollTrackFilter
      ) {
        this.rollTrackGain.gain.setTargetAtTime(targetTrackGain, now, 0.04);
        this.rollTrackOsc.frequency.setTargetAtTime(92 + speedNorm * 115, now, 0.04);
        this.rollTrackBodyOsc.frequency.setTargetAtTime(
          185 + speedNorm * 195,
          now,
          0.04
        );
        this.rollTrackFilter.frequency.setTargetAtTime(
          220 + speedNorm * 280,
          now,
          0.04
        );
      }

      if (isActiveSpin && isTouchingSurface && speedNorm > 0.045) {
        if (this.nextRollTickTime < now - 0.02) {
          this.nextRollTickTime = now;
        }
        const interval = 0.086 - speedNorm * 0.061;
        const horizon = now + 0.055;
        let safety = 0;
        while (this.nextRollTickTime <= horizon && safety < 4) {
          this.triggerMicroRollTick(this.nextRollTickTime, speedNorm);
          this.nextRollTickTime += interval * (0.94 + Math.random() * 0.12);
          safety++;
        }
      }
    }

    // Subtle rotor bearing warmth proportional to wheel RPM
    const rotorNorm = Math.min(1, Math.max(0, Math.abs(wheelOmega) / 2.4));
    if (this.rotorGain && this.rotorOsc && this.rotorFilter) {
      const targetRotorGain = isActiveSpin ? 0.004 + rotorNorm * 0.012 : 0.003;
      this.rotorGain.gain.setTargetAtTime(targetRotorGain, now, 0.08);
      this.rotorOsc.frequency.setTargetAtTime(38 + rotorNorm * 28, now, 0.08);
      this.rotorFilter.frequency.setTargetAtTime(75 + rotorNorm * 55, now, 0.08);
    }
  }

  private triggerMicroRollTick(when: number, speedNorm: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const jitter = 0.96 + Math.random() * 0.08;
    const vol = 0.012 + speedNorm * 0.052;

    const wood = ctx.createOscillator();
    wood.type = 'sine';
    const startFreq = (340 + speedNorm * 340) * jitter;
    wood.frequency.setValueAtTime(startFreq, when);
    wood.frequency.exponentialRampToValueAtTime(startFreq * 0.48, when + 0.012);

    const woodGain = ctx.createGain();
    woodGain.gain.setValueAtTime(0.0001, when);
    woodGain.gain.linearRampToValueAtTime(vol, when + 0.0012);
    woodGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.014);

    wood.connect(woodGain);
    woodGain.connect(this.masterGain);
    wood.start(when);
    wood.stop(when + 0.018);
  }

  public stopContinuousLoops(): void {
    if (!this.isSpinLoopActive || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.rollFastGain?.gain.setTargetAtTime(0.0001, now, 0.045);
      this.rollMidGain?.gain.setTargetAtTime(0.0001, now, 0.045);
      this.rollFastSrc?.stop(now + 0.14);
      this.rollMidSrc?.stop(now + 0.14);

      this.rollTrackGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rotorGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rollTrackOsc?.stop(now + 0.12);
      this.rollTrackBodyOsc?.stop(now + 0.12);
      this.rotorOsc?.stop(now + 0.12);
    } catch {
      // Ignore already-stopped nodes
    }
    this.rollFastSrc = null;
    this.rollFastGain = null;
    this.rollMidSrc = null;
    this.rollMidGain = null;
    this.rollSampleFilter = null;
    this.rollPanner = null;

    this.rollTrackOsc = null;
    this.rollTrackBodyOsc = null;
    this.rotorOsc = null;
    this.isSpinLoopActive = false;
  }

  private playOneShotSample(
    buffer: AudioBuffer,
    gainLevel: number,
    playbackRate = 1.0
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainLevel, now);

    src.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playImpact(kind: PhysicsImpactKind, intensity: number): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const clamped = Math.min(1, Math.max(0.18, intensity));

    if (this.sampleBank) {
      const jitterRate = 0.94 + Math.random() * 0.12;
      if (kind === 'deflector') {
        const list = this.sampleBank.deflectors;
        const buf = list[this.deflectorCursor % list.length];
        this.deflectorCursor++;
        this.playOneShotSample(buf, 0.28 + clamped * 0.62, jitterRate);
      } else if (kind === 'fret') {
        const list = this.sampleBank.frets;
        const buf = list[this.fretCursor % list.length];
        this.fretCursor++;
        this.playOneShotSample(buf, 0.2 + clamped * 0.56, jitterRate);
      } else {
        this.playOneShotSample(
          this.sampleBank.pocketDrop,
          0.35 + clamped * 0.58,
          0.96 + Math.random() * 0.08
        );
      }
      return;
    }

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

    [0, 0.022].forEach((offset, hitIdx) => {
      const t = now + offset;
      const ampScale = hitIdx === 0 ? 1.0 : 0.45;
      const jitter = 0.95 + Math.random() * 0.1;

      const ivory = ctx.createOscillator();
      ivory.type = 'triangle';
      ivory.frequency.setValueAtTime(1620 * jitter, t);
      ivory.frequency.exponentialRampToValueAtTime(720 * jitter, t + 0.015);
      const ig = ctx.createGain();
      ig.gain.setValueAtTime(0.0001, t);
      ig.gain.linearRampToValueAtTime(0.24 * intensity * ampScale, t + 0.001);
      ig.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
      ivory.connect(ig);
      ig.connect(this.masterGain!);
      ivory.start(t);
      ivory.stop(t + 0.022);

      const brass = ctx.createOscillator();
      brass.type = 'sine';
      brass.frequency.setValueAtTime(3450 * jitter, t);
      brass.frequency.exponentialRampToValueAtTime(3180 * jitter, t + 0.028);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(0.14 * intensity * ampScale, t + 0.001);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      brass.connect(bg);
      bg.connect(this.masterGain!);
      brass.start(t);
      brass.stop(t + 0.035);
    });
  }

  private playFretClick(intensity: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(1880 * jitter, now);
    body.frequency.exponentialRampToValueAtTime(840 * jitter, now + 0.014);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18 * intensity, now + 0.0008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    body.connect(g);
    g.connect(this.masterGain!);
    body.start(now);
    body.stop(now + 0.02);
  }

  private playPocketDropClack(intensity: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const bounces = [
      { offset: 0.0, amp: 1.0, pitch: 1.0 },
      { offset: 0.072, amp: 0.56, pitch: 1.08 },
      { offset: 0.128, amp: 0.28, pitch: 1.15 },
      { offset: 0.168, amp: 0.13, pitch: 1.2 },
    ];

    for (const b of bounces) {
      const t = now + b.offset;
      const woodOsc = ctx.createOscillator();
      woodOsc.type = 'sine';
      woodOsc.frequency.setValueAtTime(410 * b.pitch, t);
      woodOsc.frequency.exponentialRampToValueAtTime(175 * b.pitch, t + 0.028);

      const woodGain = ctx.createGain();
      woodGain.gain.setValueAtTime(0.0001, t);
      woodGain.gain.linearRampToValueAtTime(0.24 * intensity * b.amp, t + 0.0012);
      woodGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);

      woodOsc.connect(woodGain);
      woodGain.connect(this.masterGain!);
      woodOsc.start(t);
      woodOsc.stop(t + 0.038);
    }
  }

  public playChipPlace(stackHeight = 1): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pitchShift =
      1 + Math.min(stackHeight - 1, 5) * 0.035 + (Math.random() - 0.5) * 0.04;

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

  public playChargeStep(power: number): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.1, power));
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = 520 + clamped * 680;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.016);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.038 + clamped * 0.025, now + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.024);
  }

  public playBallRelease(power: number): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const clamped = Math.min(1, Math.max(0.1, power));

    if (this.sampleBank) {
      this.playOneShotSample(
        this.sampleBank.release,
        0.38 + clamped * 0.48,
        0.92 + clamped * 0.16
      );
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = 780 + clamped * 760;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(310 + clamped * 220, now + 0.026);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075 + clamped * 0.085, now + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.038);
  }

  public playWinChime(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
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

  public dispose(): void {
    this.stopContinuousLoops();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const soundEngine = new RouletteSoundEngine();
