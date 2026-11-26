import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDROMEDA_MASS_UNIT,
  computeGalaxyMergerState,
  DEFAULT_GALAXY_MERGER_SEPARATION,
  MILKY_WAY_MASS_UNIT,
} from './galaxyMerger';

test('galaxy merger conserves center of mass across approach, tidal flyby, and coalescence', () => {
  const samples = [0, 0.2, 0.44, 0.62, 0.8, 0.95, 1.0];
  for (const p of samples) {
    const s = computeGalaxyMergerState(p, 84);
    const comX = MILKY_WAY_MASS_UNIT * s.mwPos[0] + ANDROMEDA_MASS_UNIT * s.m31Pos[0];
    const comY = MILKY_WAY_MASS_UNIT * s.mwPos[1] + ANDROMEDA_MASS_UNIT * s.m31Pos[1];
    const comZ = MILKY_WAY_MASS_UNIT * s.mwPos[2] + ANDROMEDA_MASS_UNIT * s.m31Pos[2];
    assert.ok(Math.abs(comX) < 1e-6, `comX drift at p=${p}: ${comX}`);
    assert.ok(Math.abs(comY) < 1e-6, `comY drift at p=${p}: ${comY}`);
    assert.ok(Math.abs(comZ) < 1e-6, `comZ drift at p=${p}: ${comZ}`);
  }
});

test('galaxy merger starts at long range, progresses through tidal flyby, and coalesces into Milkomeda', () => {
  const start = computeGalaxyMergerState(0, DEFAULT_GALAXY_MERGER_SEPARATION);
  const midApproach = computeGalaxyMergerState(0.3, DEFAULT_GALAXY_MERGER_SEPARATION);
  const tidalPass = computeGalaxyMergerState(0.55, DEFAULT_GALAXY_MERGER_SEPARATION);
  const end = computeGalaxyMergerState(1.0, DEFAULT_GALAXY_MERGER_SEPARATION);

  assert.equal(start.phase, 'approach');
  assert.ok(Math.abs(start.separationUnits - DEFAULT_GALAXY_MERGER_SEPARATION) < 1e-6);
  assert.ok(midApproach.separationUnits < start.separationUnits);
  assert.ok(midApproach.relativeVelocityKms > start.relativeVelocityKms);

  assert.equal(tidalPass.phase, 'tidal-pass');
  assert.ok(tidalPass.tidalStrength > start.tidalStrength);

  assert.equal(end.phase, 'coalescence');
  assert.ok(end.separationUnits < 0.2);
  assert.ok(end.coalescenceFactor > 0.95);
  assert.ok(end.timeGyr >= 6.4);
});
