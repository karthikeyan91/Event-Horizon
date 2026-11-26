import { Vec3 } from './geodesics';

export type MergerPhase = 'inspiral' | 'merger' | 'ringdown';

export interface BinaryMergerConfig {
  /** Total system mass M_tot = M1 + M2 in geometric units */
  totalMass: number;
  /** Mass ratio q = M2 / M1 in (0, 1] */
  massRatio: number;
  /** Initial orbital separation in units of total Schwarzschild radius r_s,tot = 2 M_tot */
  initialSeparationRs: number;
  /** Initial dimensionless Kerr spin parameter a/M */
  spin: number;
}

export interface BinaryMergerState {
  /** Normalized progress in [0, 1]: [0, 0.72) inspiral, [0.72, 0.84) merger, [0.84, 1.0] ringdown */
  progress: number;
  phase: MergerPhase;
  /** Positions of BH1 and BH2 in world coordinates (XZ orbital plane) */
  bh1Pos: Vec3;
  bh2Pos: Vec3;
  /** Individual masses (M2 -> 0 after merger; M1 -> M_remnant) */
  mass1: number;
  mass2: number;
  /** Individual Schwarzschild radii r_s = 2 M_i */
  rs1: number;
  rs2: number;
  /** Individual outer event horizon radii */
  horizon1: number;
  horizon2: number;
  /** Current separation in world units and in units of total initial r_s */
  separation: number;
  separationInRs: number;
  /** Cumulative orbital angle in radians */
  orbitalAngle: number;
  /** Dimensionless gravitational wave frequency proxy (chirps up steeply toward merger) */
  gwFrequency: number;
  /** Normalized gravitational wave strain amplitude in [0, 1] */
  gwStrain: number;
  /** Expanding spacetime quadrupole ripple radius (0 before merger, expands outward at c after) */
  gwRippleRadius: number;
  /** Damped quasinormal mode quadrupole oscillation during ringdown in [-1, 1] */
  ringdownOsc: number;
  /** Radiated gravitational-wave energy fraction (e.g. ~0.048 for equal-mass GW150914-like merger) */
  radiatedMassFraction: number;
  /** Final remnant dimensionless spin a_f / M_f */
  remnantSpin: number;
}

export const MERGER_CYCLE_DURATION_SEC = 28.0;

const INSPIRAL_END = 0.76;
const MERGER_END = 0.87;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates a physically grounded binary black hole inspiral -> merger -> ringdown state
 * using Peters-Mathews quadrupole radiation inspiral scaling, symmetric mass ratio
 * radiated energy (LIGO GW150914 ~4.8% M_tot at q = 1), and damped quasinormal ringdown.
 */
export function computeBinaryMergerState(
  progressRaw: number,
  config: BinaryMergerConfig
): BinaryMergerState {
  const progress = clamp(progressRaw, 0, 1);
  const Mtot = Math.max(0.4, config.totalMass);
  const q = clamp(config.massRatio, 0.2, 1.0);
  const a = clamp(config.spin, 0, 0.98);
  const rsTot = 2 * Mtot;

  // Individual initial masses: M1 + M2 = Mtot, M2 / M1 = q
  const m1Init = Mtot / (1 + q);
  const m2Init = (Mtot * q) / (1 + q);

  // Symmetric mass ratio eta = q / (1 + q)^2 (peaks at 0.25 for q = 1)
  const eta = q / ((1 + q) * (1 + q));
  const fourEta = 4 * eta;

  // Numerical relativity fit for radiated GW mass-energy (~4.8% for equal-mass non-spinning binary)
  const radiatedMassFraction = 0.048 * fourEta * (1 + 0.22 * a);
  const remnantMass = Mtot * (1 - radiatedMassFraction);

  // Numerical relativity fit for remnant Kerr spin (equal-mass non-spinning -> a_f ≈ 0.686)
  const remnantSpin = clamp(0.686 * fourEta + 0.26 * a, 0.15, 0.95);

  const horizonScale = 0.5 * (1 + Math.sqrt(Math.max(0, 1 - a * a)));
  const h1Init = 2 * m1Init * horizonScale;
  const h2Init = 2 * m2Init * horizonScale;

  const sepInitial = Math.max(3.0, config.initialSeparationRs) * rsTot;
  const sepContact = (h1Init + h2Init) * 1.18;

  // Orbital phase starts slow at wide separation (Kepler's 3rd law: omega ~ r^(-3/2))
  // and chirps up steeply as the two black holes draw together into final plunge
  const inspiralT = clamp(progress / INSPIRAL_END, 0, 1);
  const uCountdown = Math.max(0, 1 - inspiralT);
  const orbitalAngle =
    22.0 * (1 - Math.pow(uCountdown, 0.52)) +
    Math.max(0, progress - INSPIRAL_END) * 34.0;

  let phase: MergerPhase;
  let separation: number;
  let mass1: number;
  let mass2: number;
  let horizon1: number;
  let horizon2: number;
  let gwFrequency: number;
  let gwStrain: number;
  let gwRippleRadius: number;
  let ringdownOsc: number;

  if (progress < INSPIRAL_END) {
    phase = 'inspiral';
    // Progressive long-range mutual gravitational attraction:
    // closing speed |da/dt| ~ (1 - t/t_c)^(-0.44) starts gentle across deep space
    // and accelerates dramatically as separation shrinks toward coalescence.
    separation = sepContact + (sepInitial - sepContact) * Math.pow(uCountdown, 0.56);
    mass1 = m1Init;
    mass2 = m2Init;
    horizon1 = h1Init;
    horizon2 = h2Init;

    // GW frequency f_GW = 2 * f_orb ~ separation^(-3/2)
    const sepRatio = sepInitial / Math.max(sepContact * 0.8, separation);
    gwFrequency = 0.12 * Math.pow(sepRatio, 1.5);
    gwStrain = clamp(0.06 + 0.76 * fourEta * Math.pow(inspiralT, 2.6), 0, 0.85);
    gwRippleRadius = 0;
    ringdownOsc = 0;
  } else if (progress < MERGER_END) {
    phase = 'merger';
    const s = smoothstep(INSPIRAL_END, MERGER_END, progress);
    separation = sepContact * (1 - s);

    // Smooth transfer of BH2 mass into common merged remnant horizon
    mass1 = m1Init + (remnantMass - m1Init) * s;
    mass2 = m2Init * (1 - s);

    const remnantHorizon =
      remnantMass * (1 + Math.sqrt(Math.max(0, 1 - remnantSpin * remnantSpin)));
    horizon1 = h1Init + (remnantHorizon - h1Init) * s;
    horizon2 = h2Init * (1 - s);

    gwFrequency = 1.0 + 0.35 * Math.sin(s * Math.PI);
    // Peak gravitational wave burst at coalescence
    gwStrain = clamp(0.82 + 0.18 * Math.sin(s * Math.PI), 0, 1.0);
    gwRippleRadius = rsTot * (0.9 + s * 4.8);
    ringdownOsc = Math.sin(s * Math.PI * 2.5) * 0.55 * s;
  } else {
    phase = 'ringdown';
    const s = clamp((progress - MERGER_END) / (1 - MERGER_END), 0, 1);
    separation = 0;
    mass1 = remnantMass;
    mass2 = 0;

    horizon1 =
      remnantMass * (1 + Math.sqrt(Math.max(0, 1 - remnantSpin * remnantSpin)));
    horizon2 = 0;

    gwFrequency = 1.15 * Math.exp(-1.4 * s);
    // Exponentially damped quasinormal mode ringdown
    const envelope = Math.exp(-5.2 * s);
    gwStrain = envelope * 0.85;
    gwRippleRadius = rsTot * (5.7 + s * 18.0);
    ringdownOsc = envelope * Math.cos(s * Math.PI * 6.5);
  }

  // Center-of-mass positions in the equatorial XZ plane
  const mSum = Math.max(1e-5, mass1 + mass2);
  const r1 = (mass2 / mSum) * separation;
  const r2 = (mass1 / mSum) * separation;

  const cosPhi = Math.cos(orbitalAngle);
  const sinPhi = Math.sin(orbitalAngle);

  const bh1Pos: Vec3 = {
    x: r1 * cosPhi,
    y: 0,
    z: r1 * sinPhi,
  };
  const bh2Pos: Vec3 = {
    x: -r2 * cosPhi,
    y: 0,
    z: -r2 * sinPhi,
  };

  return {
    progress,
    phase,
    bh1Pos,
    bh2Pos,
    mass1,
    mass2,
    rs1: 2 * mass1,
    rs2: 2 * mass2,
    horizon1,
    horizon2,
    separation,
    separationInRs: separation / rsTot,
    orbitalAngle,
    gwFrequency,
    gwStrain,
    gwRippleRadius,
    ringdownOsc,
    radiatedMassFraction,
    remnantSpin,
  };
}
