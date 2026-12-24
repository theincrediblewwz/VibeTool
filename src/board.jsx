import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Crosshair, Expand, Minus, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Button, Disclosure } from './ui.jsx';
import { canParent, indexTree, layoutTree, nameOf } from './tree.js';

const width = 184, height = 78;
const clamp = n => Math.min(2.4, Math.max(.08, n));
function edge(x, y, a, b) {
  const d = Math.max(18, Math.abs(b - y) * .55);
  return 'M' + x + ',' + y + ' C' + x + ',' + (y+d) + ' ' + a + ',' + (b-d) + ' ' + a + ',' + b;
}
export function Board({ doc, update, openRef, children, target, data }) {
  const canvas = useRef(null);
  const drag = useRef(null);
  const focusTitle = useRef(null);
  const frame = useRef(null);
  const created = useRef('');
  useLayoutEffect(() => {
    if (created.current) { focusTitle.current?.select(); created.current=''; }
  });
  const [view, setView] = useState({x:40,y:40,z:1});
  const [selected, select] = useState(doc.nodes.find(n => !n.parent)?.id);
  useEffect(()=>{
    if (selected && !doc.nodes.some(n=>n.id===selected)) select(doc.nodes[0]?.id);
  },[doc.nodes,selected]);
  const [query, search] = useState('');
  const [menu, show] = useState(null);
  const [move, moveTo] = useState(null);
  const [folded, fold] = useState(() => new Set(doc.nodes.length > 32 ? doc.nodes.filter(n => n.parent).map(n => n.id) : []));
  const tree = useMemo(() => indexTree(doc.nodes), [doc.nodes]);
  const layout = useMemo(() => layoutTree(tree, folded), [tree, folded]);
  const node = tree.byId.get(selected);
  const source = node?.ref && (doc.id==='batches'?data.batches:data.records).find(r=>r.id===node.ref);
  const branch = tree.children.get(selected) ?? [];
  const [showAll, more] = useState(false);
  useEffect(()=>{ more(false); },[selected]);
  const parents = useMemo(()=>doc.nodes.filter(n=>canParent(tree.byId,selected,n.id))
    .map(n=><option key={n.id} value={n.id}>{nameOf(n)}</option>),[tree,selected]);
  const [size, resize] = useState({w:800,h:550});
  const [wide, toggle] = useState(false);
  const result = query.trim() && doc.nodes.filter(n => [nameOf(n), n.note, n.ref].join(' ').toLowerCase().includes(query.trim().toLowerCase())).slice(0, 25);

  function center(p, z = Math.max(.85, view.z)) {
    setView({ x:size.w/2-(p.x+width/2)*z, y:size.h/2-(p.y+height/2)*z, z });
  }
  function fit() {
    if (!layout.boxes.length) return;
    let x=Infinity, y=Infinity, r=-Infinity, b=-Infinity;
    for (const pos of layout.boxes) {
      x=Math.min(x,pos.x); y=Math.min(y,pos.y);
      r=Math.max(r,pos.x+width); b=Math.max(b,pos.y+height);
    }
    const z=clamp(Math.min(1.08, (size.w-52)/(r-x), (size.h-120)/(b-y)));
    setView({x:(size.w-(r+x)*z)/2, y:(size.h-(b+y)*z)/2, z});
  }
  const [locate, setLocate] = useState(null);
  useEffect(() => {
    if (locate === 'fit') fit();
    else if (locate && layout.points.has(locate)) center(layout.points.get(locate));
    if (locate) setLocate(null);
  }, [locate, layout]);
  useEffect(() => {
    let first = true;
    const observer = new ResizeObserver(([entry]) => {
      resize({w:entry.contentRect.width,h:entry.contentRect.height});
      if (first && target && tree.byId.has(target)) reveal(target);
      else setLocate('fit');
      first=false;
    });
    observer.observe(canvas.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);
  const zoom = (by, x=size.w/2, y=size.h/2) => setView(v => {
    const z=clamp(v.z*by);
    return { z, x:x-(x-v.x)*z/v.z, y:y-(y-v.y)*z/v.z };
  });
  useEffect(() => {
    const el=canvas.current;
    function wheel(e) {
      e.preventDefault();
      const box=el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY*.0015),e.clientX-box.left,e.clientY-box.top);
    }
    el.addEventListener('wheel', wheel, {passive:false});
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  function reveal(id) {
    const next = new Set(folded);
    for (let p=tree.byId.get(id)?.parent; p; p=tree.byId.get(p)?.parent) next.delete(p);
    fold(next); select(id); search(''); setLocate(id);
  }
  function toggleBranch(id, collapse = !folded.has(id)) {
    if (!tree.children.get(id)?.length) return;
    const next = new Set(folded);
    if (collapse) next.add(id);
    else next.delete(id);
    fold(next);
    select(id);
    setLocate(id);
  }
  const patch = (id, fields) => update({nodes:doc.nodes.map(n => n.id === id ? {...n,...fields} : n)});
  function add(parent='', pos) {
    const id=crypto.randomUUID();
    const next=new Set(folded);
    next.delete(parent); fold(next);
    update({nodes:[...doc.nodes,{id,parent,title:'新节点',note:'',...pos}]});
    select(id); show(null);
    if (!pos) setLocate(id);
    created.current=id;
  }
  function remove() {
    const nodes=doc.nodes.filter(n => n.id !== selected).map(n => n.parent === selected ? {...n,parent:node.parent} : n);
    update({nodes}); select(node.parent || nodes[0]?.id);
  }
  function world(e) {
    const rect=canvas.current.getBoundingClientRect();
    return {x:(e.clientX-rect.left-view.x)/view.z, y:(e.clientY-rect.top-view.y)/view.z};
  }
  function start(e, mode, id) {
    if (e.button !== 0) return;
    e.stopPropagation();
    show(null);
    if (id) select(id);
    canvas.current.setPointerCapture(e.pointerId);
    drag.current={mode,id,x:e.clientX,y:e.clientY,view,at:layout.points.get(id)};
  }
  function motion(e) {
    if (!drag.current) return;
    const {mode,id,x,y,view:v,at}=drag.current;
    const dx=e.clientX-x,dy=e.clientY-y;
    cancelAnimationFrame(frame.current);
    frame.current=requestAnimationFrame(() => {
      if (mode === 'pan') setView({...v,x:v.x+dx,y:v.y+dy});
      else moveTo({mode,id,...(mode === 'link' ? world(e) : {x:at.x+dx/v.z,y:at.y+dy/v.z})});
    });
  }
  function stop(e) {
    if (!drag.current) return;
    cancelAnimationFrame(frame.current);
    const {mode,id,x,y,at}=drag.current;
    drag.current=null; moveTo(null);
    const dx=e.clientX-x,dy=e.clientY-y;
    if (mode === 'pan') return;
    if (mode === 'node') {
      if (Math.hypot(dx,dy) > 3) patch(id,{x:Math.round(at.x+dx/view.z), y:Math.round(at.y+dy/view.z)});
      else if (view.z < .48) setLocate(id);
      return;
    }
    const p=world(e);
    const target=layout.boxes.findLast(b => p.x>=b.x && p.x<=b.x+width && p.y>=b.y && p.y<=b.y+height);
    if (target && target.id !== id) {
      if (canParent(tree.byId,target.id,id)) {
        patch(target.id,{parent:id,x:undefined,y:undefined});
        const next=new Set(folded); next.delete(id); fold(next); select(target.id);
      }
    } else add(id,Math.hypot(dx,dy)<6 ? undefined : {x:Math.round(p.x-width/2),y:Math.round(p.y)});
  }
  const {x,y,z}=view;
  const visible = (a,b=a) => Math.max(a.x,b.x)+width > (-x-80)/z && Math.min(a.x,b.x)<(size.w-x+80)/z &&
    Math.max(a.y,b.y)+height > (-y-80)/z && Math.min(a.y,b.y)<(size.h-y+80)/z;
  const position = p => move?.mode==='node' && p?.id===move.id ? move:p;
  const active = selected && layout.points.get(selected);
  return <div className={'board-pair'+(wide?' board-wide':'')}>
    <div className="panel board-left">
      <div className="board-tools">
        <div className="find-node"><Search size={16}/><input type="search" aria-label="搜索节点" placeholder={'搜索 '+doc.nodes.length+' 个节点'} value={query}
          onChange={e => search(e.target.value)} onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') search('');
            if (e.key === 'Enter' && result?.length) reveal(result[0].id);
          }} />
          {result && <div className="node-results panel">{result.length ? result.map(n =>
            <button key={n.id} onClick={() => reveal(n.id)}>{nameOf(n)}</button>) : '无匹配节点'}</div>}</div>
        <Button icon={Plus} onClick={() => add()}>节点</Button>
        <Button title="恢复自动布局" icon={RotateCcw} onClick={() => {
          update({nodes:doc.nodes.map(({x,y,...n}) => n)}); fold(new Set(doc.nodes.length>40 ? doc.nodes.filter(n=>n.parent).map(n=>n.id):[])); setLocate('fit');
        }}>整理</Button>
        <button className="icon-button" title={wide?'退出宽屏':'宽屏白板'} aria-label="切换宽屏" onClick={() => toggle(!wide)}><Expand size={18}/></button>
      </div>
      <div className="map-canvas" ref={canvas} onDoubleClick={e=>{
        const p=world(e);
        const hit=layout.boxes.find(b=>p.x>=b.x && p.x<=b.x+width && p.y>=b.y && p.y<=b.y+height);
        if (hit) {select(hit.id);focusTitle.current?.select();}
      }} onContextMenu={e => {
        e.preventDefault();
        const r=canvas.current.getBoundingClientRect();
        show({x:Math.min(e.clientX-r.left,r.width-160),y:Math.min(e.clientY-r.top,r.height-96),pos:world(e),id:e.target.closest('[data-node]')?.dataset.node});
      }} onPointerDown={e => start(e,'pan')} onPointerMove={motion} onPointerUp={stop}
        onPointerCancel={() => {cancelAnimationFrame(frame.current);drag.current=null;moveTo(null);}}
        style={{backgroundPosition:x+'px '+y+'px'}}>
        {!doc.nodes.length && <div className="canvas-empty">右键新建第一个节点</div>}
        <div className="map-world" style={{transform:'translate('+x+'px,'+y+'px) scale('+z+')', '--control-size': 26/z+'px', '--fold-offset': Math.min(13/z,17)+'px'}}>
          <svg width="1" height="1" aria-hidden="true">
            {layout.boxes.map(b => {
              const a=position(layout.points.get(b.parent)), p=position(b);
              return a && visible(a,p) && <path key={b.id} className={b.id===selected || b.parent===selected?'edge-on':''}
                d={edge(a.x+width/2,a.y+height,p.x+width/2,p.y)}/>;
            })}
            {move?.mode==='link' && active && <path className="edge-on" d={edge(active.x+width/2,active.y+height,move.x,move.y)}/>}
          </svg>
          {layout.boxes.map(b => {
            const pos=position(b);
            if (!visible(pos)) return null;
            const n=tree.byId.get(b.id), count=tree.children.get(n.id)?.length;
            return <div data-node={n.id} key={n.id} style={{left:pos.x,top:pos.y,width,height}}
              className={'map-node'+(!n.parent?' root-node':'')+(n.id===selected?' is-picked':'')}>
              <button className="node-label" title={nameOf(n)} onPointerDown={e => start(e,'node',n.id)}
                aria-pressed={n.id === selected} onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); reveal(n.id); focusTitle.current?.focus(); }
                  if (e.key === ' ') { e.preventDefault(); reveal(n.id); }
                  if (count && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                    e.preventDefault(); toggleBranch(n.id, e.key === 'ArrowLeft');
                  }
                }}>
                <strong>{nameOf(n)}</strong><small>{n.note || (count ? count+' 个子节点' : n.ref ? (n.title || n.ref) : '双击编辑')}</small>
              </button>
              {z>=.48 && count>0 && <button className="node-fold" aria-expanded={!folded.has(n.id)}
                aria-label={folded.has(n.id)?'展开分支':'折叠分支'} title={nameOf(n)+' · '+count+' 个子节点'} onPointerDown={e=>e.stopPropagation()}
                onClick={() => toggleBranch(n.id)}>
                <ChevronRight size={16} strokeWidth={2.4}/></button>}
              {z>=.48 && <button className="node-port" aria-label={'连接或新建子节点 · '+nameOf(n)} title="拖到空白处创建子节点，拖到节点上建立上下级"
                onPointerDown={e=>start(e,'link',n.id)} onClick={e=>{if (!e.detail) add(n.id);}}><Plus size={16}/></button>}
            </div>;
          })}
        </div>
        {z<.48 && <span className="overview-tip">点击节点放大编辑</span>}
        {menu && <div className="panel board-menu" style={{left:menu.x,top:menu.y}} onPointerDown={e=>e.stopPropagation()}>
          <button onClick={()=>add('',menu.pos)}>新建节点</button>
          {(menu.id || selected) && <button onClick={()=>add(menu.id || selected,menu.id ? undefined : menu.pos)}>新建子节点</button>}
        </div>}
        <div className="board-zoom" onPointerDown={e=>e.stopPropagation()}>
          <button title="缩小" onClick={()=>zoom(.8)}><Minus size={17}/></button>
          <button title="原始比例" onClick={()=>zoom(1/z)}>{Math.round(z*100)}%</button>
          <button title="放大" onClick={()=>zoom(1.25)}><Plus size={17}/></button>
          <button title="适应画布" onClick={fit}><Crosshair size={17}/>全图</button>
        </div>
      </div>
    </div>
    <aside className="panel node-inspector">
      {node ? <>
        <div className="studio-line"><h3>节点详情</h3>{node.ref ? <button className="text-action" onClick={()=>openRef(node.ref)}>查看原条目 ↗</button> :
          <button title="移除节点，子节点上移一级" className="icon-button" onClick={remove}><Trash2 size={16}/></button>}</div>
        <input ref={focusTitle} aria-label="节点标题" value={node.ref ? node.alias ?? node.title : node.title}
          onChange={e=>patch(node.id,{[node.ref?'alias':'title']:e.target.value})} placeholder={node.ref?'视图名称':'节点标题'} />
        {node.ref && <small>原条目 v{node.sourceVersion} · {node.title}</small>}
        {source && <details key={source.id} className="source-note"><Disclosure>查看原文摘要</Disclosure>
          {(source.objective || source.design || source.body || source.description || source.title).slice(0,650)}</details>}
        <select aria-label="上级节点" value={node.parent || ''} onChange={e=>{patch(node.id,{parent:e.target.value,x:undefined,y:undefined}); if(e.target.value) reveal(e.target.value);}}>
          <option value="">顶层节点</option>{parents}
        </select>
        <textarea rows={3} placeholder="补充说明或修改意见…" aria-label="节点说明" value={node.note ?? ''} onChange={e=>patch(node.id,{note:e.target.value})}/>
        <Button icon={Plus} onClick={()=>add(node.id)}>新建子节点</Button>
      </> : <Button icon={Plus} onClick={()=>add()}>新建节点</Button>}
      {children}
      {!children && !!branch.length && <div className="node-links">
        <strong>下级节点 · {branch.length}</strong>
        {branch.slice(0,showAll?branch.length:8).map(n=><button key={n.id} onClick={()=>reveal(n.id)}>
          <span>{nameOf(n)}</span><ChevronRight size={15}/></button>)}
        {branch.length>8 && <button onClick={()=>more(!showAll)}>{showAll?'收起':'查看更多'}</button>}
      </div>}
      <small>右键添加节点，拖动下方加号连线，滚轮缩放。拖动空白处平移。</small>
    </aside>
  </div>;
}
