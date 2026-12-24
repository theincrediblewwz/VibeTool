import test from 'node:test';
import assert from 'node:assert/strict';
import { boardImages, previewSize } from '../src/board-images.js';
import { card, clearOverlaps, dragPosition, fullSlots, hitNode, indexTree, layoutBranch, layoutTree, revealPath, tile } from '../src/tree.js';

function separate({boxes}) {
  for (const a of boxes) {
    for (const b of boxes) {
      if (a!==b) assert.ok(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y,
        a.id+' overlaps '+b.id);
    }
  }
}

test('聚焦第七组后拖动，只写回目标的全图位移，再进入聚焦仍在同一位置', () => {
  const nodes=[{id:'branch'},...Array.from({length:42},(_,i)=>({id:String(i),parent:'branch'})),
    {id:'other',x:650,y:777}];
  const before=structuredClone(nodes);
  const folded=new Set(['branch']);
  const pages=new Map([['branch',6]]);
  const tree=indexTree(nodes);
  const slot=fullSlots(tree,folded,true);
  const home=slot('40');
  const initial=layoutBranch(tree,'branch',new Set(),pages,3).points.get('40');
  const next=nodes.map(n=>n.id==='40'?{...n,...dragPosition(home,15,85,nodes)}:n);
  assert.deepEqual(nodes,before);
  assert.deepEqual(next.filter(n=>n.id!=='40'),before.filter(n=>n.id!=='40'));
  const updated=indexTree(next);
  const branch=layoutBranch(updated,'branch',new Set(),pages,3);
  const result=clearOverlaps(branch,updated,fullSlots(updated,folded,true),new Map());
  const shown=result.points.get('40');
  assert.equal(shown.x,initial.x+15);
  assert.equal(shown.y,initial.y+85);
  const full=layoutTree(updated,revealPath(updated,folded,new Map(),'40').folded,true);
  assert.equal(full.points.get('40').x,home.x+15);
  assert.equal(full.points.get('40').y,home.y+85);
  assert.equal(full.points.get('other').y,777);
  separate(result);
});

test('拖动落在已定位的其他分支上时只调整本次落点',()=>{
  const pins=[{id:'keep',x:300,y:200},{id:'keep2',x:300,y:310}];
  const landed=dragPosition({id:'moving',x:10,y:100},290,100,pins);
  assert.ok(pins.every(p=>Math.abs(p.x-landed.x)>=tile.width || Math.abs(p.y-landed.y)>=tile.height));
  assert.deepEqual(pins.map(p=>p.y),[200,310]);
});

test('已定位的父节点展开后子树向下让位，收起图片恢复，原坐标不变',()=>{
  const nodes=[{id:'main',x:0,y:410},{id:'leaf',parent:'main'},
    {id:'below',parent:'leaf'},{id:'fixed',x:0,y:570},{id:'fixed2',x:230,y:570}];
  const copy=structuredClone(nodes);
  const tree=indexTree(nodes);
  const place=sizes=>clearOverlaps(layoutTree(tree,new Set(),false,sizes),tree,null,sizes);
  const start=place(new Map());
  const expanded=place(new Map([['leaf',previewSize(tile,{width:800,height:1600})],['main',previewSize(tile,{width:1600,height:900})]]));
  separate(start);separate(expanded);
  for(const layout of [start,expanded]) {
    const p=id=>layout.points.get(id);
    assert.equal(p('fixed').y,570);
    assert.ok(p('leaf').y>=p('main').y+p('main').height);
    assert.ok(p('below').y>=p('leaf').y+p('leaf').height);
  }
  assert.deepEqual(place(new Map()),start);
  assert.deepEqual(nodes,copy);
});

test('展开横图、竖图及多个下级时完整留位，图片边缘也能命中卡片',()=>{
  const nodes=[{id:'root'},...Array.from({length:6},(_,i)=>({id:String(i),parent:'root'})),
    {id:'deep',parent:'1'},{id:'deeper',parent:'deep'}];
  const tree=indexTree(nodes);
  for(const base of [tile,card]) {
    const landscape=previewSize(base,{width:1920,height:1080});
    const portrait=previewSize(base,{width:800,height:1400});
    assert.ok(landscape.width>portrait.width && landscape.height<portrait.height);
    const sizes=new Map([['root',landscape],['0',portrait],['1',landscape],['deep',portrait],['5',landscape]]);
    const layouts=base===tile ? [layoutTree(tree,new Set(),false,sizes)] :
      [2,3].map(count=>layoutBranch(tree,'root',new Set(),new Map(),count,sizes));
    for(const layout of layouts) {
      separate(layout);
      for(const box of layout.boxes) {
        assert.equal(hitNode(layout.boxes,{x:box.x+box.width-1,y:box.y+box.height-1}).id,box.id);
        assert.equal(hitNode(layout.boxes,{x:box.x+box.width+4,y:box.y+8},6).id,box.id);
      }
    }
  }
});

test('节点图片按项目解析附件、改稿、表格和直接关联，去重并排除已归档或跨项目资源',()=>{
  const resource={kind:'resource',projectId:'alpha',title:'图',id:'asset',file:{mime:'image/png'},reviews:[{id:'v1'},{id:'v2'}]};
  const refs=['asset','other','removed','web','asset'];
  const data={project:{id:'alpha'},records:[resource,{...resource,id:'other',projectId:'beta'},
    {...resource,id:'removed',archivedAt:1},{id:'web',kind:'resource',projectId:'alpha',url:'https://example.org/a.png'},
    {id:'design',kind:'architecture',projectId:'alpha',refs}],batches:[{id:'B-001',refs}]};
  const doc={id:'architecture',nodes:[{id:'n',ref:'design',cells:[{imageId:'cell'}]},{id:'blank'}]};
  const copy=structuredClone(doc);
  const images=boardImages(doc,data);
  assert.equal(images.has('blank'),false);
  const paths=['/api/media/alpha/asset/v2/composite','/api/media/alpha/asset/v1/composite','/api/media/alpha/asset'];
  assert.deepEqual(images.get('n').map(i=>i.src),['/api/studio-image/alpha/cell',...paths]);
  assert.deepEqual(boardImages({id:'batches',nodes:[{id:'n',ref:'B-001'}]},data).get('n').map(i=>i.src),paths);
  assert.deepEqual(doc,copy);
});

test('换父级后，全图中没有参与编辑的自动分支仍可保留原位',()=>{
  const nodes=[{id:'root'},{id:'edit',parent:'root'},{id:'a',parent:'edit'},{id:'b',parent:'edit'},
    {id:'other',parent:'root'},{id:'keep',parent:'other'}];
  const before=layoutTree(indexTree(nodes),new Set()).points;
  const next=indexTree(nodes.map(n=>n.id==='b'?{...n,parent:'a'}:n));
  const outside=new Map(['other','keep'].map(id=>[id,before.get(id)]));
  const after=clearOverlaps(layoutTree(next,new Set()),next,null,new Map(),outside);
  for(const [id,p] of outside) {
    assert.equal(after.points.get(id).x,p.x);
    assert.equal(after.points.get(id).y,p.y);
  }
  separate(after);
});
