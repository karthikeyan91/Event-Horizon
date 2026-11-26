export interface BlackHoleParams {
  /** Mass in geometric units (M). Schwarzschild radius r_s = 2M. Range: 0.4 - 2.4 */
  mass: number;
  /** Dimensionless Kerr spin parameter a/M. Range: 0.0 - 0.98 */
  spin: number;
  /** Relativistic gravitational lensing multiplier. 1.0 = exact General Relativity. Range: 0.2 - 2.0 */
  lensingStrength: number;
  /** Accretion disk emission brightness/density. Range: 0.2 - 2.0 */
  diskDensity: number;
  /** Accretion disk peak blackbody temperature scale (0.5 = cool crimson, 1.0 = golden amber, 1.5 = blue-white). */
  diskTemperature: number;
  /** Outer radius of accretion disk in units of r_s. Range: 3.5 - 8.5 */
  diskOuterRs: number;
  /** Relativistic Doppler beaming intensity. Range: 0.0 - 1.5 */
  dopplerStrength: number;
  /** Simulation orbital flow speed multiplier. Range: 0.0 - 2.5 */
  timeScale: number;
  /** Toggle visibility layers */
  showDisk: boolean;
  showStarfield: boolean;
  showPhotonSphere: boolean;
  showIsco: boolean;
  showSpacetimeGrid: boolean;
  showCelestialGrid: boolean;
  paused: boolean;
  /** Binary black hole merger simulation mode */
  binaryMerger: boolean;
  /** Mass ratio q = M2 / M1 in [0.25, 1.0] for binary merger */
  binaryMassRatio: number;
  /** Initial separation in units of total r_s for binary merger */
  binarySeparationRs: number;
}

export interface BlackHoleMetrics {
  /** Schwarzschild radius r_s = 2M */
  schwarzschildRadius: number;
  /** Kerr outer event horizon r_+ = M * (1 + sqrt(1 - a^2)) */
  eventHorizonRadius: number;
  /** Schwarzschild photon sphere r_ph = 1.5 * r_s = 3M */
  photonSphereRadius: number;
  /** Prograde equatorial photon orbit in Kerr metric */
  progradePhotonOrbit: number;
  /** Critical impact parameter b_crit = (3 * sqrt(3) / 2) * r_s */
  criticalImpactParam: number;
  /** Innermost Stable Circular Orbit (ISCO) via Bardeen-Press-Teukolsky formula */
  iscoRadius: number;
  /** ISCO radius expressed in multiples of r_s */
  iscoInRs: number;
  /** Shadow apparent radius at infinity (approx b_crit scaled by lensing) */
  apparentShadowRadius: number;
  /** Relative Hawking temperature proxy (T_H ~ 1 / M) */
  hawkingTempRelative: number;
}

export interface BlackHolePreset {
  id: string;
  name: string;
  subtitle: string;
  params: Partial<BlackHoleParams>;
}

export interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const DEFAULT_BLACK_HOLE_PARAMS: BlackHoleParams = {
  mass: 1.0,
  spin: 0.65,
  lensingStrength: 1.0,
  diskDensity: 1.15,
  diskTemperature: 1.0,
  diskOuterRs: 6.2,
  dopplerStrength: 1.0,
  timeScale: 1.0,
  showDisk: true,
  showStarfield: true,
  showPhotonSphere: false,
  showIsco: false,
  showSpacetimeGrid: false,
  showCelestialGrid: false,
  paused: false,
  binaryMerger: false,
  binaryMassRatio: 0.78,
  binarySeparationRs: 14.0,
};

export const BLACK_HOLE_PRESETS: BlackHolePreset[] = [
  {
    id: 'gargantua',
    name: 'Kerr Fast Spin',
    subtitle: 'a/M = 0.88 · Intense Doppler beaming',
    params: {
      mass: 1.05,
      spin: 0.88,
      lensingStrength: 1.0,
      diskDensity: 1.25,
      diskTemperature: 1.08,
      diskOuterRs: 6.4,
      dopplerStrength: 1.2,
      showDisk: true,
    },
  },
  {
    id: 'schwarzschild',
    name: 'Schwarzschild',
    subtitle: 'a/M = 0.00 · Pure symmetric metric',
    params: {
      mass: 1.0,
      spin: 0.0,
      lensingStrength: 1.0,
      diskDensity: 1.05,
      diskTemperature: 0.95,
      diskOuterRs: 6.0,
      dopplerStrength: 0.85,
      showDisk: true,
    },
  },
  {
    id: 'sgra',
    name: 'Sagittarius A*',
    subtitle: 'Compact hot plasma · High contrast',
    params: {
      mass: 0.85,
      spin: 0.52,
      lensingStrength: 1.0,
      diskDensity: 1.35,
      diskTemperature: 0.82,
      diskOuterRs: 5.2,
      dopplerStrength: 1.05,
      showDisk: true,
    },
  },
  {
    id: 'm87',
    name: 'M87* Supermassive',
    subtitle: 'Expanded horizon · Deep amber ring',
    params: {
      mass: 1.55,
      spin: 0.72,
      lensingStrength: 1.05,
      diskDensity: 1.1,
      diskTemperature: 0.72,
      diskOuterRs: 5.8,
      dopplerStrength: 0.95,
      showDisk: true,
    },
  },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'equatorial',
    label: 'Equatorial',
    position: [0, 3.1, 17.5],
    target: [0, 0, 0],
  },
  {
    id: 'inclined',
    label: 'Inclined',
    position: [7.5, 8.2, 14.5],
    target: [0, 0, 0],
  },
  {
    id: 'polar',
    label: 'Top-Down',
    position: [0.01, 21.5, 2.2],
    target: [0, 0, 0],
  },
  {
    id: 'grazing',
    label: 'Close Horizon',
    position: [-5.8, 1.4, 9.8],
    target: [0, 0, 0],
  },
];

/**
 * Computes exact General Relativity metrics for a Schwarzschild / Kerr black hole
 * in geometric units (G = c = 1).
 */
export function computeBlackHoleMetrics(
  params: Pick<BlackHoleParams, 'mass' | 'spin' | 'lensingStrength'>
): BlackHoleMetrics {
  const M = Math.max(0.2, params.mass);
  const a = Math.min(0.998, Math.max(0, params.spin));
  const lensing = Math.max(0.1, params.lensingStrength);

  // Schwarzschild radius r_s = 2M
  const rs = 2 * M;

  // Kerr outer event horizon r_+ = M * (1 + sqrt(1 - a^2))
  const rPlus = M * (1 + Math.sqrt(Math.max(0, 1 - a * a)));

  // Schwarzschild photon sphere r_ph = 1.5 * r_s = 3M
  const rPh = 1.5 * rs;

  // Kerr prograde equatorial photon orbit: r_ph+ = 2M * (1 + cos((2/3) * acos(-a)))
  const progradePhotonOrbit = 2 * M * (1 + Math.cos((2 / 3) * Math.acos(-a)));

  // Critical impact parameter for photon capture in Schwarzschild metric:
  // b_crit = (3 * sqrt(3) / 2) * r_s ≈ 2.598076 * r_s
  // With effective lensing multiplier L, r_eff = r_s * L => b_crit scales with L.
  const bCrit = ((3 * Math.sqrt(3)) / 2) * rs * Math.sqrt(lensing);

  // Bardeen-Press-Teukolsky (1972) exact prograde ISCO radius
  const oneMinusA2 = Math.max(0, 1 - a * a);
  const cbrt1 = Math.cbrt(oneMinusA2);
  const z1 = 1 + cbrt1 * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  const iscoRadius = M * (3 + z2 - Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2))));

  return {
    schwarzschildRadius: rs,
    eventHorizonRadius: rPlus,
    photonSphereRadius: rPh,
    progradePhotonOrbit,
    criticalImpactParam: bCrit,
    iscoRadius,
    iscoInRs: iscoRadius / rs,
    apparentShadowRadius: bCrit,
    hawkingTempRelative: 1 / M,
  };
}

/**
 * Exact gravitational redshift factor (sqrt(1 - r_s / r)) clamped to [0, 1].
 */
export function gravitationalRedshiftFactor(radius: number, schwarzschildRadius: number): number {
  if (radius <= schwarzschildRadius) return 0;
  return Math.sqrt(Math.max(0, 1 - schwarzschildRadius / radius));
}
