export type PlanetId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export interface CelestialBodySpec {
  id: PlanetId;
  name: string;
  category: string;
  semiMajorAxisAU: number;
  visualOrbitRadius: number;
  visualRadius: number;
  orbitalPeriodDays: number;
  eccentricity: number;
  inclinationDeg: number;
  axialTiltDeg: number;
  rotationHours: number; // negative = retrograde
  meanSpeedKms: number;
  diameterKm: number;
  moonsCount: number;
  initialAngleRad: number;
  accentHex: string;
  hasRings?: boolean;
  ringInnerFactor?: number;
  ringOuterFactor?: number;
  summary: string;
}

export interface SolarSystemParams {
  /** Orbital time scale in Earth days per second (0 - 120) */
  timeScaleDaysPerSec: number;
  /** Planet visual size multiplier (0.6 - 2.0) */
  planetScale: number;
  /** Toggle elliptical orbit rings */
  showOrbits: boolean;
  /** Toggle planet name & AU callouts */
  showLabels: boolean;
  /** Toggle Main Asteroid Belt & Kuiper Belt */
  showAsteroidBelt: boolean;
  /** Toggle high-eccentricity Halley-class comet flyby */
  showComet: boolean;
  /** Currently focused / tracked body */
  focusedBodyId: PlanetId;
  paused: boolean;
}

export interface SolarSystemCameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  focusBodyId?: PlanetId;
}

export interface OrbitalPosition3D {
  x: number;
  y: number;
  z: number;
  radiusAU: number;
  trueAnomalyRad: number;
}

export const SOLAR_BODIES: CelestialBodySpec[] = [
  {
    id: 'sun',
    name: 'Sun',
    category: 'G2V Main-Sequence Star',
    semiMajorAxisAU: 0,
    visualOrbitRadius: 0,
    visualRadius: 3.4,
    orbitalPeriodDays: 0,
    eccentricity: 0,
    inclinationDeg: 0,
    axialTiltDeg: 7.25,
    rotationHours: 609.1,
    meanSpeedKms: 0,
    diameterKm: 1392700,
    moonsCount: 0,
    initialAngleRad: 0,
    accentHex: '#fbbf24',
    summary: '5,778 K photosphere · 99.86% system mass',
  },
  {
    id: 'mercury',
    name: 'Mercury',
    category: 'Terrestrial Planet',
    semiMajorAxisAU: 0.387,
    visualOrbitRadius: 7.4,
    visualRadius: 0.44,
    orbitalPeriodDays: 87.97,
    eccentricity: 0.2056,
    inclinationDeg: 7.0,
    axialTiltDeg: 0.03,
    rotationHours: 1407.6,
    meanSpeedKms: 47.36,
    diameterKm: 4879,
    moonsCount: 0,
    initialAngleRad: 0.4,
    accentHex: '#cbd5e1',
    summary: '0.39 AU · 88 d orbit · High eccentricity',
  },
  {
    id: 'venus',
    name: 'Venus',
    category: 'Terrestrial Planet',
    semiMajorAxisAU: 0.723,
    visualOrbitRadius: 10.6,
    visualRadius: 0.76,
    orbitalPeriodDays: 224.7,
    eccentricity: 0.0068,
    inclinationDeg: 3.39,
    axialTiltDeg: 177.36,
    rotationHours: -5832.5,
    meanSpeedKms: 35.02,
    diameterKm: 12104,
    moonsCount: 0,
    initialAngleRad: 2.15,
    accentHex: '#fde68a',
    summary: '0.72 AU · 225 d orbit · Retrograde spin',
  },
  {
    id: 'earth',
    name: 'Earth',
    category: 'Terrestrial Planet',
    semiMajorAxisAU: 1.0,
    visualOrbitRadius: 14.5,
    visualRadius: 0.84,
    orbitalPeriodDays: 365.25,
    eccentricity: 0.0167,
    inclinationDeg: 0.0,
    axialTiltDeg: 23.44,
    rotationHours: 23.93,
    meanSpeedKms: 29.78,
    diameterKm: 12742,
    moonsCount: 1,
    initialAngleRad: -0.65,
    accentHex: '#38bdf8',
    summary: '1.00 AU · 365.25 d · Liquid ocean & Moon',
  },
  {
    id: 'mars',
    name: 'Mars',
    category: 'Terrestrial Planet',
    semiMajorAxisAU: 1.524,
    visualOrbitRadius: 18.8,
    visualRadius: 0.60,
    orbitalPeriodDays: 686.98,
    eccentricity: 0.0934,
    inclinationDeg: 1.85,
    axialTiltDeg: 25.19,
    rotationHours: 24.62,
    meanSpeedKms: 24.07,
    diameterKm: 6779,
    moonsCount: 2,
    initialAngleRad: 1.12,
    accentHex: '#f87171',
    summary: '1.52 AU · 687 d orbit · Iron-oxide desert',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    category: 'Gas Giant',
    semiMajorAxisAU: 5.204,
    visualOrbitRadius: 28.5,
    visualRadius: 2.15,
    orbitalPeriodDays: 4332.59,
    eccentricity: 0.0489,
    inclinationDeg: 1.31,
    axialTiltDeg: 3.13,
    rotationHours: 9.93,
    meanSpeedKms: 13.07,
    diameterKm: 139820,
    moonsCount: 95,
    initialAngleRad: -2.25,
    accentHex: '#fb923c',
    summary: '5.20 AU · 11.9 yr · Great Red Spot & Galilean moons',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    category: 'Gas Giant',
    semiMajorAxisAU: 9.582,
    visualOrbitRadius: 38.8,
    visualRadius: 1.82,
    orbitalPeriodDays: 10759.22,
    eccentricity: 0.0565,
    inclinationDeg: 2.49,
    axialTiltDeg: 26.73,
    rotationHours: 10.7,
    meanSpeedKms: 9.68,
    diameterKm: 116460,
    moonsCount: 146,
    initialAngleRad: 0.52,
    accentHex: '#fcd34d',
    hasRings: true,
    ringInnerFactor: 1.32,
    ringOuterFactor: 2.42,
    summary: '9.58 AU · 29.5 yr · Cassini ice ring system',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    category: 'Ice Giant',
    semiMajorAxisAU: 19.201,
    visualOrbitRadius: 49.0,
    visualRadius: 1.24,
    orbitalPeriodDays: 30688.5,
    eccentricity: 0.0457,
    inclinationDeg: 0.77,
    axialTiltDeg: 97.77,
    rotationHours: -17.24,
    meanSpeedKms: 6.8,
    diameterKm: 50724,
    moonsCount: 28,
    initialAngleRad: -1.45,
    accentHex: '#67e8f9',
    hasRings: true,
    ringInnerFactor: 1.48,
    ringOuterFactor: 1.82,
    summary: '19.2 AU · 84 yr · 97.8° sideways axial tilt',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    category: 'Ice Giant',
    semiMajorAxisAU: 30.047,
    visualOrbitRadius: 58.6,
    visualRadius: 1.2,
    orbitalPeriodDays: 60182.0,
    eccentricity: 0.0113,
    inclinationDeg: 1.77,
    axialTiltDeg: 28.32,
    rotationHours: 16.11,
    meanSpeedKms: 5.43,
    diameterKm: 49244,
    moonsCount: 16,
    initialAngleRad: 2.58,
    accentHex: '#60a5fa',
    summary: '30.1 AU · 165 yr · Supersonic methane winds',
  },
];

export const DEFAULT_SOLAR_SYSTEM_PARAMS: SolarSystemParams = {
  timeScaleDaysPerSec: 18,
  planetScale: 1.0,
  showOrbits: true,
  showLabels: true,
  showAsteroidBelt: true,
  showComet: false,
  focusedBodyId: 'sun',
  paused: false,
};

export const SOLAR_SYSTEM_CAMERA_PRESETS: SolarSystemCameraPreset[] = [
  {
    id: 'overview',
    label: 'System Overview',
    position: [0, 92, 148],
    target: [0, -4.0, 0],
    focusBodyId: 'sun',
  },
  {
    id: 'inner',
    label: 'Inner Planets',
    position: [0, 14, 24],
    target: [0, -1.0, 0],
    focusBodyId: 'sun',
  },
  {
    id: 'topdown',
    label: 'Ecliptic Top-Down',
    position: [0.01, 175, 10.0],
    target: [0, -3.0, 0],
    focusBodyId: 'sun',
  },
  {
    id: 'saturn-view',
    label: 'Saturn & Rings',
    position: [0, 6, 12],
    target: [0, 0, 0],
    focusBodyId: 'saturn',
  },
  {
    id: 'earth-view',
    label: 'Earth & Moon',
    position: [0, 3.5, 6.5],
    target: [0, 0, 0],
    focusBodyId: 'earth',
  },
];

export function getSolarBodyById(id: PlanetId): CelestialBodySpec {
  return SOLAR_BODIES.find((b) => b.id === id) ?? SOLAR_BODIES[0];
}

/**
 * Solves Kepler's Equation M = E - e * sin(E) via Newton-Raphson iteration.
 */
export function solveKeplerEccentricAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  const e = Math.max(0, Math.min(0.95, eccentricity));
  // Normalize M to [-pi, pi]
  let M = ((meanAnomalyRad + Math.PI) % (Math.PI * 2));
  if (M < 0) M += Math.PI * 2;
  M -= Math.PI;

  let E = e < 0.8 ? M : Math.sign(M || 1) * Math.PI * 0.85;
  for (let i = 0; i < 8; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const delta = f / Math.max(1e-6, fp);
    E -= delta;
    if (Math.abs(delta) < 1e-7) break;
  }
  return E;
}

/**
 * Evaluates a planet's exact 3D Keplerian elliptical position at elapsed simulation time (days).
 */
export function computePlanetOrbitPosition(
  body: CelestialBodySpec,
  simDays: number
): OrbitalPosition3D {
  if (body.id === 'sun' || body.orbitalPeriodDays <= 0 || body.visualOrbitRadius <= 0) {
    return { x: 0, y: 0, z: 0, radiusAU: 0, trueAnomalyRad: 0 };
  }

  const meanAnomaly =
    body.initialAngleRad + (simDays / body.orbitalPeriodDays) * Math.PI * 2;
  const E = solveKeplerEccentricAnomaly(meanAnomaly, body.eccentricity);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const sqrtFactor = Math.sqrt(1 - body.eccentricity * body.eccentricity);

  // Orbital plane coordinates centered on the Sun (focus)
  const a = body.visualOrbitRadius;
  const xOrb = a * (cosE - body.eccentricity);
  const zOrb = a * sqrtFactor * sinE;

  // Apply orbital inclination around X axis
  const incRad = (body.inclinationDeg * Math.PI) / 180;
  const y = zOrb * Math.sin(incRad);
  const z = zOrb * Math.cos(incRad);

  const trueAnomalyRad = Math.atan2(sqrtFactor * sinE, cosE - body.eccentricity);
  const radiusAU = body.semiMajorAxisAU * (1 - body.eccentricity * cosE);

  return { x: xOrb, y, z, radiusAU, trueAnomalyRad };
}

/**
 * Evaluates a Halley-class comet on a dramatic inclined eccentric ellipse (e = 0.72)
 * swinging from the outer solar system right past perihelion inside Venus/Mercury's orbit.
 */
export function computeCometPosition(simDays: number): {
  x: number;
  y: number;
  z: number;
  distanceUnits: number;
  tailIntensity: number;
} {
  const periodDays = 920;
  const a = 31.0;
  const e = 0.74;
  const incRad = (24 * Math.PI) / 180;
  const argPeri = 0.85;

  const meanAnomaly = 0.28 + (simDays / periodDays) * Math.PI * 2;
  const E = solveKeplerEccentricAnomaly(meanAnomaly, e);
  const xOrb = a * (Math.cos(E) - e);
  const zOrb = a * Math.sqrt(1 - e * e) * Math.sin(E);

  // Rotate by argument of perihelion in XZ, then tilt by inclination
  const cosP = Math.cos(argPeri);
  const sinP = Math.sin(argPeri);
  const xr = xOrb * cosP - zOrb * sinP;
  const zr = xOrb * sinP + zOrb * cosP;

  const y = zr * Math.sin(incRad);
  const z = zr * Math.cos(incRad);
  const distanceUnits = Math.hypot(xr, y, z);

  // Outgassing tail surges dramatically near perihelion (distance ~8 units)
  const tailIntensity = Math.min(1, Math.max(0.15, Math.pow(16 / Math.max(6, distanceUnits), 1.4)));
  return { x: xr, y, z, distanceUnits, tailIntensity };
}
