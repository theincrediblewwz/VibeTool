import test from 'node:test';
import assert from 'node:assert/strict';
import { readingPages, spans } from '../src/reading.js';
import { textPages } from '../src/paging.js';
import { galleryIndex } from '../src/gallery.js';

test('长说明保留原文，跨页代码里的标题、列表和 HTML 只当文字', () => {
  const body = '# 框架\r\n\r\n```text\r\n' + '  # 不是标题\r\n- **字面量**\r\n'.repeat(35)
    + '<img src=x>\r\n```\r\n## 验收\r\n- [x] 通过\r\n  - [ ] 复核';
  const pages = textPages(body);
  assert.ok(pages.length > 2);
  const blocks = readingPages(pages).flat();
  assert.deepEqual(blocks.filter(b => b.type === 'heading').map(b => b.text), ['框架', '验收']);
  assert.equal(blocks.filter(b => b.type === 'code').flatMap(b => b.lines).length, 71);
  assert.deepEqual(blocks.at(-1).items, [
    { indent: 0, check: 'x', text: '通过' }, { indent: 2, check: ' ', text: '复核' },
  ]);
  assert.equal(pages.join(''), body);
});

test('非 Markdown 正文原样显示，切页不会把长行的中间片段误读成标题', () => {
  assert.equal(readingPages(['单纯的 <script> 与路径\n\n  原样字距']), null);
  assert.equal(readingPages(['长'.repeat(1200), '# 后半句']), null);
  assert.deepEqual(spans('**先看** `# 内容`').filter(s => s.type !== 'plain'),
    [{type:'bold', text:'先看'}, {type:'code',text:'# 内容'}]);
});

test('美术类别按实际数量优先，空类别、旧标签和非图片说明仍可用', () => {
  const group = [{name:'建筑', tags:['民居']},{name:'角色', tags:['人物']},{name:'进度', tags:['已实装']}];
  const records = [['已实装','民居'],['民居'],['人物','旧标签']].map((tags, i) =>
    ({id: String(i), kind:'resource', tags, updatedAt: String(i)}));
  const source = structuredClone(records);
  const { primary, extra, counts, items, otherTags } = galleryIndex(records, group);
  assert.deepEqual(primary, ['建筑','角色']);
  assert.ok(extra.includes('枪械') && extra.includes('其他'));
  assert.equal(counts.get('建筑'), 2);
  assert.equal(counts.has('进度'), false);
  assert.deepEqual(otherTags, ['旧标签']);
  assert.deepEqual(items.map(item => item.record.id), ['2','1','0']);
  assert.equal(items[2].stage, '已实装');
  assert.deepEqual(records, source);
  assert.ok(galleryIndex([]).primary.includes('角色'));
});
