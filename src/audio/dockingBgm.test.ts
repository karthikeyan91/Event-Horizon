import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMusicalTension,
  DOCKING_PROGRESSION,
  midiToFreq,
} from './dockingBgm';

test('midiToFreq converts standard concert pitch A4 (MIDI 69) to 440 Hz', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6);
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6);
  assert.ok(Math.abs(midiToFreq(81) - 880) < 1e-6);
});

test('DOCKING_PROGRESSION contains valid 8-bar A-minor voicings and arpeggios', () => {
  assert.equal(DOCKING_PROGRESSION.length, 8);
  assert.equal(DOCKING_PROGRESSION[0].name, 'Am');
  for (const chord of DOCKING_PROGRESSION) {
    assert.ok(chord.organMidis.length >= 4);
    assert.equal(chord.arpMidis.length, 6);
    assert.ok(midiToFreq(chord.pedalMidi) > 30 && midiToFreq(chord.pedalMidi) < 120);
  }
});

test('computeMusicalTension clamps cleanly to [0, 1] and increases with spin and lensing', () => {
  const low = computeMusicalTension(0, 0.25);
  const mid = computeMusicalTension(0.5, 1.0);
  const high = computeMusicalTension(0.98, 1.85);
  assert.equal(low, 0);
  assert.ok(mid > low && mid < high);
  assert.ok(high <= 1.0 && high > 0.9);
});
