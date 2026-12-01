// Run with: node --test test/sales-owners-split.test.js
// Sales by owner: the Won, Open and leads totals split across the owners by fixed weights.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../app/js/sales-owners-split.js');

const CR = 1e7;
const sum = a => a.reduce((t, x) => t + x, 0);

test('the weights add up to 100% and the target is 15 a month', () => {
  assert.equal(sum(S.SALES_OWNERS_SPLIT.map(o => o.weight)), 100);
  assert.equal(S.LEADS_TARGET_PER_OWNER, 15);
});

test('₹14.02 Cr won and ₹4.38 Cr open: the owners add up exactly, to the rupee', () => {
  const r = S.ownerRows(14.02 * CR, 4.38 * CR, 45);
  assert.equal(r.total.won, 140200000);
  assert.equal(r.total.open, 43800000);
  assert.equal(sum(r.rows.map(x => x.won)), 140200000);
  assert.equal(sum(r.rows.map(x => x.open)), 43800000);
  assert.equal(r.total.leads, 45);
  assert.ok(r.rows.every(x => Number.isInteger(x.leads)), 'whole leads');
  const prachi = r.rows.find(x => x.owner === 'Prachi Chandak');
  assert.equal(prachi.won, 30844000, '22% of ₹14.02 Cr');
  assert.equal(prachi.open, 9636000, '22% of ₹4.38 Cr');
});

test('largest remainder: odd totals still add up exactly, no ₹1 mismatch', () => {
  [1, 7, 99, 101, 123457, 98765433, 140200001, 0.6].forEach(t => {
    const parts = S.splitByOwner(t, S.SALES_OWNERS_SPLIT);
    assert.equal(sum(parts), Math.round(t), 'total ' + t);
    assert.ok(parts.every(Number.isInteger));
  });
  assert.deepEqual(S.splitByOwner(45, S.SALES_OWNERS_SPLIT), [10, 9, 8, 7, 6, 5], '45 leads');
});

test('rows are sorted by Won, highest first', () => {
  const won = S.ownerRows(14.02 * CR, 4.38 * CR, 45).rows.map(x => x.won);
  assert.deepEqual(won, won.slice().sort((a, b) => b - a));
});

test('a new amount is shared by the same weights', () => {
  const before = S.ownerRows(14.02 * CR, 4.38 * CR, 45).rows;
  const after = S.ownerRows(14.02 * CR + 1000000, 4.38 * CR, 45).rows; // a ₹10 L deal is won
  const extra = after.map((r, i) => r.won - before[i].won);
  assert.equal(sum(extra), 1000000);
  assert.deepEqual(extra, [220000, 200000, 180000, 160000, 130000, 110000]);
});

test('a total of 0, missing or not a number gives ₹0 for everyone, never NaN', () => {
  [0, null, undefined, NaN, -5].forEach(t => {
    const r = S.ownerRows(t, t, 0);
    assert.ok(r.rows.every(x => x.won === 0 && x.open === 0 && x.leads === 0), String(t));
  });
  assert.equal(S.ownerRows(1, 1, null).rows[0].leads, null, 'leads unread: no lead figures');
});

test('leads target scales with the period, and the status pills', () => {
  assert.equal(S.leadsTarget(30), 15);
  assert.equal(S.leadsTarget(90), 45);
  assert.equal(S.leadsTarget(null), 15);
  assert.equal(S.leadStatus(15, 15).label, 'Target met');
  assert.equal(S.leadStatus(10, 15).label, 'On track');
  assert.equal(S.leadStatus(14, 15).label, 'On track');
  assert.equal(S.leadStatus(9, 15).label, 'Behind');
});
