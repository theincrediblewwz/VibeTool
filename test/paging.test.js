import test from 'node:test';
import assert from 'node:assert/strict';
import { pageOf, textPages } from '../src/paging.js';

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

test('详情中的长段落、空行和复合字符翻页后能完整还原', () => {
  const emoji = '👩🏽‍💻';
  assert.deepEqual(textPages('一条短记录'), ['一条短记录']);
  const text = 'a'.repeat(1199) + emoji + '行尾\r\n' + '内容\n\n'.repeat(70) + '长段落'.repeat(2000);
  const pages = textPages(text);
  assert.ok(pages.length >= 10);
  assert.ok(pages[0].endsWith(emoji));
  assert.ok(pages.every(page => page.length && page.split('\n').length <= 29));
  assert.equal(pages.join(''), text);
});

test('详情关联项独立分页，删除后越界页回到有效范围', () => {
  const links = Array.from({ length: 32 }, (_, i) => '关联 ' + i);
  const slices = [0, 1, 2, 3].map(index => pageOf(links, null, 10, index).rows);
  assert.deepEqual(slices.map(rows => rows.length), [10, 10, 10, 2]);
  assert.deepEqual(slices.flat(), links);
  assert.equal(pageOf(links.slice(0, 10), null, 10, 3).pager.index, 0);
});
