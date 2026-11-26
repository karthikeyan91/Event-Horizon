import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMilkyWayMetrics,
  DEFAULT_MILKY_WAY_PARAMS,
  evaluateSpiralArmPoint,
  generateMilkyWayData,
  getSolarSystemPosition,
  KLY_PER_WORLD_UNIT,
  milkyWayRotationVelocityKms,
} from './milkyWay';

test('Milky Way metrics and flat rotation curve match astrophysical scales', () => {
  const metrics = computeMilkyWayMetrics(DEFAULT_MILKY_WAY_PARAMS);
  assert.ok(metrics.diameterKly > 100 && metrics.diameterKly < 112);
  assert.ok(Math.abs(metrics.sunDistanceKly - 26.6) < 0.2);
  assert.ok(metrics.galacticYearMyr >= 210 && metrics.galacticYearMyr <= 250);

  // Solar System world position matches 26.6 kly galactocentric radius
  const [sx, , sz] = getSolarSystemPosition();
  const sunRadiusKly = Math.hypot(sx, sz) * KLY_PER_WORLD_UNIT;
  assert.ok(Math.abs(sunRadiusKly - 26.6) < 0.2, `Expected ~26.6 kly, got ${sunRadiusKly}`);

  // Rotation curve rises steeply near core and flattens near ~232 km/s in outer disk
  const vCore = milkyWayRotationVelocityKms(1.5);
  const vSun = milkyWayRotationVelocityKms(26.6);
  const vOuter = milkyWayRotationVelocityKms(50.0);
  assert.ok(vCore < vSun, 'Core velocity should be lower than disk plateau');
  assert.ok(Math.abs(vSun - 232) < 2, `Expected flat curve ~232 km/s at Sun, got ${vSun}`);
  assert.ok(Math.abs(vOuter - vSun) < 1, 'Outer disk curve should remain flat');
});

test('Milky Way generator produces deterministic finite spiral star, nebula, dust, and halo buffers', () => {
  const [x0, z0] = evaluateSpiralArmPoint(0, 4, 0, 0.34, 0.82);
  const [x1, z1] = evaluateSpiralArmPoint(0, 4, 1, 0.34, 0.82);
  assert.ok(Math.hypot(x1, z1) > Math.hypot(x0, z0), 'Spiral arm radius must grow outward');

  const a = generateMilkyWayData(DEFAULT_MILKY_WAY_PARAMS, {
    stars: 600,
    nebulae: 80,
    dust: 60,
    halo: 50,
  });
  const b = generateMilkyWayData(DEFAULT_MILKY_WAY_PARAMS, {
    stars: 600,
    nebulae: 80,
    dust: 60,
    halo: 50,
  });

  // Deterministic output
  assert.equal(a.starPositions[0], b.starPositions[0]);
  assert.equal(a.nebulaPositions[12], b.nebulaPositions[12]);

  // Every coordinate and color channel is finite and valid
  for (let i = 0; i < a.starPositions.length; i++) {
    assert.ok(Number.isFinite(a.starPositions[i]));
    assert.ok(a.starColors[i] >= 0 && a.starColors[i] <= 1);
  }
  assert.equal(a.starCount, 600);
  assert.equal(a.nebulaCount, 80);
  assert.equal(a.dustCount, 60);
  assert.equal(a.haloCount, 50);
});
