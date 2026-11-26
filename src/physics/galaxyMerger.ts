export type GalaxyMergerPhase = 'approach' | 'tidal-pass' | 'coalescence';

export interface GalaxyMergerState {
  phase: GalaxyMergerPhase;
  progress: number;
  timeGyr: number;
  separationUnits: number;
  separationKly: number;
  relativeVelocityKms: number;
  tidalStrength: number;
  starburstIntensity: number;
  coalescenceFactor: number;
  orbitalAngle: number;
  mwPos: [number, number, number];
  m31Pos: [number, number, number];
  mwScale: number;
  m31Scale: number;
}

/** Mass ratios: Milky Way = 1.0 (~1.15e12 M_sun), Andromeda M31 = 1.3 (~1.50e12 M_sun) */
export const MILKY_WAY_MASS_UNIT = 1.0;
export const ANDROMEDA_MASS_UNIT = 1.3;
export const TOTAL_GALAXY_PAIR_MASS = MILKY_WAY_MASS_UNIT + ANDROMEDA_MASS_UNIT;

export const DEFAULT_GALAXY_MERGER_SEPARATION = 76;
export const MIN_GALAXY_MERGER_SEPARATION = 48;
export const MAX_GALAXY_MERGER_SEPARATION = 112;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pure deterministic model of the Milky Way + Andromeda (M31) gravitational merger.
 * Conserves barycenter (m_MW * r_MW + m_M31 * r_M31 = 0) across long-range approach,
 * close tidal flyby/inspiral, and final coalescence into the elliptical remnant "Milkomeda".
 */
export function computeGalaxyMergerState(
  rawProgress: number,
  initialSeparationUnits: number = DEFAULT_GALAXY_MERGER_SEPARATION
): GalaxyMergerState {
  const progress = clamp(rawProgress, 0, 1);
  const d0 = clamp(
    initialSeparationUnits,
    MIN_GALAXY_MERGER_SEPARATION,
    MAX_GALAXY_MERGER_SEPARATION
  );

  // Cosmic timeline spans 0.0 Gyr (today / wide approach) to 6.5 Gyr (Milkomeda settled)
  const timeGyr = progress * 6.5;

  let phase: GalaxyMergerPhase = 'approach';
  if (progress >= 0.78) {
    phase = 'coalescence';
  } else if (progress >= 0.42) {
    phase = 'tidal-pass';
  }

  // Separation curve:
  // 1) Approach (0 -> 0.44): accelerating mutual infall from d0 down to close first pericenter (~16 units)
  // 2) Tidal flyby & damped inspiral (0.44 -> 0.80): brief post-flyby swing out (~24 units) then rapid spiral infall to 0
  // 3) Coalescence (0.80 -> 1.0): damped core oscillation settling cleanly to 0
  let separationUnits: number;
  if (progress < 0.44) {
    const u = progress / 0.44;
    // Gravitational infall accelerates smoothly (ease-in-out cubic/quad blend)
    const infall = 1 - Math.pow(1 - u, 1.45);
    const pericenter = Math.min(18, d0 * 0.24);
    separationUnits = d0 * (1 - infall) + pericenter * infall;
  } else if (progress < 0.80) {
    const u = (progress - 0.44) / 0.36;
    const pericenter = Math.min(18, d0 * 0.24);
    // Damped elliptical rebound lobe followed by accelerating dynamical-friction plunge
    const rebound = Math.sin(u * Math.PI) * (d0 * 0.14) * (1 - u * 0.65);
    const decay = Math.pow(1 - u, 1.35);
    separationUnits = Math.max(0.8, pericenter * decay + rebound);
  } else {
    const u = (progress - 0.80) / 0.20;
    const damped = Math.exp(-u * 5.2) * 0.8 * Math.cos(u * Math.PI * 2.5);
    separationUnits = Math.abs(damped);
  }

  // Real-world astrophysical display distance: scales d0 (default 76) -> 2,540 kly (2.54 Mly)
  const klyPerUnit = (2540 * (d0 / DEFAULT_GALAXY_MERGER_SEPARATION)) / d0;
  const separationKly = Math.max(0, separationUnits * klyPerUnit);

  // Orbital angle accelerates rapidly near pericenter & coalescence (Keplerian angular momentum)
  const orbitalAngle =
    0.22 +
    progress * 1.45 +
    smoothstep(0.32, 0.84, progress) * 4.35 +
    smoothstep(0.74, 1.0, progress) * 1.4;

  // Slight vertical inclination plunge during approach that flattens as the cores merge
  const verticalOffset =
    Math.sin(orbitalAngle * 0.75 + 0.4) * separationUnits * 0.14 * (1 - smoothstep(0.7, 0.96, progress));

  const cosA = Math.cos(orbitalAngle);
  const sinA = Math.sin(orbitalAngle);

  // Conserve barycenter: MW (m=1.0) orbits further out than heavier M31 (m=1.3)
  const mwFrac = ANDROMEDA_MASS_UNIT / TOTAL_GALAXY_PAIR_MASS;
  const m31Frac = MILKY_WAY_MASS_UNIT / TOTAL_GALAXY_PAIR_MASS;

  const mwPos: [number, number, number] = [
    -cosA * separationUnits * mwFrac,
    -verticalOffset * mwFrac,
    -sinA * separationUnits * mwFrac,
  ];
  const m31Pos: [number, number, number] = [
    cosA * separationUnits * m31Frac,
    verticalOffset * m31Frac,
    sinA * separationUnits * m31Frac,
  ];

  // Relative approach velocity peaks around close passages (~560 km/s) and relaxes post-merger
  const baseApproach = 112 + smoothstep(0.0, 0.44, progress) * 410;
  const secondPlunge = Math.sin(clamp((progress - 0.44) / 0.36, 0, 1) * Math.PI) * 155;
  const postMergerDamp = 1 - smoothstep(0.78, 0.98, progress) * 0.88;
  const relativeVelocityKms = Math.round((baseApproach + secondPlunge) * postMergerDamp);

  // Tidal tail stretching ramps smoothly as separation drops below ~46 units and persists into Milkomeda
  const proximityTidal = 1 - smoothstep(12, 46, separationUnits);
  const tidalStrength = clamp(
    proximityTidal * 0.65 + smoothstep(0.38, 0.76, progress) * 0.55 - smoothstep(0.88, 1.0, progress) * 0.22,
    0,
    1
  );

  // Starburst surge peaks during first close passage and final nuclear coalescence
  const passBurst = Math.exp(-Math.pow((progress - 0.45) / 0.11, 2)) * 0.45;
  const coreBurst = Math.exp(-Math.pow((progress - 0.82) / 0.13, 2)) * 0.85;
  const starburstIntensity = clamp(passBurst + coreBurst, 0, 1);

  const coalescenceFactor = smoothstep(0.74, 0.98, progress);

  return {
    phase,
    progress,
    timeGyr: Number(timeGyr.toFixed(2)),
    separationUnits,
    separationKly: Math.round(separationKly),
    relativeVelocityKms,
    tidalStrength,
    starburstIntensity,
    coalescenceFactor,
    orbitalAngle,
    mwPos,
    m31Pos,
    mwScale: 1.0,
    m31Scale: 1.14,
  };
}
