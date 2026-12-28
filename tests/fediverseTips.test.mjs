import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEDIVERSE_TIPS,
  getInitialTipIndex,
  getNextTipIndex,
} from '../src/utils/fediverseTips.ts';

test('provides 10 to 20 unique non-empty Fediverse tips', () => {
  assert.ok(
    FEDIVERSE_TIPS.length >= 10 && FEDIVERSE_TIPS.length <= 20,
    `expected 10–20 tips, got ${FEDIVERSE_TIPS.length}`,
  );

  const ids = new Set();
  for (const tip of FEDIVERSE_TIPS) {
    assert.ok(tip.id.trim().length > 0, 'tip id must be non-empty');
    assert.ok(!ids.has(tip.id), `duplicate tip id: ${tip.id}`);
    ids.add(tip.id);

    const text = tip.segments.map((segment) => segment.text).join('').trim();
    assert.ok(text.length > 20, `tip ${tip.id} text is unexpectedly short`);
  }
});

test('getInitialTipIndex returns valid indices for boundary and invalid random values', () => {
  assert.equal(getInitialTipIndex(16, () => 0), 0);
  assert.equal(getInitialTipIndex(16, () => 0.5), 8);
  assert.equal(getInitialTipIndex(16, () => 0.999999), 15);
  assert.equal(getInitialTipIndex(16, () => 1), 15);
  assert.equal(getInitialTipIndex(16, () => -0.5), 0);
  assert.equal(getInitialTipIndex(16, () => Number.NaN), 0);
  assert.equal(getInitialTipIndex(0, () => 0.5), 0);
});

test('getNextTipIndex wraps around in both directions', () => {
  assert.equal(getNextTipIndex(0, 1, 16), 1);
  assert.equal(getNextTipIndex(15, 1, 16), 0);
  assert.equal(getNextTipIndex(0, -1, 16), 15);
  assert.equal(getNextTipIndex(3, -1, 16), 2);
  assert.equal(getNextTipIndex(0, 1, 0), 0);
});
