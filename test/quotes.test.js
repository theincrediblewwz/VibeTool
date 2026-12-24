import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { dispatch, snapshot } from '../server/domain.js';
import { openStore } from '../server/store.js';
import { openWorkspace } from '../server/workspace.js';

const project = 'shiguang';
const id = 'B-012';
function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const run = (data, actor = 'ai') => dispatch(store, { project, ...data }, actor);
  return { store, run };
}

test('语音长文完全保真，原文与 AI 备注隔离，任务单和快照不携带原文', t => {
  const { store, run } = setup(t);
  const before = store.read();
  const body = '  原话 ✅\r\n\t' + '原样保留👩‍💻。\n'.repeat(7000) + '  ';
  const input = { action:'quote-add', source:'voice', note:'待确认', body, requestId:'msg-1', batchId:id };
  const saved = run(input);
  assert.deepEqual(saved, run(input));
  assert.throws(() => run({ ...input, body:'改写' }), {status:409});
  const quote = run({ action:'get', id:saved.id }).entry;
  assert.equal(quote.body, body);
  assert.equal(quote.note, '待确认');
  assert.equal(quote.actor, 'ai');
  assert.equal(quote.batchId, id);
  assert.deepEqual(store.read(), before);
  assert.ok(!JSON.stringify(snapshot(store.read(), project)).includes('原样保留'));
  for (const action of ['context','start']) {
    const result = run({ action, batchId:id });
    assert.match(result.quoteGuidance, /quote-add/);
    assert.ok(!JSON.stringify(result).includes('原样保留'));
  }
  const many = run({ action:'get-many', ids:[saved.id,id,saved.id,'unknown'] });
  assert.deepEqual(many.entries.map(item => item.id), [saved.id,id]);
  assert.equal(many.entries[0].body, body);
  assert.equal(many.failed.length, 1);
  assert.deepEqual(many.duplicates, [saved.id]);
  assert.equal(run({action:'search',query:'原样保留'}).results[0].kind, 'quote');
});

test('来源、批次和检索先筛选后分页，点击深层链接定位，Agent 仅收到预览', t => {
  const { run } = setup(t);
  const ids = Array.from({ length:38 }, (_,i) => run({ action:'quote-add', title:'语音 '+i, body:'素材 Alpha 一二三 '+i,
    source:i ? 'voice':'text', batchId:i ? id : undefined, note:'模块乙' }).id);
  const query = { action:'quotes', query:'alpha 模块乙', batchId:id, source:'voice' };
  const recent = run(query);
  assert.equal(recent.total,37);
  assert.equal(recent.items.length,30);
  assert.equal(recent.items[0].id, ids[37]);
  assert.ok(!recent.selected && !recent.items[0].body);
  assert.equal(run({ ...query, page:2 }).items.length, 7);
  const deep = run({ ...query, focus:ids[1] }, 'user');
  assert.equal(deep.page, 2);
  assert.equal(deep.selected.id, ids[1]);
  assert.equal(run({ action:'quotes', source:'text' }).total,1);
  assert.throws(() => run({ action:'quotes',page:0 }), /页码/);
});

test('跨项目拒绝读取，AI 不可替换、归档或读回归档原话，用户可恢复', t => {
  const {run} = setup(t);
  const other = run({ action:'create-project', data:{name:'其他'} },'user').project.id;
  const saved = run({action:'quote-add',body:'仅在本项目可见',actor:'user'});
  const get = {action:'get',id:saved.id};
  assert.equal(run(get).entry.actor,'ai');
  assert.throws(()=>run({...get,project:other}),{status:404});
  assert.equal(run({action:'quotes',project:other}).total,0);
  assert.equal(run({action:'get-many',project:other,ids:[saved.id]}).failed.length,1);
  assert.throws(()=>run({action:'change',kind:'quote',op:'update',id:saved.id,data:{body:'覆盖'}}));
  const archive = {action:'quote-archive',id:saved.id,version:1,archived:true};
  assert.throws(()=>run(archive),{status:403});
  run(archive,'user');
  assert.throws(()=>run(archive,'user'),{status:409});
  assert.throws(()=>run(get),{status:404});
  assert.throws(()=>run({action:'quotes',archived:true}),{status:403});
  assert.equal(run({action:'search',query:'仅在本项目可见'}).results.length,0);
  assert.equal(run({action:'quotes',archived:true},'user').selected.id,saved.id);
  run({...archive,version:2,archived:false},'user');
  assert.equal(run(get).entry.body,'仅在本项目可见');
  for(const input of [{body:'  '},{body:'x'.repeat(100001)},{body:'a\0b'},{source:'bad'},{batchId:'missing'}]) {
    assert.throws(()=>run({action:'quote-add',body:'测试',...input}));
  }
});

test('旧库按需建表，迁入、移动与重开保留原话和归档版本', t => {
  const dir = mkdtempSync(join(tmpdir(),'vibetool-quotes-'));
  const legacyPath = join(dir, 'legacy.sqlite');
  const old = openStore(legacyPath);
  assert.equal(old.quotes.revision(project),0);
  const {id:quoteId} = dispatch(old,{project,action:'quote-add',body:'迁移前原话'},'ai');
  old.close();
  const root = join(dir, 'app');
  let workspace = openWorkspace(root, legacyPath);
  t.after(()=>{workspace.close();rmSync(dir,{recursive:true,force:true})});
  const call = request => workspace.withStore({project},store=>dispatch(store,{project,...request},'user'));
  assert.equal(call({action:'quotes'}).selected.id,quoteId);
  call({ action:'quote-archive',id:quoteId,version:1,archived:true });
  mkdirSync(join(dir,'other'));
  call({ action:'update-project',data:{name:'迁移',dataPath:join(dir,'other')} });
  workspace.close();
  workspace=openWorkspace(root);
  const selected=call({action:'quotes',archived:true}).selected;
  assert.equal(selected.version,2);
  assert.equal(selected.body,'迁移前原话');
});
