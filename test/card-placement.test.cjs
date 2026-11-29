const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nearestFreeBounds } = require('../src/card-placement.cjs');

const game = { x: -320, y: 20, width: 320, height: 200 };

test('dropping onto a neighbor selects the nearest unoccupied edge', () => {
  const neighbor = { x: -190, y: 70, width: 80, height: 100 };
  const desired = { x: -190, y: 100, width: 60, height: 40 };
  assert.deepEqual(nearestFreeBounds(desired, game, [neighbor], 12), { ...desired, x: -262 });
});

test('positions stay in the game window and no fit cannot overlap', () => {
  const desired = { x: -450, y: 240, width: 60, height: 40 };
  assert.deepEqual(nearestFreeBounds(desired, game, [], 12), { ...desired, x: -320, y: 180 });
  assert.equal(nearestFreeBounds(desired, game, [game], 0), undefined);
});
