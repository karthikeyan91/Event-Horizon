export interface MilkyWayParams {
  /** Number of primary logarithmic spiral arms (2 - 6; Milky Way has 4 major arms) */
  armCount: number;
  /** Spiral pitch winding tightness (0.20 - 0.55) */
  spiralTightness: number;
  /** Central galactic bar elongation strength (0.0 - 1.0) */
  barStrength: number;
  /** Core bulge & Sgr A* luminosity multiplier (0.4 - 2.0) */
  coreBrightness: number;
  /** Interstellar H-II nebulae & gas cloud visibility (0.0 - 1.8) */
  nebulaIntensity: number;
  /** Dark interstellar dust lane opacity (0.0 - 1.5) */
  dustIntensity: number;
  /** Galactic rotation speed multiplier (0.0 - 3.0) */
  rotationSpeed: number;
  /** Visual overlays */
  showSolarMarker: boolean;
  showArmGuides: boolean;
  showNebulae: boolean;
  showDustLanes: boolean;
  showGlobularHalo: boolean;
  showLabels: boolean;
  paused: boolean;
  /** Toggle Milky Way + Andromeda (M31) long-range gravitational merger */
  andromedaMerger: boolean;
  /** Initial separation in world units (48 - 112) */
  mergerInitialSeparation: number;
  /** Merger simulation speed multiplier (0.25 - 2.5) */
  mergerSpeed: number;
}

export interface MilkyWayMetrics {
  diameterKly: number;
  barLengthKly: number;
  sunDistanceKly: number;
  sunOrbitalSpeedKms: number;
  galacticYearMyr: number;
  sgrAMassMillionSolar: number;
  estimatedStarsBillion: number;
}

export interface MilkyWayPreset {
  id: string;
  name: string;
  subtitle: string;
  params: Partial<MilkyWayParams>;
}

export interface MilkyWayCameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface GalacticLandmark {
  id: string;
  label: string;
  detail: string;
  position: [number, number, number];
  accent: 'gold' | 'cyan' | 'rose' | 'slate';
}

export interface GeneratedMilkyWayBuffers {
  starPositions: Float32Array;
  starColors: Float32Array;
  starSizes: Float32Array;
  starRadii: Float32Array;
  starCount: number;

  nebulaPositions: Float32Array;
  nebulaColors: Float32Array;
  nebulaSizes: Float32Array;
  nebulaAlphas: Float32Array;
  nebulaCount: number;

  dustPositions: Float32Array;
  dustColors: Float32Array;
  dustSizes: Float32Array;
  dustAlphas: Float32Array;
  dustCount: number;

  haloPositions: Float32Array;
  haloColors: Float32Array;
  haloSizes: Float32Array;
  haloCount: number;
}

/** 1 world unit = 2.0 kly -> galaxy radius 26.4 units = 52.8 kly (105.7 kly diameter) */
export const KLY_PER_WORLD_UNIT = 2.0;
export const GALAXY_RADIUS_UNITS = 26.4;
export const GALACTIC_BAR_ANGLE_RAD = (28 * Math.PI) / 180;
export const SUN_RADIUS_UNITS = 26.6 / KLY_PER_WORLD_UNIT; // 13.3 units = 26.6 kly
export const SUN_ANGLE_RAD = -Math.PI * 0.48; // Nestled on inner edge of Orion-Cygnus Spur

export const DEFAULT_MILKY_WAY_PARAMS: MilkyWayParams = {
  armCount: 4,
  spiralTightness: 0.34,
  barStrength: 0.82,
  coreBrightness: 1.15,
  nebulaIntensity: 1.1,
  dustIntensity: 1.0,
  rotationSpeed: 1.0,
  showSolarMarker: true,
  showArmGuides: false,
  showNebulae: true,
  showDustLanes: true,
  showGlobularHalo: true,
  showLabels: true,
  paused: false,
  andromedaMerger: false,
  mergerInitialSeparation: 76,
  mergerSpeed: 1.0,
};

export const MILKY_WAY_PRESETS: MilkyWayPreset[] = [
  {
    id: 'milkyway',
    name: 'Milky Way (SBbc)',
    subtitle: '4 barred arms · Orion Spur · 105.7 kly',
    params: {
      armCount: 4,
      spiralTightness: 0.34,
      barStrength: 0.82,
      coreBrightness: 1.15,
      nebulaIntensity: 1.1,
      dustIntensity: 1.0,
    },
  },
  {
    id: 'grand-design',
    name: 'Grand Design',
    subtitle: '2 sweeping arms · High H-II nurseries',
    params: {
      armCount: 2,
      spiralTightness: 0.42,
      barStrength: 0.45,
      coreBrightness: 1.05,
      nebulaIntensity: 1.45,
      dustIntensity: 1.15,
    },
  },
  {
    id: 'active-bar',
    name: 'Luminous Bar Core',
    subtitle: 'Pronounced central bar · Sgr A* glow',
    params: {
      armCount: 4,
      spiralTightness: 0.30,
      barStrength: 1.0,
      coreBrightness: 1.6,
      nebulaIntensity: 1.0,
      dustIntensity: 0.85,
    },
  },
  {
    id: 'deep-dust',
    name: 'Deep Dust Rift',
    subtitle: 'Rich dark molecular clouds · Edge contrast',
    params: {
      armCount: 4,
      spiralTightness: 0.36,
      barStrength: 0.78,
      coreBrightness: 1.25,
      nebulaIntensity: 0.95,
      dustIntensity: 1.45,
    },
  },
];

export const MILKY_WAY_CAMERA_PRESETS: MilkyWayCameraPreset[] = [
  {
    id: 'overview',
    label: 'Galactic Overview',
    position: [0, 32, 37],
    target: [0, -2.4, 0],
  },
  {
    id: 'topdown',
    label: 'Top-Down Plan',
    position: [0.01, 60, 4.0],
    target: [0, -1.8, 0],
  },
  {
    id: 'edgeon',
    label: 'Edge-On Disk',
    position: [0, 2.0, 50],
    target: [0, -1.2, 0],
  },
  {
    id: 'solar',
    label: 'Solar System',
    position: [
      Math.cos(SUN_ANGLE_RAD) * SUN_RADIUS_UNITS + 5.5,
      6.8,
      Math.sin(SUN_ANGLE_RAD) * SUN_RADIUS_UNITS + 11.5,
    ],
    target: [
      Math.cos(SUN_ANGLE_RAD) * SUN_RADIUS_UNITS,
      0,
      Math.sin(SUN_ANGLE_RAD) * SUN_RADIUS_UNITS,
    ],
  },
  {
    id: 'core',
    label: 'Sgr A* Core',
    position: [5.5, 4.2, 13.5],
    target: [0, 0, 0],
  },
  {
    id: 'merger-wide',
    label: 'Local Group Wide',
    position: [0, 56, 92],
    target: [0, -3.5, 0],
  },
];

export function getSolarSystemPosition(): [number, number, number] {
  return [
    Math.cos(SUN_ANGLE_RAD) * SUN_RADIUS_UNITS,
    0.08,
    Math.sin(SUN_ANGLE_RAD) * SUN_RADIUS_UNITS,
  ];
}

export function getGalacticLandmarks(): GalacticLandmark[] {
  const sun = getSolarSystemPosition();
  return [
    {
      id: 'sgra',
      label: 'Sgr A* Core',
      detail: '4.3M M☉ SMBH',
      position: [0, 0.3, 0],
      accent: 'gold',
    },
    {
      id: 'solar',
      label: 'Solar System',
      detail: 'Orion Spur · 26.6 kly',
      position: sun,
      accent: 'cyan',
    },
    {
      id: 'perseus',
      label: 'Perseus Arm',
      detail: 'Outer major arm',
      position: [Math.cos(-2.1) * 18.2, 0, Math.sin(-2.1) * 18.2],
      accent: 'slate',
    },
    {
      id: 'scutum',
      label: 'Scutum–Centaurus',
      detail: 'Primary bar arm',
      position: [Math.cos(0.95) * 14.8, 0, Math.sin(0.95) * 14.8],
      accent: 'rose',
    },
  ];
}

export function computeMilkyWayMetrics(
  params: Pick<MilkyWayParams, 'barStrength' | 'rotationSpeed'>
): MilkyWayMetrics {
  const barLengthKly = 18.0 + params.barStrength * 11.0; // ~27 kly at default 0.82
  const sunDistanceKly = SUN_RADIUS_UNITS * KLY_PER_WORLD_UNIT;
  const sunOrbitalSpeedKms = 230.0;
  // T = 2*pi*R / v (with 1 kly ≈ 9.461e15 km, 1 Myr ≈ 3.156e13 s -> ~230 Myr)
  const galacticYearMyr = Math.round(
    (2 * Math.PI * sunDistanceKly * 9.4607e15) / (sunOrbitalSpeedKms * 3.15576e13)
  );
  return {
    diameterKly: Number((GALAXY_RADIUS_UNITS * 2 * KLY_PER_WORLD_UNIT).toFixed(1)),
    barLengthKly: Number(barLengthKly.toFixed(1)),
    sunDistanceKly: Number(sunDistanceKly.toFixed(1)),
    sunOrbitalSpeedKms,
    galacticYearMyr,
    sgrAMassMillionSolar: 4.3,
    estimatedStarsBillion: 200,
  };
}

/**
 * Physically motivated flat Milky Way rotation curve v(r) in km/s
 * combining central bulge solid-body rise + dark matter halo plateau (~230 km/s).
 */
export function milkyWayRotationVelocityKms(radiusKly: number): number {
  const r = Math.max(0, radiusKly);
  if (r < 1e-4) return 0;
  const vMax = 232.0;
  const rCore = 4.2; // kly turnover scale
  return vMax * Math.tanh(r / rCore);
}

/**
 * Deterministic mulberry32 PRNG for reproducible galaxy star/nebula distributions.
 */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianRng(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Evaluates a point along a Milky Way logarithmic spiral arm starting smoothly
 * from the end of the central galactic bar.
 */
export function evaluateSpiralArmPoint(
  armIndex: number,
  armCount: number,
  t: number,
  spiralTightness: number,
  barStrength: number
): [number, number] {
  const clampedT = Math.max(0, Math.min(1, t));
  const barHalfLen = 3.2 + barStrength * 3.8; // up to ~7.0 units (~14 kly half-length)
  // Major arms (0, 1) anchor at opposite ends of the bar; minor arms anchor at bar shoulders
  const baseAngle =
    GALACTIC_BAR_ANGLE_RAD + (armIndex / Math.max(1, armCount)) * Math.PI * 2;
  const r = barHalfLen * 0.72 + clampedT * (GALAXY_RADIUS_UNITS - barHalfLen * 0.72);
  // Logarithmic spiral twist: theta = baseAngle + k * ln(r / r0)
  const k = 1.65 + spiralTightness * 7.8;
  const twist = k * Math.log(Math.max(1.0, r / (barHalfLen * 0.72)));
  const theta = baseAngle + twist;
  return [Math.cos(theta) * r, Math.sin(theta) * r];
}

/**
 * Generates deterministic 3D Milky Way star, H-II nebula, dark dust lane, and globular halo
 * attribute buffers for GPU rendering.
 */
export function generateMilkyWayData(
  params: Pick<MilkyWayParams, 'armCount' | 'spiralTightness' | 'barStrength'>,
  counts = {
    stars: 34000,
    nebulae: 2400,
    dust: 1200,
    halo: 1800,
  }
): GeneratedMilkyWayBuffers {
  const rng = createRng(20261124);
  const armCount = Math.max(2, Math.min(6, Math.round(params.armCount)));
  const tightness = Math.max(0.18, Math.min(0.6, params.spiralTightness));
  const barStrength = Math.max(0, Math.min(1, params.barStrength));

  const barHalfLen = 2.6 + barStrength * 4.4;
  const cosBar = Math.cos(GALACTIC_BAR_ANGLE_RAD);
  const sinBar = Math.sin(GALACTIC_BAR_ANGLE_RAD);

  const starPositions = new Float32Array(counts.stars * 3);
  const starColors = new Float32Array(counts.stars * 3);
  const starSizes = new Float32Array(counts.stars);
  const starRadii = new Float32Array(counts.stars);

  // Allocate stellar populations: 18% central bulge/bar, 64% spiral arms + Orion spur, 18% thin exponential disk
  const bulgeCount = Math.floor(counts.stars * 0.20);
  const armStarsEnd = Math.floor(counts.stars * 0.84);

  for (let i = 0; i < counts.stars; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let rColor = 1;
    let gColor = 1;
    let bColor = 1;
    let size = 1.5;

    if (i < bulgeCount) {
      // Prolate galactic bar + dense golden-white central bulge
      const isBar = rng() < 0.45 + 0.4 * barStrength;
      if (isBar) {
        const along = gaussianRng(rng) * (barHalfLen * 0.56);
        const across = gaussianRng(rng) * (1.25 + (1 - barStrength) * 1.15);
        const clampedAlong = Math.max(-barHalfLen * 1.15, Math.min(barHalfLen * 1.15, along));
        x = clampedAlong * cosBar - across * sinBar;
        z = clampedAlong * sinBar + across * cosBar;
        const rLocal = Math.hypot(x, z);
        y = gaussianRng(rng) * (0.95 * Math.exp(-rLocal * 0.12) + 0.25);
      } else {
        // Spheroidal galactic bulge around Sgr A*
        const u = Math.pow(rng(), 1.9);
        const rBulge = u * 5.6;
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        x = rBulge * Math.sin(phi) * Math.cos(theta);
        z = rBulge * Math.sin(phi) * Math.sin(theta);
        y = rBulge * Math.cos(phi) * 0.46;
      }

      const distCore = Math.hypot(x, z);
      const coreWarmth = Math.exp(-distCore * 0.28);
      // Warm cream-white core -> rich amber-gold outer bulge
      rColor = 1.0;
      gColor = 0.72 + 0.24 * coreWarmth + (rng() - 0.5) * 0.08;
      bColor = 0.42 + 0.48 * coreWarmth + (rng() - 0.5) * 0.08;
      size = 1.3 + Math.pow(rng(), 2.2) * 3.1 + coreWarmth * 1.1;
    } else if (i < armStarsEnd) {
      // Spiral arm stars (+ 6% dedicated to the Orion-Cygnus Local Spur!)
      const isOrionSpur = rng() < 0.065;
      if (isOrionSpur) {
        const spurT = rng();
        const spurAngle = SUN_ANGLE_RAD - 0.32 + spurT * 0.68;
        const spurR = SUN_RADIUS_UNITS * (0.86 + spurT * 0.26);
        const spread = 0.95;
        x = Math.cos(spurAngle) * spurR + gaussianRng(rng) * spread;
        z = Math.sin(spurAngle) * spurR + gaussianRng(rng) * spread;
        y = gaussianRng(rng) * 0.38;
      } else {
        const armIndex = i % armCount;
        // Denser inner/mid arms with crisp luminous spiral spine + softer feathered wings
        const t = Math.pow(rng(), 0.86);
        const [ax, az] = evaluateSpiralArmPoint(
          armIndex,
          armCount,
          t,
          tightness,
          barStrength
        );
        const rArm = Math.hypot(ax, az);
        const isSpine = rng() < 0.58;
        const armSpread = isSpine ? 0.34 + t * 1.15 : 0.72 + t * 2.15;
        const jitterAngle = rng() * Math.PI * 2;
        const jitterMag = Math.abs(gaussianRng(rng)) * armSpread;
        x = ax + Math.cos(jitterAngle) * jitterMag;
        z = az + Math.sin(jitterAngle) * jitterMag;

        // Thin vertical scale height (thickens slightly toward core and flared outer edge)
        const scaleHeight = 0.24 + 0.34 * Math.exp(-rArm * 0.14) + 0.12 * t;
        y = gaussianRng(rng) * scaleHeight;
      }

      const dist = Math.hypot(x, z);
      const radialNorm = Math.min(1, dist / GALAXY_RADIUS_UNITS);

      // Spectral classes along spiral arms: luminous blue-white O/B, white A/F, warm G/K
      const spec = rng();
      if (spec < 0.36) {
        // Hot blue-white O/B supergiants
        rColor = 0.62 + 0.22 * rng();
        gColor = 0.78 + 0.16 * rng();
        bColor = 1.0;
        size = 1.5 + Math.pow(rng(), 2.4) * 3.8;
      } else if (spec < 0.68) {
        // Pure crisp white / pale ice A/F stars
        rColor = 0.92 + 0.08 * rng();
        gColor = 0.94 + 0.06 * rng();
        bColor = 1.0;
        size = 1.2 + Math.pow(rng(), 2.2) * 2.6;
      } else if (spec < 0.91) {
        // Warm yellow-amber G/K stars (warmer closer to bar)
        rColor = 1.0;
        gColor = 0.78 + 0.14 * (1 - radialNorm);
        bColor = 0.50 + 0.18 * rng();
        size = 1.15 + Math.pow(rng(), 2.4) * 2.3;
      } else {
        // Luminous H-II rose-magenta young knots embedded in arms
        rColor = 1.0;
        gColor = 0.38 + 0.18 * rng();
        bColor = 0.68 + 0.22 * rng();
        size = 1.8 + Math.pow(rng(), 2.0) * 3.0;
      }
    } else {
      // Smooth inter-arm exponential stellar disk
      const rDisk = Math.pow(rng(), 0.72) * GALAXY_RADIUS_UNITS * 1.05;
      const theta = rng() * Math.PI * 2;
      x = Math.cos(theta) * rDisk;
      z = Math.sin(theta) * rDisk;
      y = gaussianRng(rng) * (0.45 + 0.55 * Math.exp(-rDisk * 0.14));

      const radialNorm = Math.min(1, rDisk / GALAXY_RADIUS_UNITS);
      rColor = 0.85 - 0.18 * radialNorm;
      gColor = 0.78 - 0.04 * radialNorm;
      bColor = 0.68 + 0.25 * radialNorm;
      size = 0.95 + Math.pow(rng(), 2.5) * 1.9;
    }

    starPositions[i * 3] = x;
    starPositions[i * 3 + 1] = y;
    starPositions[i * 3 + 2] = z;

    starColors[i * 3] = Math.min(1, Math.max(0.1, rColor));
    starColors[i * 3 + 1] = Math.min(1, Math.max(0.1, gColor));
    starColors[i * 3 + 2] = Math.min(1, Math.max(0.1, bColor));

    starSizes[i] = size;
    starRadii[i] = Math.hypot(x, z);
  }

  // Volumetric soft nebular gas & spiral-arm glow clouds (gives rich Hubble-like luminosity)
  const nebulaPositions = new Float32Array(counts.nebulae * 3);
  const nebulaColors = new Float32Array(counts.nebulae * 3);
  const nebulaSizes = new Float32Array(counts.nebulae);
  const nebulaAlphas = new Float32Array(counts.nebulae);

  const coreNebulaCount = Math.floor(counts.nebulae * 0.22);
  for (let i = 0; i < counts.nebulae; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let rC = 1;
    let gC = 0.8;
    let bC = 0.6;
    let sz = 28;
    let alpha = 0.12;

    if (i < coreNebulaCount) {
      // Glowing warm amber-gold elongated galactic bar & bulge haze
      const along = gaussianRng(rng) * (barHalfLen * 0.62);
      const across = gaussianRng(rng) * (1.35 + (1 - barStrength) * 1.15);
      const clampedAlong = Math.max(-barHalfLen * 1.15, Math.min(barHalfLen * 1.15, along));
      x = clampedAlong * cosBar - across * sinBar;
      z = clampedAlong * sinBar + across * cosBar;
      y = gaussianRng(rng) * 0.68;
      const dist = Math.hypot(x, z);
      const warmth = Math.exp(-dist * 0.22);
      rC = 1.0;
      gC = 0.68 + 0.24 * warmth;
      bC = 0.34 + 0.40 * warmth;
      sz = 26 + rng() * 28 + warmth * 14;
      alpha = 0.055 + warmth * 0.065;
    } else {
      const armIndex = i % armCount;
      const t = Math.pow(rng(), 0.90);
      const [ax, az] = evaluateSpiralArmPoint(
        armIndex,
        armCount,
        t,
        tightness,
        barStrength
      );
      const spread = 0.48 + t * 1.65;
      x = ax + gaussianRng(rng) * spread;
      z = az + gaussianRng(rng) * spread;
      y = gaussianRng(rng) * 0.26;

      // 26% vibrant rose-magenta H-II star-forming nurseries, 74% luminous blue-white spiral starlight clouds
      if (rng() < 0.26) {
        rC = 1.0;
        gC = 0.32 + 0.22 * rng();
        bC = 0.66 + 0.24 * rng();
        sz = 16 + rng() * 22;
        alpha = 0.095 + rng() * 0.075;
      } else {
        rC = 0.42 + 0.26 * (1 - t);
        gC = 0.64 + 0.18 * rng();
        bC = 1.0;
        sz = 26 + rng() * 34;
        alpha = 0.075 + (1 - t) * 0.055;
      }
    }

    nebulaPositions[i * 3] = x;
    nebulaPositions[i * 3 + 1] = y;
    nebulaPositions[i * 3 + 2] = z;
    nebulaColors[i * 3] = rC;
    nebulaColors[i * 3 + 1] = gC;
    nebulaColors[i * 3 + 2] = bC;
    nebulaSizes[i] = sz;
    nebulaAlphas[i] = alpha;
  }

  // Dark interstellar molecular dust lanes hugging inner spiral arm ridges & galactic midplane
  const dustPositions = new Float32Array(counts.dust * 3);
  const dustColors = new Float32Array(counts.dust * 3);
  const dustSizes = new Float32Array(counts.dust);
  const dustAlphas = new Float32Array(counts.dust);

  for (let i = 0; i < counts.dust; i++) {
    const armIndex = i % armCount;
    const t = Math.pow(rng(), 0.85) * 0.94;
    const [ax, az] = evaluateSpiralArmPoint(
      armIndex,
      armCount,
      t,
      tightness,
      barStrength
    );
    // Offset slightly inward toward the concave shock edge of each spiral arm
    const rArm = Math.max(0.5, Math.hypot(ax, az));
    const inward = 0.88;
    const spread = 0.36 + t * 1.05;
    dustPositions[i * 3] = ax * inward + gaussianRng(rng) * spread;
    dustPositions[i * 3 + 1] = gaussianRng(rng) * 0.16;
    dustPositions[i * 3 + 2] = az * inward + gaussianRng(rng) * spread;

    // Deep obsidian-umber dust tone
    dustColors[i * 3] = 0.032 + 0.022 * rng();
    dustColors[i * 3 + 1] = 0.020 + 0.014 * rng();
    dustColors[i * 3 + 2] = 0.024 + 0.016 * rng();

    dustSizes[i] = 20 + rng() * 24 + (rArm / GALAXY_RADIUS_UNITS) * 10;
    dustAlphas[i] = 0.34 + rng() * 0.26;
  }

  // Spherical globular cluster & ancient metal-poor stellar halo
  const haloPositions = new Float32Array(counts.halo * 3);
  const haloColors = new Float32Array(counts.halo * 3);
  const haloSizes = new Float32Array(counts.halo);

  for (let i = 0; i < counts.halo; i++) {
    const rHalo = 4.0 + Math.pow(rng(), 0.85) * (GALAXY_RADIUS_UNITS * 1.28);
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    haloPositions[i * 3] = rHalo * Math.sin(phi) * Math.cos(theta);
    haloPositions[i * 3 + 1] = rHalo * Math.cos(phi) * 0.65;
    haloPositions[i * 3 + 2] = rHalo * Math.sin(phi) * Math.sin(theta);

    const isGlobular = i < 140;
    if (isGlobular) {
      // Bright compact warm globular clusters orbiting the galactic halo
      haloColors[i * 3] = 1.0;
      haloColors[i * 3 + 1] = 0.86;
      haloColors[i * 3 + 2] = 0.64;
      haloSizes[i] = 3.2 + rng() * 2.8;
    } else {
      haloColors[i * 3] = 0.72 + 0.22 * rng();
      haloColors[i * 3 + 1] = 0.78 + 0.16 * rng();
      haloColors[i * 3 + 2] = 0.88 + 0.12 * rng();
      haloSizes[i] = 0.9 + rng() * 1.4;
    }
  }

  return {
    starPositions,
    starColors,
    starSizes,
    starRadii,
    starCount: counts.stars,
    nebulaPositions,
    nebulaColors,
    nebulaSizes,
    nebulaAlphas,
    nebulaCount: counts.nebulae,
    dustPositions,
    dustColors,
    dustSizes,
    dustAlphas,
    dustCount: counts.dust,
    haloPositions,
    haloColors,
    haloSizes,
    haloCount: counts.halo,
  };
}
