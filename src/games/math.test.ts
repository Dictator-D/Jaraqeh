import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVariableJumpCut,
  clampDt,
  computeAirBonus,
  computeFluxChainScore,
  computePaddleX,
  computePocketWaveParams,
  computeStackSlice,
} from './math';

test('computeStackSlice snaps perfectly within tolerance and widens on combo', () => {
  const res = computeStackSlice(100, 120, 104, 120, 6, 200, 3);
  assert.equal(res.isPerfect, true);
  assert.equal(res.isMissed, false);
  assert.equal(res.newWidth, 124);
  assert.equal(res.overhangWidth, 0);
});

test('computeStackSlice slices overhang accurately on right offset', () => {
  const res = computeStackSlice(100, 100, 120, 100, 6, 200, 0);
  assert.equal(res.isPerfect, false);
  assert.equal(res.isMissed, false);
  assert.equal(res.newX, 120);
  assert.equal(res.newWidth, 80);
  assert.equal(res.overhangX, 200);
  assert.equal(res.overhangWidth, 20);
});

test('computeStackSlice flags miss when completely off base', () => {
  const res = computeStackSlice(100, 80, 210, 80, 6, 200, 0);
  assert.equal(res.isMissed, true);
  assert.equal(res.overlap, 0);
});

test('computePaddleX clamps paddle safely inside stage margins', () => {
  assert.equal(computePaddleX(0, 100, 360, 10), 60);
  assert.equal(computePaddleX(400, 100, 360, 10), 300);
  assert.equal(computePaddleX(180, 100, 360, 10), 180);
});

test('computeFluxChainScore rewards longer chains and double points', () => {
  assert.equal(computeFluxChainScore(1, false), 1);
  assert.equal(computeFluxChainScore(3, false), 4);
  assert.equal(computeFluxChainScore(4, true), 10);
});

test('computePocketWaveParams increases active tiles and tightens timing', () => {
  const early = computePocketWaveParams(1, 1, 1);
  const late = computePocketWaveParams(8, 1.2, 1.2);
  assert.equal(early.activeCount, 1);
  assert.equal(late.activeCount, 3);
  assert.ok(late.tileLifetime < early.tileLifetime);
  assert.ok(late.tileLifetime >= 0.95);
});

test('rooftop hop variable jump cut and ramp bonus work as expected', () => {
  assert.equal(applyVariableJumpCut(-400, 0.5), -200);
  assert.equal(applyVariableJumpCut(120, 0.5), 120);
  assert.equal(computeAirBonus(40, true), 10);
  assert.equal(computeAirBonus(90, false), 2);
  assert.equal(computeAirBonus(20, false), 0);
});

test('clampDt caps large frame pauses at 50ms', () => {
  assert.equal(clampDt(0.25), 0.05);
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(-1), 0.016);
});
