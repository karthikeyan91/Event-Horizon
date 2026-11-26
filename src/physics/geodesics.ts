import {
  BlackHoleParams,
  computeBlackHoleMetrics,
  gravitationalRedshiftFactor,
} from './blackHolePhysics';
import type { BinaryMergerState } from './binaryMerger';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PhotonFate =
  | 'captured'
  | 'orbited-captured'
  | 'orbited-escaped'
  | 'deflected';

export interface PhotonSample {
  position: Vec3;
  radius: number;
  redshift: number;
}

export interface PhotonTrajectory {
  id: number;
  origin: Vec3;
  initialDirection: Vec3;
  impactParameter: number;
  impactParameterInRs: number;
  samples: PhotonSample[];
  fate: PhotonFate;
  closestApproach: number;
  closestApproachInRs: number;
  deflectionDeg: number;
  windingRad: number;
  totalLength: number;
}

export interface TraceOptions {
  maxSteps?: number;
  escapeRadius?: number;
  baseStep?: number;
  binaryState?: BinaryMergerState | null;
}

export interface EmitterRay {
  origin: Vec3;
  direction: Vec3;
  impactParameter: number;
  impactParameterInRs: number;
}

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function vScale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function vDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vLenSq(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

function vLen(v: Vec3): number {
  return Math.sqrt(vLenSq(v));
}

export function vNormalize(v: Vec3): Vec3 {
  const len = vLen(v);
  if (len < 1e-12) return { x: 1, y: 0, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Exact General Relativity Schwarzschild null geodesic spatial acceleration:
 *   d²r / dλ² = - (3/2) * r_s * L * (|r × v|² / r^5) * r
 * Plus subtle Kerr frame-dragging gravitomagnetic swirl proportional to spin a/M
 * along the equatorial plane (J = spin * M^2 * y_hat).
 */
export function geodesicAcceleration(
  pos: Vec3,
  vel: Vec3,
  rs: number,
  spin: number,
  lensingStrength: number
): Vec3 {
  const r2 = vLenSq(pos);
  const r = Math.sqrt(r2);
  if (r < 1e-5) return { x: 0, y: 0, z: 0 };

  const h = vCross(pos, vel);
  const h2 = vLenSq(h);
  const r5 = r2 * r2 * r;
  const coeff = (-1.5 * rs * lensingStrength * h2) / r5;

  let ax = pos.x * coeff;
  let ay = pos.y * coeff;
  let az = pos.z * coeff;

  // Frame-dragging gravitomagnetic deflection for Kerr spin (spin axis = +Y)
  if (spin > 0.001) {
    const M = 0.5 * rs;
    const J = spin * M * M;
    // Gravitomagnetic dipole field B_g ~ (3 (J·r) r / r^5 - J / r^3)
    const r3 = r2 * r;
    const jDotR = J * pos.y;
    const bgx = (3 * jDotR * pos.x) / r5;
    const bgy = (3 * jDotR * pos.y) / r5 - J / r3;
    const bgz = (3 * jDotR * pos.z) / r5;

    // Frame-dragging acceleration a_fd = 2 * (v × B_g) * lensingStrength
    const scaleFd = 1.6 * lensingStrength;
    ax += scaleFd * (vel.y * bgz - vel.z * bgy);
    ay += scaleFd * (vel.z * bgx - vel.x * bgz);
    az += scaleFd * (vel.x * bgy - vel.y * bgx);
  }

  return { x: ax, y: ay, z: az };
}

let nextTrajectoryId = 1;

function binaryGeodesicAcceleration(
  pos: Vec3,
  vel: Vec3,
  binary: BinaryMergerState,
  spin: number,
  lensingStrength: number
): Vec3 {
  const d1: Vec3 = {
    x: pos.x - binary.bh1Pos.x,
    y: pos.y - binary.bh1Pos.y,
    z: pos.z - binary.bh1Pos.z,
  };
  const a1 = geodesicAcceleration(d1, vel, binary.rs1, spin, lensingStrength);
  if (binary.rs2 <= 0.01) return a1;

  const d2: Vec3 = {
    x: pos.x - binary.bh2Pos.x,
    y: pos.y - binary.bh2Pos.y,
    z: pos.z - binary.bh2Pos.z,
  };
  const a2 = geodesicAcceleration(d2, vel, binary.rs2, spin, lensingStrength);
  return {
    x: a1.x + a2.x,
    y: a1.y + a2.y,
    z: a1.z + a2.z,
  };
}

function binaryHorizonPotential(pos: Vec3, binary: BinaryMergerState): {
  captured: boolean;
  minDistAboveHorizon: number;
} {
  const d1 = vLen({
    x: pos.x - binary.bh1Pos.x,
    y: pos.y - binary.bh1Pos.y,
    z: pos.z - binary.bh1Pos.z,
  });
  const h1 = Math.max(0.15, binary.horizon1 * 1.02);
  let pot = Math.pow(h1 / Math.max(0.01, d1), 3);
  let minAbove = Math.max(0.03, d1 - h1);

  if (binary.horizon2 > 0.02) {
    const d2 = vLen({
      x: pos.x - binary.bh2Pos.x,
      y: pos.y - binary.bh2Pos.y,
      z: pos.z - binary.bh2Pos.z,
    });
    const h2 = Math.max(0.12, binary.horizon2 * 1.02);
    pot += Math.pow(h2 / Math.max(0.01, d2), 3);
    minAbove = Math.min(minAbove, Math.max(0.03, d2 - h2));
  }

  return { captured: pot >= 1.0, minDistAboveHorizon: minAbove };
}

/**
 * Integrates a photon trajectory using 4th-order Runge-Kutta (RK4) with adaptive
 * affine step sizing near the photon sphere and event horizon.
 */
export function tracePhotonGeodesic(
  origin: Vec3,
  direction: Vec3,
  params: Pick<BlackHoleParams, 'mass' | 'spin' | 'lensingStrength'>,
  options: TraceOptions = {}
): PhotonTrajectory {
  const metrics = computeBlackHoleMetrics(params);
  const rs = metrics.schwarzschildRadius;
  const horizonCutoff = Math.max(rs * 0.99, metrics.eventHorizonRadius * 1.02);
  const binary = options.binaryState ?? null;

  const dir = vNormalize(direction);
  const initPos: Vec3 = { ...origin };
  const hInit = vCross(initPos, dir);
  const impactParameter = vLen(hInit);

  const startRadius = vLen(initPos);
  const escapeRadius = options.escapeRadius ?? Math.max(startRadius * 1.45, rs * 22);
  const maxSteps = options.maxSteps ?? 480;
  const baseStep = options.baseStep ?? Math.max(0.08, rs * 0.14);

  let pos: Vec3 = { ...initPos };
  let vel: Vec3 = { ...dir };

  const samples: PhotonSample[] = [
    {
      position: { ...pos },
      radius: startRadius,
      redshift: gravitationalRedshiftFactor(startRadius, rs),
    },
  ];

  let closestApproach = startRadius;
  let totalLength = 0;
  let windingRad = 0;
  let captured = false;

  const evalAcc = (p: Vec3, v: Vec3): Vec3 =>
    binary
      ? binaryGeodesicAcceleration(p, v, binary, params.spin, params.lensingStrength)
      : geodesicAcceleration(p, v, rs, params.spin, params.lensingStrength);

  for (let step = 0; step < maxSteps; step++) {
    const r = vLen(pos);
    let distAboveHorizon: number;

    if (binary) {
      const check = binaryHorizonPotential(pos, binary);
      if (check.captured) {
        captured = true;
        break;
      }
      distAboveHorizon = check.minDistAboveHorizon;
    } else {
      if (r <= horizonCutoff) {
        captured = true;
        break;
      }
      distAboveHorizon = Math.max(0.03, r - rs);
    }

    if (step > 12 && r > escapeRadius && vDot(pos, vel) > 0) {
      break;
    }

    // Adaptive step size: tiny near horizon/photon sphere, wider in far field
    const dt = Math.min(baseStep * 2.2, Math.max(0.025 * rs, distAboveHorizon * 0.085));

    // RK4 integration
    const k1v = evalAcc(pos, vel);
    const k1p = vel;

    const p2 = vAdd(pos, vScale(k1p, 0.5 * dt));
    const v2 = vAdd(vel, vScale(k1v, 0.5 * dt));
    const k2v = evalAcc(p2, v2);
    const k2p = v2;

    const p3 = vAdd(pos, vScale(k2p, 0.5 * dt));
    const v3 = vAdd(vel, vScale(k2v, 0.5 * dt));
    const k3v = evalAcc(p3, v3);
    const k3p = v3;

    const p4 = vAdd(pos, vScale(k3p, dt));
    const v4 = vAdd(vel, vScale(k3v, dt));
    const k4v = evalAcc(p4, v4);
    const k4p = v4;

    const nextPos: Vec3 = {
      x: pos.x + (dt / 6) * (k1p.x + 2 * k2p.x + 2 * k3p.x + k4p.x),
      y: pos.y + (dt / 6) * (k1p.y + 2 * k2p.y + 2 * k3p.y + k4p.y),
      z: pos.z + (dt / 6) * (k1p.z + 2 * k2p.z + 2 * k3p.z + k4p.z),
    };
    const nextVel: Vec3 = {
      x: vel.x + (dt / 6) * (k1v.x + 2 * k2v.x + 2 * k3v.x + k4v.x),
      y: vel.y + (dt / 6) * (k1v.y + 2 * k2v.y + 2 * k3v.y + k4v.y),
      z: vel.z + (dt / 6) * (k1v.z + 2 * k2v.z + 2 * k3v.z + k4v.z),
    };

    // Measure angular sweep around origin
    const prevR = Math.max(1e-6, r);
    const nextR = Math.max(1e-6, vLen(nextPos));
    const cosAngle = Math.min(1, Math.max(-1, vDot(pos, nextPos) / (prevR * nextR)));
    windingRad += Math.acos(cosAngle);

    const segLen = vLen({
      x: nextPos.x - pos.x,
      y: nextPos.y - pos.y,
      z: nextPos.z - pos.z,
    });
    totalLength += segLen;

    pos = nextPos;
    vel = nextVel;

    if (nextR < closestApproach) {
      closestApproach = nextR;
    }

    samples.push({
      position: { ...pos },
      radius: nextR,
      redshift: gravitationalRedshiftFactor(nextR, rs),
    });

    if (binary) {
      if (binaryHorizonPotential(pos, binary).captured) {
        captured = true;
        break;
      }
    } else if (nextR <= horizonCutoff) {
      captured = true;
      break;
    }
  }

  // Total deflection angle between incoming velocity and final outgoing velocity
  const finalDir = vNormalize(vel);
  const cosDeflect = Math.min(1, Math.max(-1, vDot(dir, finalDir)));
  let deflectionDeg = (Math.acos(cosDeflect) * 180) / Math.PI;

  // If the photon wound more than 180 deg around the black hole, reflect full cumulative deflection
  const netTurnDeg = (windingRad * 180) / Math.PI;
  if (!captured && netTurnDeg > 200) {
    deflectionDeg = Math.max(deflectionDeg, netTurnDeg - 180);
  }

  let fate: PhotonFate;
  if (captured) {
    fate = windingRad >= Math.PI * 1.15 ? 'orbited-captured' : 'captured';
  } else if (windingRad >= Math.PI * 1.45 || deflectionDeg >= 120) {
    fate = 'orbited-escaped';
  } else {
    fate = 'deflected';
  }

  return {
    id: nextTrajectoryId++,
    origin: initPos,
    initialDirection: dir,
    impactParameter,
    impactParameterInRs: impactParameter / rs,
    samples,
    fate,
    closestApproach,
    closestApproachInRs: closestApproach / rs,
    deflectionDeg,
    windingRad,
    totalLength,
  };
}

/**
 * Constructs a 3D launch origin & direction for the Photon Emitter Probe
 * positioned at `launchDistanceRs * rs` with exact impact parameter `b = impactParamRs * rs`.
 */
export function buildEmitterLaunchRay(
  impactParamRs: number,
  elevationDeg: number,
  azimuthDeg: number,
  launchDistanceRs: number,
  rs: number
): EmitterRay {
  const b = impactParamRs * rs;
  const dist = Math.max(Math.abs(b) + rs * 1.5, launchDistanceRs * rs);

  const azRad = (azimuthDeg * Math.PI) / 180;
  const elRad = (elevationDeg * Math.PI) / 180;

  // Base local frame where ray fires along +X (from -X side toward origin),
  // offset laterally in the tilted orbital plane by impact parameter b.
  const lateralZ = b * Math.cos(elRad);
  const lateralY = b * Math.sin(elRad);
  const backX = -Math.sqrt(Math.max(0.01, dist * dist - b * b));

  // Rotate around +Y by azimuthDeg
  const cosA = Math.cos(azRad);
  const sinA = Math.sin(azRad);

  const origin: Vec3 = {
    x: backX * cosA - lateralZ * sinA,
    y: lateralY,
    z: backX * sinA + lateralZ * cosA,
  };

  const direction: Vec3 = vNormalize({
    x: cosA,
    y: 0,
    z: sinA,
  });

  return {
    origin,
    direction,
    impactParameter: Math.abs(b),
    impactParameterInRs: Math.abs(impactParamRs),
  };
}

/**
 * Generates a 7-ray fan spanning sub-critical capture, critical photon-sphere orbit,
 * strong lensing, and weak lensing so a single burst reveals the entire gravitational potential.
 */
export function buildBurstRays(
  centerImpactRs: number,
  elevationDeg: number,
  azimuthDeg: number,
  launchDistanceRs: number,
  rs: number,
  lensingStrength: number
): EmitterRay[] {
  const criticalRs = ((3 * Math.sqrt(3)) / 2) * Math.sqrt(Math.max(0.1, lensingStrength));
  const offsets = [
    -0.85,
    -0.32,
    -0.05,
    0.04,
    0.26,
    0.72,
    1.45,
  ];

  // Center the burst around the user's impact parameter if near critical, otherwise include critical ring
  const anchor = Math.abs(centerImpactRs - criticalRs) < 1.5 ? criticalRs : centerImpactRs;

  return offsets.map((delta) => {
    const bRs = Math.max(0.55, anchor + delta);
    return buildEmitterLaunchRay(bRs, elevationDeg, azimuthDeg, launchDistanceRs, rs);
  });
}

/**
 * Clamps a 3D dragged emitter position safely outside the photon sphere and within far orbital bounds.
 */
export function clampEmitterOrigin(pos: Vec3, rs: number): Vec3 {
  const minR = rs * 2.35;
  const maxR = rs * 11.5;
  const r = vLen(pos);
  if (r < 1e-5) {
    return { x: -minR, y: 0, z: 0 };
  }
  if (r < minR) {
    return vScale(pos, minR / r);
  }
  if (r > maxR) {
    return vScale(pos, maxR / r);
  }
  return { ...pos };
}

/**
 * Builds an exact EmitterRay from an arbitrary 3D emitter origin and 3D aim target point.
 */
export function emitterRayFromPositions(
  origin: Vec3,
  aimTarget: Vec3,
  rs: number
): EmitterRay {
  const safeOrigin = clampEmitterOrigin(origin, rs);
  const diff: Vec3 = {
    x: aimTarget.x - safeOrigin.x,
    y: aimTarget.y - safeOrigin.y,
    z: aimTarget.z - safeOrigin.z,
  };
  const direction =
    vLenSq(diff) > 1e-6
      ? vNormalize(diff)
      : vNormalize({ x: -safeOrigin.x, y: -safeOrigin.y, z: -safeOrigin.z });

  const h = vCross(safeOrigin, direction);
  const impactParameter = vLen(h);

  return {
    origin: safeOrigin,
    direction,
    impactParameter,
    impactParameterInRs: impactParameter / Math.max(1e-5, rs),
  };
}

/**
 * Projects a 3D emitter position and direction back into UI slider parameters
 * (impactParamRs, elevationDeg, azimuthDeg, launchDistanceRs).
 */
export function shooterAnglesFromRay(
  origin: Vec3,
  direction: Vec3,
  rs: number
): {
  impactParamRs: number;
  elevationDeg: number;
  azimuthDeg: number;
  launchDistanceRs: number;
} {
  const dir = vNormalize(direction);
  const h = vCross(origin, dir);
  const impactParameter = vLen(h);
  const impactParamRs = Math.min(6.0, Math.max(0.1, impactParameter / Math.max(1e-5, rs)));
  const dist = vLen(origin);
  const launchDistanceRs = Math.min(11.5, Math.max(2.35, dist / Math.max(1e-5, rs)));

  // Azimuth of launch direction in XZ plane
  const azimuthRad = Math.atan2(dir.z, dir.x);
  const azimuthDeg = Math.round(((azimuthRad * 180) / Math.PI) * 10) / 10;

  // Elevation tilt of the origin offset relative to the equatorial plane
  const horiz = Math.sqrt(origin.x * origin.x + origin.z * origin.z);
  const elevRad = Math.atan2(origin.y, Math.max(1e-4, horiz));
  const elevationDeg = Math.max(-65, Math.min(65, Math.round((elevRad * 180) / Math.PI)));

  return {
    impactParamRs: Number(impactParamRs.toFixed(2)),
    elevationDeg,
    azimuthDeg: Math.max(-180, Math.min(180, Math.round(azimuthDeg))),
    launchDistanceRs: Number(launchDistanceRs.toFixed(2)),
  };
}

