import test from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from '../src/paging.js';

test('列表定位首尾页和跨页边界，分页不遗漏或重复', () => {
  const items = Array.from({ length: 65 }, (_, i) => ({ id: i + 1 }));
  for (const [id, page] of [[1,0],[30,0],[31,1],[60,1],[61,2],[65,2]]) {
    const result = pageOf(items, items[id - 1]);
    assert.equal(result.pager.index, page);
    assert.ok(result.rows.includes(items[id - 1]));
  }
  assert.deepEqual([0,1,2].flatMap(i => pageOf(items, null, 30, i).rows), items);
  assert.equal(pageOf(items, null, 30, 10).rows.length, 5);
  assert.equal(pageOf([], null).pager.index, 0);
  assert.equal(pageOf(items.slice(30), items[30]).pager.index, 0);
  for (const size of [6,10,12]) assert.equal(pageOf(items, null, size).rows.length, size);
});
