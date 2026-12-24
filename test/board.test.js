import test from 'node:test';
import assert from 'node:assert/strict';
import { branchDepth, branchPage, card, indexTree, layoutBranch, layoutTree, outline, pathTo, revealPath } from '../src/tree.js';

function branches(parent, count) {
  return Array.from({length:count}, (_,i) => ({id:parent+'-'+i, title:'节点 '+i, parent}));
}
const nodes = [
  {id:'root', title:'架构', x:784, y:-50}, ...branches('root',8),
  ...branches('root-0',62), ...branches('root-1',16), ...branches('root-7',13),
  {id:'other', title:'架构'}, ...branches('other',7),
];
const tree = indexTree(nodes);

test('局部展开保留其他分支及上一步的折叠状态，深度从所选节点算起', () => {
  const folded = new Set(['root','other','root-0']);
  const first = branchDepth(tree,folded,'root',1);
  assert.deepEqual(folded,new Set(['root','other','root-0']));
  assert.deepEqual(first,new Set(['root-0','root-1','root-7','other']));
  const second = branchDepth(tree,first,'root-1',1);
  assert.deepEqual(second,new Set(['root-0','root-7','other']));
  assert.deepEqual(branchDepth(tree,second,'root-1',0),first);
  assert.deepEqual(branchDepth(tree,first,'root',2),new Set(['other']));
  assert.deepEqual(branchDepth(tree,first,'root',Infinity),new Set(['other']));
});

test('同名顶层及跨组深层定位以 ID 为准，展开父链，不泄露相邻分支', () => {
  const target = 'root-7-12';
  const pages = new Map([['other',1],['root',0]]);
  const before = new Set(['root','root-7','root-1','root-0']);
  const view = revealPath(tree,before,pages,target,'root');
  assert.deepEqual(pathTo(tree,target).map(n=>n.id),['root','root-7',target]);
  assert.deepEqual(view.folded,new Set(['root-1','root-0']));
  assert.deepEqual([...view.pages],[['other',1],['root',1],['root-7',4]]);
  assert.equal(pages.get('root'),0);
  const {points} = layoutBranch(tree,'root',view.folded,view.pages,2);
  assert.equal(points.get(target).index,12);
  assert.equal(points.get('root').parent,'');
  assert.ok(!points.has('root-0') && !points.has('other'));
  const revived = revealPath(tree,before,pages,target,'root-7');
  assert.equal(revived.pages.get('root-7'),2);
  assert.ok(layoutBranch(tree,'root-7',revived.folded,revived.pages,2).points.has(target));
});

test('宽分支逐组浏览无遗漏或重复，末组夹紧，焦点布局不改原图坐标和完整大纲', () => {
  const copy = structuredClone(nodes);
  const text = outline(nodes);
  const order = [];
  for (let i=0; i<11; i++) {
    const view = layoutBranch(tree,'root-0',new Set(),new Map([['root-0',i]]),3);
    order.push(...view.boxes.filter(p=>p.parent).map(p=>p.id));
  }
  assert.deepEqual(order,tree.children.get('root-0').map(n=>n.id));
  assert.deepEqual(branchPage(62,99),{page:10,start:60,end:62,total:62});
  assert.deepEqual(branchPage(3,-1),{page:0,start:0,end:3,total:3});
  assert.deepEqual(branchPage(0,10),{page:0,start:0,end:0,total:0});
  assert.deepEqual(nodes,copy);
  assert.equal(outline(nodes),text);
  assert.equal(layoutBranch(tree,'root',new Set(),new Map(),2).points.get('root').y,0);
  for (const stack of [false,true]) {
    const pos = layoutTree(tree,new Set(),stack).points.get('root');
    assert.equal(pos.x,784);
    assert.equal(pos.y,-50);
  }
});

test('多根全图纵向错开，局部深层展开时卡片互不覆盖', () => {
  const fresh=indexTree(nodes.map(({x,y,...n})=>n));
  const overview=layoutTree(fresh,new Set(['root-0','root-1','root-7']),true);
  assert.ok(overview.points.get('other').y > overview.points.get('root-1').y+78);
  for (const columns of [2,3]) {
    for (const folded of [new Set(),new Set(['root-0','root-1'])]) {
      const {boxes,points}=layoutBranch(fresh,'root',folded,new Map(),columns);
      for (const a of boxes) {
        if (a.parent) assert.ok(points.get(a.parent).y+card.height < a.y);
        for (const b of boxes) {
          if (a!==b) assert.ok(Math.abs(a.x-b.x)>=card.width || Math.abs(a.y-b.y)>=card.height);
        }
      }
    }
  }
});

test('万节点分支只排当前一组，最末节点也可以直接定位', () => {
  const dense=indexTree([{id:'top'},...branches('top',9999)]);
  const view=revealPath(dense,new Set(['top']),new Map(),'top-9998','top');
  const layout=layoutBranch(dense,'top',view.folded,view.pages,3);
  assert.equal(layout.points.size,4);
  assert.equal(layout.points.get('top-9998').index,9998);
});

test('折行后的深层分支保留独立列，父级先于下级，后续行不压住前一行', () => {
  const full=[{id:'top'}];
  let level=full.slice();
  for (const width of [6,3,3,2]) {
    level=level.flatMap(n=>branches(n.id,width));
    full.push(...level);
  }
  for (const columns of [2,3]) {
    const {points,boxes}=layoutBranch(indexTree(full),'top',new Set(),new Map(),columns);
    assert.equal(points.size,full.length);
    for (const a of boxes) {
      if (a.parent) assert.ok(a.y>=points.get(a.parent).y+card.height);
      for (const b of boxes) {
        if (a!==b) assert.ok(Math.abs(a.x-b.x)>=card.width || Math.abs(a.y-b.y)>=card.height);
      }
    }
  }
});
