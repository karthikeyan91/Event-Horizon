import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBinaryMergerState } from './binaryMerger';

test('binary merger long-range inspiral preserves center of mass and accelerates progressively inward', () => {
  const cfg = {
    totalMass: 1.4,
    massRatio: 0.65,
    initialSeparationRs: 18.0,
    spin: 0.4,
  };

  const s0 = computeBinaryMergerState(0.0, cfg);
  const sEarly = computeBinaryMergerState(0.1, cfg);
  const sMid = computeBinaryMergerState(0.4, cfg);
  const sLate0 = computeBinaryMergerState(0.62, cfg);
  const sLate1 = computeBinaryMergerState(0.72, cfg);

  assert.equal(s0.phase, 'inspiral');
  assert.equal(sMid.phase, 'inspiral');
  assert.equal(sLate1.phase, 'inspiral');
  assert.ok(Math.abs(s0.separationInRs - 18.0) < 1e-6, `Expected 18.0 r_s initial separation, got ${s0.separationInRs}`);
  assert.ok(s0.separation > sEarly.separation && sEarly.separation > sMid.separation && sMid.separation > sLate1.separation);

  // Progressive mutual attraction: closing speed over an equal 0.1 progress interval must accelerate near merger
  const earlyDrop = s0.separation - sEarly.separation;
  const lateDrop = sLate0.separation - sLate1.separation;
  assert.ok(
    lateDrop > earlyDrop,
    `Expected inward attraction to accelerate (lateDrop=${lateDrop} > earlyDrop=${earlyDrop})`
  );

  // Center of mass m1 * p1 + m2 * p2 must equal 0
  for (const st of [s0, sMid, sLate1]) {
    const comX = st.mass1 * st.bh1Pos.x + st.mass2 * st.bh2Pos.x;
    const comZ = st.mass1 * st.bh1Pos.z + st.mass2 * st.bh2Pos.z;
    assert.ok(Math.abs(comX) < 1e-6, `Expected COM x = 0, got ${comX}`);
    assert.ok(Math.abs(comZ) < 1e-6, `Expected COM z = 0, got ${comZ}`);
  }

  // Gravitational-wave frequency chirps strictly upward during inspiral
  assert.ok(sLate1.gwFrequency > sMid.gwFrequency && sMid.gwFrequency > s0.gwFrequency);
});

test('binary merger transitions cleanly from wide separation through coalescence to damped ringdown remnant', () => {
  const cfg = {
    totalMass: 1.5,
    massRatio: 1.0,
    initialSeparationRs: 24.0,
    spin: 0.0,
  };

  const start = computeBinaryMergerState(0.0, cfg);
  assert.ok(Math.abs(start.separationInRs - 24.0) < 1e-6);

  const merger = computeBinaryMergerState(0.81, cfg);
  assert.equal(merger.phase, 'merger');
  assert.ok(merger.gwStrain > 0.8, `Expected peak strain during merger, got ${merger.gwStrain}`);
  assert.ok(merger.gwRippleRadius > 0);

  const ringEarly = computeBinaryMergerState(0.89, cfg);
  const ringLate = computeBinaryMergerState(0.99, cfg);
  assert.equal(ringEarly.phase, 'ringdown');
  assert.equal(ringLate.phase, 'ringdown');
  assert.equal(ringLate.separation, 0);
  assert.equal(ringLate.mass2, 0);

  // Equal-mass non-spinning merger radiates ~4.8% mass-energy and leaves a_f ≈ 0.686
  assert.ok(
    Math.abs(ringLate.radiatedMassFraction - 0.048) < 1e-4,
    `Expected ~4.8% radiated mass, got ${ringLate.radiatedMassFraction}`
  );
  assert.ok(
    Math.abs(ringLate.remnantSpin - 0.686) < 1e-3,
    `Expected remnant spin ~0.686, got ${ringLate.remnantSpin}`
  );
  assert.ok(ringLate.gwRippleRadius > ringEarly.gwRippleRadius);
  assert.ok(ringLate.gwStrain < ringEarly.gwStrain);
});
