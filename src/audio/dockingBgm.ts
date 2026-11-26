export type BgmMode = 'docking' | 'organ' | 'pulse';

export interface BgmState {
  playing: boolean;
  volume: number; // 0.0 - 1.0
  mode: BgmMode;
  intensity: number; // 0.0 - 1.0 (derived from black hole spin & lensing)
}

export interface ChordVoicing {
  name: string;
  pedalMidi: number;
  organMidis: number[];
  arpMidis: number[];
}

/**
 * Iconic A-minor cinematic docking progression (6/8 rolling harmonic cycle):
 * Am -> Fmaj7 -> C/G -> G6 -> Dm9 -> Em7 -> Fmaj7 -> E7sus4
 */
export const DOCKING_PROGRESSION: ChordVoicing[] = [
  {
    name: 'Am',
    pedalMidi: 33, // A1
    organMidis: [45, 52, 57, 60, 64],
    arpMidis: [69, 76, 71, 76, 72, 76],
  },
  {
    name: 'Fmaj7',
    pedalMidi: 29, // F1
    organMidis: [41, 48, 53, 57, 64],
    arpMidis: [69, 76, 72, 76, 77, 76],
  },
  {
    name: 'C/G',
    pedalMidi: 31, // G1
    organMidis: [43, 48, 55, 60, 64],
    arpMidis: [67, 76, 72, 76, 79, 76],
  },
  {
    name: 'G6',
    pedalMidi: 31, // G1
    organMidis: [43, 50, 55, 59, 64],
    arpMidis: [67, 74, 71, 74, 76, 74],
  },
  {
    name: 'Dm9',
    pedalMidi: 38, // D2
    organMidis: [50, 53, 57, 60, 64],
    arpMidis: [69, 76, 74, 76, 77, 76],
  },
  {
    name: 'Em7',
    pedalMidi: 40, // E2
    organMidis: [40, 47, 52, 55, 59],
    arpMidis: [71, 76, 74, 76, 79, 76],
  },
  {
    name: 'Fmaj7',
    pedalMidi: 29, // F1
    organMidis: [41, 48, 53, 57, 64],
    arpMidis: [69, 77, 72, 77, 76, 72],
  },
  {
    name: 'E7sus4',
    pedalMidi: 28, // E1
    organMidis: [40, 47, 52, 57, 64],
    arpMidis: [69, 76, 71, 76, 74, 71],
  },
];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Maps black hole spin (0..1) and lensing strength (0.25..2.0) to a musical
 * tension factor in [0, 1] that modulates organ brightness and crescendo swell.
 */
export function computeMusicalTension(spin: number, lensingStrength: number): number {
  const s = Math.min(1, Math.max(0, spin));
  const l = Math.min(1, Math.max(0, (lensingStrength - 0.25) / 1.6));
  return Math.min(1, Math.max(0, s * 0.65 + l * 0.35));
}

/**
 * Generates a synthetic cathedral reverb impulse response (zero external files).
 */
function createCathedralImpulse(ctx: AudioContext, durationSec = 3.8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const envelope = Math.pow(1 - t, 2.65);
      const white = Math.random() * 2 - 1;
      // Gentle low-pass damping so cathedral tail sounds warm, never harsh
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * envelope * 0.6;
    }
  }
  return impulse;
}

/**
 * Procedural Web Audio synthesizer recreating an Interstellar docking soundtrack:
 * - Multi-rank cathedral pipe organ with swelling filter & stereo reverb
 * - Spinning A-minor felt-piano / celesta arpeggio ostinato
 * - Relativistic gravitational clock tick (1.25s pulse)
 * - Deep sub-bass singularity pedal drone
 */
export class InterstellarDockingBgm {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private organFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private dryBus: GainNode | null = null;
  private wetBus: GainNode | null = null;

  private timerId: number | null = null;
  private stepIndex = 0;
  private nextStepTime = 0;
  private tickAccumulator = 0;

  private state: BgmState = {
    playing: false,
    volume: 0.65,
    mode: 'docking',
    intensity: 0.55,
  };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.0001;

      const organFilter = ctx.createBiquadFilter();
      organFilter.type = 'lowpass';
      organFilter.frequency.value = 1400;
      organFilter.Q.value = 0.9;

      const dryBus = ctx.createGain();
      dryBus.gain.value = 0.62;

      const wetBus = ctx.createGain();
      wetBus.gain.value = 0.58;

      const reverb = ctx.createConvolver();
      reverb.buffer = createCathedralImpulse(ctx, 3.6);

      organFilter.connect(dryBus);
      organFilter.connect(reverb);
      reverb.connect(wetBus);

      dryBus.connect(master);
      wetBus.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.organFilter = organFilter;
      this.reverbNode = reverb;
      this.dryBus = dryBus;
      this.wetBus = wetBus;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public start(): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    if (this.state.playing) return true;

    this.state.playing = true;
    this.stepIndex = 0;
    this.tickAccumulator = 0;
    this.nextStepTime = ctx.currentTime + 0.06;

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.001, this.state.volume * 0.45),
      now + 1.2
    );

    this.scheduleAhead();
    this.timerId = window.setInterval(() => this.scheduleAhead(), 70);
    return true;
  }

  public stop(): void {
    this.state.playing = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    }
  }

  public setVolume(volume: number): void {
    this.state.volume = Math.min(1, Math.max(0, volume));
    if (this.ctx && this.masterGain && this.state.playing) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(
        Math.max(0.0001, this.state.volume * 0.45),
        now,
        0.08
      );
    }
  }

  public setMode(mode: BgmMode): void {
    this.state.mode = mode;
  }

  public setIntensity(intensity: number): void {
    this.state.intensity = Math.min(1, Math.max(0, intensity));
    if (this.ctx && this.organFilter) {
      const targetFreq = 950 + this.state.intensity * 1950;
      this.organFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.25);
    }
  }

  /**
   * Plays a subtle harmonic chime in A-minor when firing a photon beam (only if BGM is active).
   */
  public triggerPhotonCue(captured: boolean): void {
    if (!this.state.playing || !this.ctx || !this.organFilter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const midi = captured ? 64 : 76; // E4 for captured, E5 for escaped
    const freq = midiToFreq(midi);
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(captured ? freq * 0.86 : freq * 1.12, now + 0.32);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(gain);
    gain.connect(this.organFilter);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  private scheduleAhead(): void {
    if (!this.state.playing || !this.ctx) return;

    // 6/8 rolling pulse: each 8th-note step ~ 0.208s (144 eighth-notes/min -> 48 dotted quarters)
    const stepDuration = this.state.mode === 'organ' ? 0.26 : 0.208;
    const lookahead = 0.24;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.triggerStep(this.stepIndex, this.nextStepTime, stepDuration);
      this.nextStepTime += stepDuration;
      this.stepIndex++;
    }
  }

  private triggerStep(step: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.organFilter) return;

    const stepsPerBar = 12; // Two 6-note arpeggio cycles per chord bar (~2.5s)
    const barIndex = Math.floor(step / stepsPerBar);
    const stepInBar = step % stepsPerBar;
    const chord = DOCKING_PROGRESSION[barIndex % DOCKING_PROGRESSION.length];
    const barDuration = stepsPerBar * stepDur;

    // Dynamic tension builds across the 8-bar phrase (climaxes on bars 6-7)
    const phrasePos = (barIndex % DOCKING_PROGRESSION.length) / DOCKING_PROGRESSION.length;
    const swell = 0.55 + 0.45 * Math.sin(phrasePos * Math.PI) * (0.65 + 0.35 * this.state.intensity);

    // 1. Pipe Organ Chord & Sub-Bass Pedal on beat 0 of every bar
    if (stepInBar === 0) {
      const organLevel =
        this.state.mode === 'pulse' ? 0.22 : this.state.mode === 'organ' ? 0.95 : 0.82;
      this.playOrganChord(chord, time, barDuration * 1.06, swell * organLevel);
      this.playSubPedal(chord.pedalMidi, time, barDuration * 1.08, 0.72 * swell);
    }

    // 2. Spinning Docking Ostinato Arpeggio
    if (this.state.mode === 'docking' || this.state.mode === 'pulse') {
      const arpNote = chord.arpMidis[stepInBar % chord.arpMidis.length];
      const accent = stepInBar % 3 === 0 ? 1.0 : 0.62;
      const arpVol = this.state.mode === 'docking' ? 0.13 : 0.16;
      this.playArpNote(arpNote, time, stepDur * 1.85, arpVol * accent * (0.7 + 0.3 * swell));
    }

    // 3. Relativistic Gravitational Clock Tick (~ every 1.25s = every 6 steps)
    this.tickAccumulator++;
    const tickInterval = this.state.mode === 'pulse' ? 4 : 6;
    if (this.tickAccumulator >= tickInterval) {
      this.tickAccumulator = 0;
      const tickGain =
        this.state.mode === 'pulse' ? 0.16 : this.state.mode === 'docking' ? 0.095 : 0.04;
      this.playRelativisticTick(time, tickGain);
    }
  }

  private playOrganChord(
    chord: ChordVoicing,
    time: number,
    duration: number,
    level: number
  ): void {
    if (!this.ctx || !this.organFilter) return;

    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(level * 0.11, time + 0.38);
    chordGain.gain.setValueAtTime(level * 0.125, time + duration * 0.65);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.35);
    chordGain.connect(this.organFilter);

    for (let i = 0; i < chord.organMidis.length; i++) {
      const baseFreq = midiToFreq(chord.organMidis[i]);

      // Principal 8' rank (sawtooth softened by organFilter)
      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(baseFreq, time);
      osc1.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 4.5, time);

      // Flute 4' upper rank (triangle for warm cathedral shimmer)
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(baseFreq * 2, time);
      osc2.detune.setValueAtTime((i % 2 === 0 ? -1 : 1) * 3.0, time);

      const rankGain = this.ctx.createGain();
      rankGain.gain.value = 0.24 / Math.sqrt(chord.organMidis.length);

      osc1.connect(rankGain);
      osc2.connect(rankGain);
      rankGain.connect(chordGain);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + duration + 0.42);
      osc2.stop(time + duration + 0.42);
    }
  }

  private playSubPedal(midi: number, time: number, duration: number, level: number): void {
    if (!this.ctx || !this.organFilter) return;
    const freq = midiToFreq(midi);

    const oscSub = this.ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(freq, time);

    const oscOct = this.ctx.createOscillator();
    oscOct.type = 'triangle';
    oscOct.frequency.setValueAtTime(freq * 2, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level * 0.24, time + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.35);

    oscSub.connect(gain);
    oscOct.connect(gain);
    gain.connect(this.organFilter);

    oscSub.start(time);
    oscOct.start(time);
    oscSub.stop(time + duration + 0.4);
    oscOct.stop(time + duration + 0.4);
  }

  private playArpNote(midi: number, time: number, duration: number, level: number): void {
    if (!this.ctx || !this.organFilter) return;
    const freq = midiToFreq(midi);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    // Subtle bell harmonic overtone
    const harmonic = this.ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2, time);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    const harmGain = this.ctx.createGain();
    harmGain.gain.value = 0.25;

    osc.connect(env);
    harmonic.connect(harmGain);
    harmGain.connect(env);
    env.connect(this.organFilter);

    osc.start(time);
    harmonic.start(time);
    osc.stop(time + duration + 0.04);
    harmonic.stop(time + duration + 0.04);
  }

  private playRelativisticTick(time: number, level: number): void {
    if (!this.ctx || !this.dryBus) return;

    // Short resonant wood/chronometer impulse
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1650, time);
    osc.frequency.exponentialRampToValueAtTime(620, time + 0.032);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(gain);
    gain.connect(this.dryBus);

    osc.start(time);
    osc.stop(time + 0.05);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.organFilter = null;
    this.reverbNode = null;
    this.dryBus = null;
    this.wetBus = null;
  }
}
