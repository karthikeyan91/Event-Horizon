import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCometPosition,
  computePlanetOrbitPosition,
  getSolarBodyById,
  SOLAR_BODIES,
  solveKeplerEccentricAnomaly,
} from './solarSystem';

test('Kepler equation solver satisfies M = E - e*sin(E) across low and high eccentricities', () => {
  const cases = [
    { M: 0.0, e: 0.0167 },
    { M: 1.2, e: 0.2056 },
    { M: -2.1, e: 0.74 },
    { M: 4.9, e: 0.5 },
  ];
  for (const { M, e } of cases) {
    const E = solveKeplerEccentricAnomaly(M, e);
    const residual = E - e * Math.sin(E);
    // Compare modulo 2*pi
    const diff = Math.atan2(Math.sin(residual - M), Math.cos(residual - M));
    assert.ok(Math.abs(diff) < 1e-6, `Kepler residual too large for M=${M}, e=${e}: ${diff}`);
  }
});

test('Solar System planetary catalog and orbits follow Keplerian bounds and perihelion/aphelion distances', () => {
  assert.equal(SOLAR_BODIES.length, 9); // Sun + 8 planets
  const earth = getSolarBodyById('earth');
  const mercury = getSolarBodyById('mercury');

  const earth0 = computePlanetOrbitPosition(earth, 0);
  const earthYear = computePlanetOrbitPosition(earth, earth.orbitalPeriodDays);
  assert.ok(Math.abs(earth0.x - earthYear.x) < 1e-4);
  assert.ok(Math.abs(earth0.z - earthYear.z) < 1e-4);
  assert.ok(earth0.radiusAU > 0.98 && earth0.radiusAU < 1.02);

  // Mercury eccentricity 0.2056 -> perihelion ~0.307 AU, aphelion ~0.467 AU
  let minAU = Infinity;
  let maxAU = -Infinity;
  for (let d = 0; d < mercury.orbitalPeriodDays; d += 2) {
    const p = computePlanetOrbitPosition(mercury, d);
    minAU = Math.min(minAU, p.radiusAU);
    maxAU = Math.max(maxAU, p.radiusAU);
  }
  assert.ok(minAU < 0.32 && minAU > 0.29);
  assert.ok(maxAU > 0.45 && maxAU < 0.48);

  // Comet outgassing tail strengthens near perihelion
  const cometNear = computeCometPosition(0);
  const cometFar = computeCometPosition(460);
  assert.ok(Number.isFinite(cometNear.distanceUnits));
  assert.ok(cometNear.tailIntensity > cometFar.tailIntensity);
});
