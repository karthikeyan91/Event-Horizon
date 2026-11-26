import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBlackHoleMetrics,
  DEFAULT_BLACK_HOLE_PARAMS,
  gravitationalRedshiftFactor,
} from './blackHolePhysics';
import {
  buildBurstRays,
  buildEmitterLaunchRay,
  clampEmitterOrigin,
  emitterRayFromPositions,
  shooterAnglesFromRay,
  tracePhotonGeodesic,
} from './geodesics';

test('computeBlackHoleMetrics returns exact Schwarzschild and Kerr ISCO values', () => {
  const schw = computeBlackHoleMetrics({ mass: 1.0, spin: 0.0, lensingStrength: 1.0 });
  assert.equal(schw.schwarzschildRadius, 2.0);
  assert.equal(schw.eventHorizonRadius, 2.0);
  assert.equal(schw.photonSphereRadius, 3.0);
  assert.ok(Math.abs(schw.iscoRadius - 6.0) < 1e-6, `Expected ISCO = 6M, got ${schw.iscoRadius}`);
  const expectedBCrit = ((3 * Math.sqrt(3)) / 2) * 2.0;
  assert.ok(Math.abs(schw.criticalImpactParam - expectedBCrit) < 1e-6);

  // Extremal prograde Kerr spin shrinks ISCO dramatically toward 1M
  const kerr = computeBlackHoleMetrics({ mass: 1.0, spin: 0.98, lensingStrength: 1.0 });
  assert.ok(kerr.iscoRadius < 1.8 && kerr.iscoRadius > 1.0, `Expected tight Kerr ISCO, got ${kerr.iscoRadius}`);
  assert.ok(kerr.eventHorizonRadius < 2.0 && kerr.eventHorizonRadius > 1.0);
});

test('gravitationalRedshiftFactor vanishes at horizon and approaches 1 far away', () => {
  assert.equal(gravitationalRedshiftFactor(2.0, 2.0), 0);
  assert.equal(gravitationalRedshiftFactor(1.5, 2.0), 0);
  assert.ok(Math.abs(gravitationalRedshiftFactor(8.0, 2.0) - Math.sqrt(0.75)) < 1e-6);
});

test('photon with sub-critical impact parameter is captured by event horizon', () => {
  const params = { ...DEFAULT_BLACK_HOLE_PARAMS, mass: 1.0, spin: 0.0, lensingStrength: 1.0 };
  const rs = 2.0;
  const ray = buildEmitterLaunchRay(1.9, 0, 0, 12, rs);

  assert.ok(Math.abs(ray.impactParameterInRs - 1.9) < 1e-6);

  const trace = tracePhotonGeodesic(ray.origin, ray.direction, params);
  assert.ok(
    trace.fate === 'captured' || trace.fate === 'orbited-captured',
    `Expected captured fate, got ${trace.fate}`
  );
  assert.ok(trace.closestApproach <= rs * 1.05);
});

test('photon at large impact parameter matches Einstein weak-field deflection 2*r_s / b', () => {
  const params = { ...DEFAULT_BLACK_HOLE_PARAMS, mass: 1.0, spin: 0.0, lensingStrength: 1.0 };
  const rs = 2.0;
  const bInRs = 20.0;
  const ray = buildEmitterLaunchRay(bInRs, 0, 0, 60, rs);

  const trace = tracePhotonGeodesic(ray.origin, ray.direction, params, {
    maxSteps: 900,
    escapeRadius: 140,
    baseStep: 0.35,
  });

  assert.equal(trace.fate, 'deflected');

  // Exact GR weak-field deflection: delta_phi = 2 * r_s / b = 2 / 20 = 0.1 rad = 5.7296 deg
  const expectedDeg = ((2 / bInRs) * 180) / Math.PI;
  assert.ok(
    Math.abs(trace.deflectionDeg - expectedDeg) < 0.75,
    `Expected deflection near ${expectedDeg.toFixed(2)} deg, got ${trace.deflectionDeg.toFixed(2)} deg`
  );
});

test('photon near critical impact parameter exhibits strong gravitational bending', () => {
  const params = { ...DEFAULT_BLACK_HOLE_PARAMS, mass: 1.0, spin: 0.0, lensingStrength: 1.0 };
  const rs = 2.0;
  // Slightly outside b_crit ≈ 2.598 r_s -> loops strongly around photon sphere and escapes
  const ray = buildEmitterLaunchRay(2.64, 0, 0, 12, rs);
  const trace = tracePhotonGeodesic(ray.origin, ray.direction, params, { maxSteps: 700 });

  assert.equal(trace.fate, 'orbited-escaped');
  assert.ok(trace.deflectionDeg > 130, `Expected strong deflection > 130 deg, got ${trace.deflectionDeg}`);
  assert.ok(trace.closestApproachInRs > 1.45 && trace.closestApproachInRs < 2.2);
});

test('buildBurstRays produces both captured and escaped trajectories across photon sphere', () => {
  const params = { ...DEFAULT_BLACK_HOLE_PARAMS, mass: 1.0, spin: 0.0, lensingStrength: 1.0 };
  const rs = 2.0;
  const burst = buildBurstRays(2.6, 0, 0, 11, rs, 1.0);
  assert.equal(burst.length, 7);

  const traces = burst.map((ray) => tracePhotonGeodesic(ray.origin, ray.direction, params));
  const hasCaptured = traces.some((t) => t.fate === 'captured' || t.fate === 'orbited-captured');
  const hasEscaped = traces.some((t) => t.fate === 'deflected' || t.fate === 'orbited-escaped');

  assert.equal(hasCaptured, true, 'Burst should include captured rays');
  assert.equal(hasEscaped, true, 'Burst should include escaped/deflected rays');
});

test('clampEmitterOrigin and emitterRayFromPositions compute exact impact parameter when dragged', () => {
  const rs = 2.0;
  // Dragging too close to event horizon clamps safely outside photon sphere (2.35 * rs = 4.7)
  const clamped = clampEmitterOrigin({ x: 1.0, y: 0, z: 0 }, rs);
  assert.ok(Math.abs(clamped.x - 4.7) < 1e-6);

  // Emitter at (-10, 0, 6) aiming along +X toward (0, 0, 6) has exact impact parameter b = 6 = 3.0 * r_s
  const ray = emitterRayFromPositions({ x: -10, y: 0, z: 6 }, { x: 0, y: 0, z: 6 }, rs);
  assert.ok(Math.abs(ray.impactParameter - 6.0) < 1e-5);
  assert.ok(Math.abs(ray.impactParameterInRs - 3.0) < 1e-5);

  const angles = shooterAnglesFromRay(ray.origin, ray.direction, rs);
  assert.equal(angles.impactParamRs, 3.0);
  assert.equal(angles.azimuthDeg, 0);
  assert.equal(angles.elevationDeg, 0);
});
