import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePlanetLodTier,
  LOD_HIGH_ENTER_RATIO,
  LOD_HIGH_EXIT_RATIO,
  LOD_MEDIUM_ENTER_RATIO,
  LOD_MEDIUM_EXIT_RATIO,
  lodTierRank,
  PLANET_LOD_SPECS,
} from './planetLod';
import {
  computePlanetOrbitPosition,
  SOLAR_BODIES,
  SOLAR_SYSTEM_CAMERA_PRESETS,
} from './solarSystem';

test('Full zoom-out System Overview places all planets in low pixelated LOD on load', () => {
  const overview = SOLAR_SYSTEM_CAMERA_PRESETS.find((p) => p.id === 'overview');
  assert.ok(overview, 'overview camera preset must exist');
  const [cx, cy, cz] = overview.position;
  const overviewDist = Math.hypot(cx, cy, cz);
  assert.ok(overviewDist >= 150, `expected full zoom-out distance >= 150, got ${overviewDist}`);

  for (const body of SOLAR_BODIES) {
    if (body.id === 'sun') continue;
    const pos = computePlanetOrbitPosition(body, 0);
    const dist = Math.hypot(cx - pos.x, cy - pos.y, cz - pos.z);
    const tier = computePlanetLodTier({
      distance: dist,
      effectiveRadius: body.visualRadius,
      currentTier: 'low',
    });
    assert.equal(
      tier,
      'low',
      `Expected ${body.id} to start in low LOD at overview distance ${dist.toFixed(1)}, got ${tier}`
    );
  }
});

test('Zooming in upgrades planet LOD from low -> medium -> high and zooming out downgrades cleanly', () => {
  const r = 0.84; // Earth visual radius

  // Far away -> low
  let tier = computePlanetLodTier({ distance: 120, effectiveRadius: r, currentTier: 'low' });
  assert.equal(tier, 'low');

  // Mid-range zoom -> medium
  tier = computePlanetLodTier({
    distance: r * (LOD_MEDIUM_ENTER_RATIO - 4),
    effectiveRadius: r,
    currentTier: tier,
  });
  assert.equal(tier, 'medium');

  // Close-up zoom -> high
  tier = computePlanetLodTier({
    distance: r * (LOD_HIGH_ENTER_RATIO - 3),
    effectiveRadius: r,
    currentTier: tier,
  });
  assert.equal(tier, 'high');

  // Hysteresis band: moving slightly past enter threshold keeps high until exit threshold
  tier = computePlanetLodTier({
    distance: r * ((LOD_HIGH_ENTER_RATIO + LOD_HIGH_EXIT_RATIO) * 0.5),
    effectiveRadius: r,
    currentTier: 'high',
  });
  assert.equal(tier, 'high');

  // Moving past high exit threshold drops to medium
  tier = computePlanetLodTier({
    distance: r * (LOD_HIGH_EXIT_RATIO + 2),
    effectiveRadius: r,
    currentTier: 'high',
  });
  assert.equal(tier, 'medium');

  // Moving past medium exit threshold drops back to low
  tier = computePlanetLodTier({
    distance: r * (LOD_MEDIUM_EXIT_RATIO + 5),
    effectiveRadius: r,
    currentTier: 'medium',
  });
  assert.equal(tier, 'low');
});

test('LOD specs strictly scale texture and geometry detail across low, medium, and high tiers', () => {
  const { low, medium, high } = PLANET_LOD_SPECS;
  assert.equal(low.pixelated, true);
  assert.equal(medium.pixelated, false);
  assert.equal(high.pixelated, false);

  assert.ok(low.planetTexW < medium.planetTexW && medium.planetTexW < high.planetTexW);
  assert.ok(low.earthTexW < medium.earthTexW && medium.earthTexW < high.earthTexW);
  assert.ok(low.moonTexW < medium.moonTexW && medium.moonTexW < high.moonTexW);
  assert.ok(low.sphereWidthSegs < medium.sphereWidthSegs && medium.sphereWidthSegs < high.sphereWidthSegs);
  assert.ok(lodTierRank('low') < lodTierRank('medium') && lodTierRank('medium') < lodTierRank('high'));

  // Focused fly-in prioritizes high LOD immediately
  assert.equal(
    computePlanetLodTier({
      distance: 150,
      effectiveRadius: 0.84,
      currentTier: 'low',
      prioritizeHigh: true,
    }),
    'high'
  );
});
