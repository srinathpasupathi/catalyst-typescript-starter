import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boolean, integer, readRow, rowId, text } from '../src/rows.ts';

const SHAPE = { ROWID: rowId, title: text, price: integer, active: boolean };
const ROW = { ROWID: '9007199254740993', title: 'Mug', price: '1250', active: 'false', CREATORID: '1' };

test('text becomes real types, and other columns are left out', () => {
  assert.deepEqual(readRow('T', SHAPE, ROW), { ROWID: '9007199254740993', title: 'Mug', price: 1250, active: false });
  assert.deepEqual(readRow('T', SHAPE, { ...ROW, price: 0, active: true }).active, true);
  assert.equal(readRow('T', SHAPE, { ...ROW, price: '-3' }).price, -3);
});

test('the result has compile-time types', () => {
  const row = readRow('T', SHAPE, ROW);
  const price: number = row.price;
  // @ts-expect-error A boolean is not a string. The build stops if this line ever compiles.
  const wrong: string = row.active;
  assert.deepEqual([price, wrong], [1250, false]);
});

test('a value that does not fit fails, with the column and without the value', () => {
  const wrong = {
    price: ['', 'abc', '12.5', '1e3', ' 5', null, undefined, NaN, '9007199254740993'],
    active: ['', 'yes', 1, null],
    title: [5, null],
    ROWID: [9007199254740992, '1; DROP', '9223372036854775808'],
  };
  for (const [column, values] of Object.entries(wrong)) {
    for (const value of values) {
      assert.throws(() => readRow('T', SHAPE, { ...ROW, [column]: value }), new TypeError(`T.${column} is missing or has another type`));
    }
  }
  assert.throws(() => readRow('T', SHAPE, null), TypeError);
});
