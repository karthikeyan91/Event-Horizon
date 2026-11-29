export type PlanetLodTier = 'low' | 'medium' | 'high';

export interface PlanetLodSpec {
  tier: PlanetLodTier;
  planetTexW: number;
  planetTexH: number;
  earthTexW: number;
  earthTexH: number;
  moonTexW: number;
  moonTexH: number;
  ringTexW: number;
  ringTexH: number;
  sphereWidthSegs: number;
  sphereHeightSegs: number;
  moonWidthSegs: number;
  moonHeightSegs: number;
  ringSegs: number;
  pixelated: boolean;
}

export const PLANET_LOD_SPECS: Record<PlanetLodTier, PlanetLodSpec> = {
  low: {
    tier: 'low',
    planetTexW: 48,
    planetTexH: 24,
    earthTexW: 64,
    earthTexH: 32,
    moonTexW: 32,
    moonTexH: 16,
    ringTexW: 64,
    ringTexH: 4,
    sphereWidthSegs: 14,
    sphereHeightSegs: 10,
    moonWidthSegs: 10,
    moonHeightSegs: 8,
    ringSegs: 32,
    pixelated: true,
  },
  medium: {
    tier: 'medium',
    planetTexW: 256,
    planetTexH: 128,
    earthTexW: 256,
    earthTexH: 128,
    moonTexW: 192,
    moonTexH: 96,
    ringTexW: 256,
    ringTexH: 8,
    sphereWidthSegs: 32,
    sphereHeightSegs: 24,
    moonWidthSegs: 24,
    moonHeightSegs: 20,
    ringSegs: 64,
    pixelated: false,
  },
  high: {
    tier: 'high',
    planetTexW: 1024,
    planetTexH: 512,
    earthTexW: 768,
    earthTexH: 384,
    moonTexW: 512,
    moonTexH: 256,
    ringTexW: 512,
    ringTexH: 16,
    sphereWidthSegs: 64,
    sphereHeightSegs: 48,
    moonWidthSegs: 48,
    moonHeightSegs: 40,
    ringSegs: 96,
    pixelated: false,
  },
};

export const LOD_HIGH_ENTER_RATIO = 15.0;
export const LOD_HIGH_EXIT_RATIO = 19.5;
export const LOD_MEDIUM_ENTER_RATIO = 36.0;
export const LOD_MEDIUM_EXIT_RATIO = 44.0;

export interface LodQueryInput {
  /** Euclidean distance from camera to planet center in scene units */
  distance: number;
  /** Planet visual radius multiplied by planetScale */
  effectiveRadius: number;
  /** Currently active LOD tier for hysteresis stability */
  currentTier: PlanetLodTier;
  /** True while camera is actively flying in to focus on this planet */
  prioritizeHigh?: boolean;
}

/**
 * Pure game-engine distance-based Level-of-Detail (LOD) selector with hysteresis.
 * Uses camera-distance / planet-radius ratio so small inner planets (Mercury/Earth)
 * and large outer giants (Jupiter/Saturn) upgrade at the same apparent screen size.
 */
export function computePlanetLodTier(input: LodQueryInput): PlanetLodTier {
  if (input.prioritizeHigh) {
    return 'high';
  }

  const safeRadius = Math.max(0.05, input.effectiveRadius);
  const ratio = Math.max(0, input.distance) / safeRadius;

  if (input.currentTier === 'high') {
    if (ratio <= LOD_HIGH_EXIT_RATIO) return 'high';
    if (ratio <= LOD_MEDIUM_EXIT_RATIO) return 'medium';
    return 'low';
  }

  if (input.currentTier === 'medium') {
    if (ratio <= LOD_HIGH_ENTER_RATIO) return 'high';
    if (ratio <= LOD_MEDIUM_EXIT_RATIO) return 'medium';
    return 'low';
  }

  // currentTier === 'low'
  if (ratio <= LOD_HIGH_ENTER_RATIO) return 'high';
  if (ratio <= LOD_MEDIUM_ENTER_RATIO) return 'medium';
  return 'low';
}

export function lodTierRank(tier: PlanetLodTier): number {
  return tier === 'high' ? 2 : tier === 'medium' ? 1 : 0;
}
