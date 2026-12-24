import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';
import { dispatch } from '../server/domain.js';
import { openWorkspace } from '../server/workspace.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const project = 'shiguang';
function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const run = (payload, actor = 'ai') => dispatch(store, { project, ...payload }, actor);
  const read = (id, version) => run({ action:'studio', id, version });
  const save = (document, version = 0, actor = 'ai', requestId) => run({ action:'studio-save', document, version, requestId }, actor);
  return { store, run, read, save };
}

test('旧库四种视图、首版差异、实时同步与旧条目保护', t => {
  const { read, save, store } = setup(t);
  const base = store.read();
  for (const id of ['batches', 'resources', 'art', 'architecture']) {
    const { document, version } = read(id);
    assert.equal(version, 0);
    const node = document.nodes.find(n => n.ref);
    if (node) node.note = '人工建议';
    save(document, 0, 'user');
    if (node) assert.ok(read(id).changes.some(x => x.after === '人工建议'));
  }
  assert.deepEqual(store.read(), base);
  store.transact(s => {
    s.records.push({ id:'late', projectId:project, kind:'interface', title:'新增同步', version:1 });
    s.records.find(r => r.id === 'preview-interface').archivedAt = '2026';
  });
  const doc = read('architecture').document;
  assert.equal(doc.nodes.find(n => n.ref === 'late').title, '新增同步');
  assert.ok(!doc.nodes.find(n => n.ref === 'preview-interface'));
  assert.ok(read('architecture', 1).document.nodes.find(n => n.ref === 'preview-interface'));
  assert.throws(() => save({ ...doc, nodes: [{id:'x', ref:'preview-interface'}] }, 1), { status:409 });
});

test('白板回填、版本冲突、请求重试、环路与项目隔离', t => {
  const { save, read, run, store } = setup(t);
  const map = { type:'map', id:'tree', title:'设计', pending:true, nodes:[{id:'root', title:'战斗'}] };
  assert.equal(save(map, 0, 'user', 'test').version, 1);
  assert.equal(save(map, 0, 'user', 'test').version, 1);
  assert.equal(run({action:'context'}).studio.requests[0].id, map.id);
  save({ ...map, pending:false, text:'新 Prompt' }, 1);
  assert.equal(run({action:'context'}).studio.requests.length, 0);
  assert.equal(read(map.id,1).document.pending, true);
  assert.equal(read(map.id).changes[0].after, '新 Prompt');
  assert.throws(() => save(map,1), { status:409 });
  assert.throws(() => save({ ...map, nodes:[{id:'a',parent:'b'},{id:'b',parent:'a'}] }, 2), { status:400 });
  store.transact(s => s.projects.push({id:'another',name:'另一个项目'}));
  assert.throws(() => run({action:'studio',project:'another',id:map.id}), { status:404 });
  assert.deepEqual(run({action:'studio-history',project:'another'}).items, []);
});

test('图文表格的逐格差异、历史、非法图片与快捷要求归属', t => {
  const { read, save, run } = setup(t);
  const quick = { id:'quick', title:'快捷要求', type:'quick', items:['验收','不追加','记录'].map((text,i) => ({id:'k'+i, text,enabled:i!==1})) };
  assert.throws(() => save(quick), {status:403});
  save(quick, 0, 'user');
  assert.deepEqual(run({action:'start'}).quickRequirements, ['验收','记录']);
  const sheet = { id:'s', type:'sheet', scope:'art', title:'表', columns:['图稿'], nodes:[{id:'a', cells:[{text:'原文',color:'#337711'}]}] };
  save(sheet);
  sheet.nodes[0].cells[0] = {text:'改文', bold:true, fill:'#ffcc00', image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
  save(sheet,1,'user');
  const {imageId,...rest} = read('s').document.nodes[0].cells[0];
  assert.match(imageId, /^[a-f0-9]{64}$/);
  assert.deepEqual({...rest,image:sheet.nodes[0].cells[0].image},sheet.nodes[0].cells[0]);
  assert.equal(read('s').changes[0].before.text, '原文');
  assert.equal(read('s').changes[0].column, 0);
  sheet.nodes[0].cells[0].image = 'data:image/svg+xml;base64,AA==';
  assert.throws(() => save(sheet,2), {status:400});
  assert.equal(run({action:'studio-history',id:'s'}).items[0].version,2);
});

test('真实分库独立存储、并发写保护、项目导出和重新打开', t => {
  const home = mkdtempSync(join(tmpdir(),'vibe-studio-'));
  t.after(() => rmSync(home,{recursive:true,force:true}));
  const w = openWorkspace(home);
  const run = req => w.withStore({project},store => dispatch(store,{project,...req},'user'));
  const write = {action:'studio-save',document:{id:'p',title:'初稿',type:'prompt',text:'hello'},version:0};
  try {
    run(write);
    const other = openWorkspace(home);
    try { assert.throws(() => other.withStore({project},store => dispatch(store,{project,...write},'ai')), {status:409}); }
    finally { other.close(); }
    const path = join(home,'snapshot.sqlite');
    w.withStore({project}, store => store.exportTo(path));
    const file = openStore(path);
    try { assert.equal(file.studio.get(project,'p').document.text, 'hello'); }
    finally { file.close(); }
    assert.equal(run({action:'studio'}).docs.length, 1);
  } finally { w.close(); }
  const again = openWorkspace(home);
  try { assert.equal(again.withStore({project},s => s.studio.get(project,'p').version),1); }
  finally { again.close(); }
});

test('按编号定位原条目、变更只读和任务单位置，原条目后续更新不改变历史差异', t => {
  const { read, save, run, store } = setup(t);
  const doc=read('batches').document;
  const node=doc.nodes.find(n=>n.ref==='B-012');
  doc.nodes.push({ id:'combat', title:'战斗', parent:'' });
  node.parent='combat';
  node.note='收到伤害先扣护盾';
  save(doc,0,'user');
  const where=run({action:'studio-path',id:'batches',ref:node.ref}).position;
  assert.deepEqual(where.path,['战斗']);
  assert.equal(where.note,node.note);
  assert.deepEqual(run({action:'context',batchId:node.ref}).studio.position,where);
  const diff=run({action:'studio-diff',id:'batches',version:1});
  assert.ok(diff.changes.some(c=>c.field==='说明' && c.after===node.note));
  assert.equal(diff.document,undefined);
  store.transact(s=>{s.batches.find(b=>b.id===node.ref).title='更新原题';});
  assert.deepEqual(run({action:'studio-diff',id:'batches',version:1}),diff);
  assert.equal(read('batches').document.nodes.find(n=>n.ref===node.ref).title,'更新原题');
});

test('项目更换数据目录时携带表格图像和历史，其他项目不能引用图像', t => {
  const home=mkdtempSync(join(tmpdir(),'vibe-transfer-'));
  const path=mkdtempSync(join(tmpdir(),'vibe-transfer-to-'));
  const w=openWorkspace(home);
  t.after(()=>{w.close();for(const p of [home,path]) rmSync(p,{recursive:true,force:true});});
  const run=(request, owner=project)=>w.withStore({project:owner},s=>dispatch(s,{...request,project:owner},'user'));
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const doc={id:'icons',type:'sheet',title:'图片表',scope:'resources',columns:['图'],nodes:[{id:'a',cells:[{image}]}]};
  run({action:'studio-save',version:0,document:doc});
  const stored=run({action:'studio',id:'icons'}).document;
  const hash=stored.nodes[0].cells[0].imageId;
  assert.throws(()=>run({action:'studio-save',version:0,document:{...stored,nodes:[{id:'a',cells:[{imageId:'1'.repeat(64)}]}]}}),{status:400});
  run({action:'update-project',data:{name:'示例移动',dataPath:path}});
  assert.deepEqual(run({action:'studio',id:'icons'}).document,stored);
  assert.ok(w.withStore({project},store=>store.studio.image(project,hash).bytes.length)>0);
  const other=w.withStore({action:'create-project'},s=>dispatch(s,{action:'create-project',data:{name:'另一个项目'}},'user')).project;
  assert.throws(()=>run({action:'studio-save',version:0,document:stored},other.id),{status:400});
});

test('变更历史分页与顺序，旧版本写入冲突不产生额外历史', t => {
  const {save,run}=setup(t);
  const doc={id:'a',type:'prompt',title:'正文'};
  for(let i=0;i<31;i++) save({...doc,text:'v'+i},i);
  assert.throws(()=>save(doc,1),{status:409});
  const a=run({action:'studio-history',page:1});
  const b=run({action:'studio-history',page:2});
  assert.equal(a.items.length,30);
  assert.equal(a.more,true);
  assert.equal(a.items[0].version,31);
  assert.equal(b.items[0].version,1);
  assert.equal(b.more,false);
});
