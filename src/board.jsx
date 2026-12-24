import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Crosshair, Expand, Focus, Layers, Minus, MoreHorizontal, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { Button, Disclosure } from './ui.jsx';
import { branchDepth, branchPage, canParent, card, groupSize, indexTree, layoutBranch, layoutTree, nameOf, pathTo, revealPath } from './tree.js';

const clamp = n => Math.min(2.4, Math.max(.08, n));
function edge(x, y, a, b) {
  const d = Math.max(18, Math.abs(b - y) * .55);
  return 'M' + x + ',' + y + ' C' + x + ',' + (y+d) + ' ' + a + ',' + (b-d) + ' ' + a + ',' + b;
}
function stemEdge(a,b) {
  const x=a.x+card.width/2, y=a.y+card.height, end=b.y+card.height/2;
  const left=b.x-23, d=Math.min(10,Math.abs(left-x)/2)*Math.sign(left-x);
  return `M${x} ${y} V${b.stem-Math.abs(d)} Q${x} ${b.stem} ${x+d} ${b.stem} H${left-d} Q${left} ${b.stem} ${left} ${b.stem+10} V${end-10} q0 10 10 10 H${b.x}`;
}

function Trail({ path, root, focus, back, home, current, depth }) {
  const [popup, open] = useState('');
  const nav = useRef(null);
  useEffect(() => {
    if (!popup) return;
    const dismiss = e => { if (!nav.current?.contains(e.target)) open(''); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [popup]);
  const last=path.at(-1);
  const jump=n=>{open(''); if(n===last || n.id===root) current(n.id); else focus(n.id);};
  const [limit, show] = useState(3);
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([e])=>show(e.contentRect.width<490?1:e.contentRect.width<630?2:3));
    observer.observe(nav.current);
    return ()=>observer.disconnect();
  },[]);
  const earlier=path.slice(0,-limit);
  return <nav className="board-trail" ref={nav} aria-label="导图层级" onKeyDown={e=>{
    if(e.key==='Escape' && popup){e.stopPropagation();open('');nav.current.querySelector('[aria-expanded=true]')?.focus();}
  }} onClick={e=>{if(!e.target.closest('[aria-expanded]'))open('');}}>
    {root && <button title="返回上个视图 (Esc)" aria-label="返回上个视图" onClick={back}><ArrowLeft size={17}/></button>}
    <button className="trail-home" title={root?'恢复聚焦前的全图':'适应画布'} onClick={home}>全图</button>
    {!!earlier.length && <>
      <ChevronRight size={14}/>
      <button title="上级路径" aria-label="上级路径" aria-expanded={popup==='path'} onClick={()=>open(popup==='path'?'':'path')}><MoreHorizontal size={17}/></button>
      {popup==='path' && <div className="trail-popup panel">
        {earlier.map((n,i)=><button key={n.id} onClick={()=>jump(n)}><small>{i+1}</small>{nameOf(n)}</button>)}
      </div>}
    </>}
    <div className="trail-path">
      {path.slice(-limit).map(n=><span key={n.id}><ChevronRight size={14}/>
        <button title={nameOf(n)} aria-current={n===last?'location':undefined} className={n.id===root?'focus-root':''}
          onClick={()=>jump(n)}>{nameOf(n)}</button></span>)}
    </div>
    {depth && <button className="trail-depth" aria-label="局部展开" title="只调整所选节点的下级" aria-expanded={popup==='levels'}
      onClick={()=>open(popup==='levels'?'':'levels')}><Layers size={16}/><span>展开</span><ChevronDown size={14}/></button>}
    {popup==='levels' && depth && <div className="trail-popup levels-popup panel">
      <small>{nameOf(last)} · 下级</small>
      {[[1,'展开一层'],[2,'展开两层'],[Infinity,'展开所有层级'],[0,'收起下级']].map(([d,label])=>
        <button key={label} onClick={()=>depth(d)}>{label}</button>)}
    </div>}
    {depth && last.id!==root && <button className="trail-focus" title="聚焦分支 (F)" aria-label="聚焦分支" onClick={()=>focus(last.id)}>
      <Focus size={16}/><span>聚焦分支</span></button>}
    {root && <button className="trail-exit" aria-label="退出聚焦" title="退出聚焦，恢复原视图" onClick={home}><X size={16}/><span>退出聚焦</span></button>}
  </nav>;
}

function BranchPager({node, range, turn, inline}) {
  const {start,end,total}=range;
  const suffix=inline?' · '+nameOf(node):'';
  return <div className={inline?'node-pager':'branch-pager'} onPointerDown={e=>e.stopPropagation()} title={nameOf(node)}>
    <button disabled={!start} onClick={()=>turn(node.id,-1)} aria-label={'上一组下级'+suffix} title="上一组 (Page Up)"><ChevronLeft size={17}/></button>
    <span role="status">{start+1}–{end} / {total}</span>
    <button disabled={end>=total} onClick={()=>turn(node.id,1)} aria-label={'下一组下级'+suffix} title="下一组 (Page Down)"><ChevronRight size={17}/></button>
  </div>;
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
  const [rootId, setRoot] = useState('');
  const [pages, setPages] = useState(new Map());
  const history = useRef([]);
  const [size, resize] = useState({w:800,h:550});
  const [query, search] = useState('');
  const [menu, show] = useState(null);
  const [move, moveTo] = useState(null);
  const [folded, fold] = useState(() => new Set(doc.nodes.length > 32 ? doc.nodes.filter(n => n.parent).map(n => n.id) : []));
  const tree = useMemo(() => indexTree(doc.nodes), [doc.nodes]);
  const root = tree.byId.has(rootId) ? rootId : '';
  const {width,height} = root ? card : {width:184,height:78};
  // A short window can fit a third column even when the inspector stacks below.
  const columns = size.w >= 615 || (size.w >= 580 && size.h < 420) ? 3 : 2;
  const layout = useMemo(() => root ? layoutBranch(tree,root,folded,pages,columns)
    : layoutTree(tree,folded,doc.nodes.length>32), [tree,folded,root,pages,columns]);
  const node = tree.byId.get(selected);
  const path = pathTo(tree,selected);
  const scope = root ? path.slice(path.findIndex(n=>n.id===root)) : [];
  function pageOf(id) {
    const total=tree.children.get(id)?.length;
    const count=groupSize(root,id);
    if (root && !folded.has(id) && total>count) return branchPage(total,pages.get(id),count);
  }
  const paged = scope.findLast(n=>pageOf(n.id));
  const keyboardPage = paged && pageOf(paged.id);
  const range = pageOf(root);
  const localPage = pageOf(selected);
  const source = node?.ref && (doc.id==='batches'?data.batches:data.records).find(r=>r.id===node.ref);
  const branch = tree.children.get(selected) ?? [];
  const [showAll, more] = useState(false);
  useEffect(()=>{ more(false); },[selected]);
  const parents = useMemo(()=>doc.nodes.filter(n=>canParent(tree.byId,selected,n.id))
    .map(n=><option key={n.id} value={n.id}>{nameOf(n)}</option>),[tree,selected]);
  const [wide, toggle] = useState(false);
  const result = useMemo(()=>{
    const key=query.trim().toLowerCase();
    return key && doc.nodes.filter(n => [nameOf(n), n.note, n.ref].join(' ').toLowerCase().includes(key));
  },[doc.nodes,query]);
  const [hits, showHits]=useState(25);

  function center(p, z = Math.max(.85, view.z)) {
    setView({ x:size.w/2-(p.x+width/2)*z, y:size.h/2-(p.y+height/2)*z, z });
  }
  function fit(readable=false) {
    if (!layout.boxes.length) return;
    let x=Infinity, y=Infinity, r=-Infinity, b=-Infinity;
    for (const pos of layout.boxes) {
      x=Math.min(x,pos.x); y=Math.min(y,pos.y);
      r=Math.max(r,pos.x+width); b=Math.max(b,pos.y+height);
    }
    const z=clamp(Math.min(1.08, (size.w-(root?62:52))/(r-x), (size.h-78)/(b-y)));
    const anchor=layout.points.get(selected);
    const oneLevel=root && layout.boxes.every(p=>!p.parent || p.parent===root);
    if(readable && z<.73 && anchor && !oneLevel) {
      const scale=.84;
      setView({x:size.w/2-(anchor.x+width/2)*scale,y:32-anchor.y*scale,z:scale});
    } else setView({x:(size.w-(r+x)*z)/2+(root?6:0), y:(size.h-36-(b+y)*z)/2, z});
  }
  const [locate, setLocate] = useState(null);
  useLayoutEffect(() => {
    if (locate?.fit) fit(!!root);
    else if (locate && layout.points.has(locate)) center(layout.points.get(locate));
    if (locate) setLocate(null);
  }, [locate, layout]);
  useEffect(() => {
    let first = true;
    const observer = new ResizeObserver(([entry]) => {
      resize({w:entry.contentRect.width,h:entry.contentRect.height});
      if (first && target && tree.byId.has(target)) reveal(target);
      else setLocate({fit:true});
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
  function dismiss() {
    show(null); search('');
    canvas.current?.focus({preventScroll:true});
  }
  function focusBranch(id, pick=id) {
    if (!tree.byId.has(id)) return;
    if (root!==id) {
      // Keep the original map even after a long session of drilling in and out.
      if(history.current.length===32) history.current.splice(1,1);
      history.current.push({root,folded,pages,selected,view,size});
    }
    const next=revealPath(tree,branchDepth(tree,folded,id,1),new Map(),pick,id);
    dismiss(); setRoot(id); fold(next.folded); setPages(next.pages); select(pick); setLocate({fit:true});
  }
  function restore(all=false) {
    dismiss();
    const frames=history.current;
    if(all) frames.splice(1);
    let prev=frames.pop();
    while(prev?.root && !tree.byId.has(prev.root)) prev=frames.pop();
    if (!prev) { setRoot(''); setLocate({fit:true}); return; }
    const pick=tree.byId.has(prev.selected) ? prev.selected : prev.root || tree.children.get('')?.[0]?.id;
    setRoot(prev.root); select(pick); fold(prev.folded); setPages(prev.pages);
    if(prev.size.w===size.w && prev.size.h===size.h) setView(prev.view);
    else setLocate({fit:true});
  }
  function reveal(id) {
    const n=tree.byId.get(id);
    if(!n) return;
    if (root && !pathTo(tree,id).some(p=>p.id===root)) {
      return focusBranch(tree.children.has(id)?id:n.parent || id,id);
    }
    const next=revealPath(tree,folded,pages,id,root);
    fold(next.folded); setPages(next.pages); select(id); dismiss();
    setLocate(root && n.parent ? {fit:true} : id);
  }
  function turnPage(id,delta) {
    const next=new Map(pages);
    next.set(id,pageOf(id).page+delta);
    setPages(next); select(id); dismiss(); setLocate({fit:true});
  }
  function depth(level) {
    fold(branchDepth(tree,folded,selected,level));
    dismiss(); setLocate(root?{fit:true}:selected);
  }
  function toggleBranch(id, collapse = !folded.has(id)) {
    if (!tree.children.get(id)?.length) return;
    const next = new Set(folded);
    if (collapse) next.add(id);
    else next.delete(id);
    fold(next);
    select(id);
    setLocate(root?{fit:true}:id);
  }
  // Recover after edits, a version restore or a refreshed project projection.
  useLayoutEffect(()=>{
    if(rootId && !root) { restore(true); return; }
    if(!doc.nodes.length || layout.points.has(selected)) return;
    if(node && (!root || path.some(p=>p.id===root))) {
      const next=revealPath(tree,folded,pages,selected,root);
      fold(next.folded); setPages(next.pages); setLocate(root?{fit:true}:selected);
    } else {
      select(root || tree.children.get('')?.[0]?.id);
      setLocate({fit:true});
    }
  },[tree,rootId,selected,layout]);
  function navigate(e) {
    if(e.defaultPrevented || e.nativeEvent.isComposing || e.target.closest('input,textarea,select,[contenteditable]') ||
      e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || drag.current) return;
    if(e.key==='Escape' && (menu || query)) dismiss();
    else if(e.key==='Escape' && root) restore();
    else if(e.key.toLowerCase()==='f' && branch.length && selected!==root) focusBranch(selected);
    else if(e.key==='PageDown' && keyboardPage && keyboardPage.end<keyboardPage.total) turnPage(paged.id,1);
    else if(e.key==='PageUp' && keyboardPage?.start) turnPage(paged.id,-1);
    else return;
    e.preventDefault();
  }
  const patch = (id, fields) => update({nodes:doc.nodes.map(n => n.id === id ? {...n,...fields} : n)});
  function add(parent='', pos) {
    const id=crypto.randomUUID();
    const next=new Set(folded);
    next.delete(parent); fold(next);
    update({nodes:[...doc.nodes,{id,parent,title:'新节点',note:'',...(!root && pos)}]});
    select(id); show(null);
    if (root || !pos) setLocate(root?{fit:true}:id);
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
  return <div className={'board-pair'+(wide?' board-wide':'')} onKeyDown={navigate}>
    <div className="panel board-left">
      <div className="board-tools">
        <div className="find-node" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) search('');}}>
          <Search size={16}/><input type="search" aria-label="搜索节点" placeholder={'搜索 '+doc.nodes.length+' 个节点'} value={query}
          onChange={e => {search(e.target.value); showHits(25);}} onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
            if (e.key === 'Enter' && result?.length) reveal(result[0].id);
          }} />
          {result && <div className="node-results panel">{result.length ? <>
            <small>全图 · {result.length} 项匹配</small>
            {result.slice(0,hits).map(n=>{
              const route=pathTo(tree,n.id), count=tree.children.get(n.id)?.length;
              const location=route.slice(0,-1).map(nameOf).join(' › ') || '顶层节点';
              return <button key={n.id} onClick={() => reveal(n.id)} title={location+' › '+nameOf(n)}>{nameOf(n)}
                {count && <b>{count} 个子节点</b>}
                <small>{root && !route.some(p=>p.id===root) && '其他分支 · '}{location}</small>
              </button>;
            })}
            {hits<result.length && <button onClick={()=>showHits(hits+25)}>显示更多匹配</button>}
          </> : '无匹配节点'}</div>}</div>
        <Button icon={Plus} onClick={() => add(root ? selected : '')}>{root?'子节点':'节点'}</Button>
        {!root && <Button title="恢复自动布局" icon={RotateCcw} onClick={() => {
          update({nodes:doc.nodes.map(({x,y,...n}) => n)}); fold(new Set(doc.nodes.length>32 ? doc.nodes.filter(n=>n.parent).map(n=>n.id):[]));
          select(tree.children.get('')?.[0]?.id); setLocate({fit:true});
        }}>整理</Button>}
        <button className="icon-button" title={wide?'退出宽屏':'宽屏白板'} aria-label="切换宽屏" onClick={() => toggle(!wide)}><Expand size={18}/></button>
      </div>
      {!!node && <Trail path={path} root={root} focus={focusBranch} back={()=>restore()} home={()=>restore(true)}
        current={reveal} depth={branch.length ? depth : null}/>}
      <div className={'map-canvas'+(root?' branch-canvas':'')+(z<.78?' mini-canvas':'')} ref={canvas} tabIndex={-1} onDoubleClick={e=>{
        if(e.target.closest('.board-zoom,.board-menu,.branch-pager,.node-pager,.node-fold,.node-port,.node-focus')) return;
        const p=world(e);
        const hit=layout.boxes.find(b=>p.x>=b.x && p.x<=b.x+width && p.y>=b.y && p.y<=b.y+height);
        if (hit) {select(hit.id);focusTitle.current?.select();}
      }} onContextMenu={e => {
        e.preventDefault();
        const r=canvas.current.getBoundingClientRect();
        show({x:Math.min(e.clientX-r.left,r.width-160),y:Math.min(e.clientY-r.top,r.height-140),pos:world(e),id:e.target.closest('[data-node]')?.dataset.node});
      }} onPointerDown={e => start(e,'pan')} onPointerMove={motion} onPointerUp={stop}
        onPointerCancel={() => {cancelAnimationFrame(frame.current);drag.current=null;moveTo(null);}}
        style={{backgroundPosition:x+'px '+y+'px'}}>
        {!doc.nodes.length && <div className="canvas-empty">右键新建第一个节点</div>}
        <div className="map-world" style={{transform:'translate('+x+'px,'+y+'px) scale('+z+')', '--control-size': 26/z+'px', '--fold-offset': Math.min(13/z,17)+'px'}}>
          <svg width="1" height="1" aria-hidden="true">
            {layout.boxes.map(b => {
              const a=position(layout.points.get(b.parent)), p=position(b);
              return a && visible(a,p) && <path key={b.id} className={b.id===selected || b.parent===selected?'edge-on':''}
                d={b.stem!=null?stemEdge(a,b):edge(a.x+width/2,a.y+height,p.x+width/2,p.y)}/>;
            })}
            {move?.mode==='link' && active && <path className="edge-on" d={edge(active.x+width/2,active.y+height,move.x,move.y)}/>}
          </svg>
          {layout.boxes.map(b => {
            const pos=position(b);
            if (!visible(pos)) return null;
            const n=tree.byId.get(b.id), count=tree.children.get(n.id)?.length;
            const inline=n.id!==root && pageOf(n.id);
            return <div data-node={n.id} key={n.id} style={{left:pos.x,top:pos.y,width,height}}
              className={'map-node'+(!n.parent || n.id===root?' root-node':'')+(n.id===selected?' is-picked':'')}>
              <button className="node-label" title={nameOf(n)} onPointerDown={e => start(e,root?'pan':'node',n.id)}
                aria-pressed={n.id === selected} onKeyDown={e => {
                  if (e.key.toLowerCase()==='f' && !e.ctrlKey && !e.altKey && !e.metaKey && count && n.id!==root) {
                    e.preventDefault(); focusBranch(n.id);
                  }
                  if (e.key === 'Enter') { e.preventDefault(); reveal(n.id); focusTitle.current?.focus(); }
                  if (e.key === ' ') { e.preventDefault(); reveal(n.id); }
                  if (count && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                    e.preventDefault(); toggleBranch(n.id, e.key === 'ArrowLeft');
                  }
                }}>
                {inline && <span className="pager-space"/>}
                {root && !inline && b.index!=null && <small><b>{String(b.index+1).padStart(2,'0')}</b>
                  {count ? count+' 个子节点' : n.note || (n.ref ? '关联条目' : '双击编辑')}</small>}
                <strong>{nameOf(n)}</strong>
                {(!root || n.id===root) && <small>{count ? count+' 个子节点' : n.note || (n.ref ? '关联条目' : '双击编辑')}</small>}
              </button>
              {inline && <BranchPager inline node={n} range={inline} turn={turnPage}/>}
              {z>=.48 && count>0 && <button className="node-fold" aria-expanded={!folded.has(n.id)}
                aria-label={folded.has(n.id)?'展开分支':'折叠分支'} title={nameOf(n)+' · '+count+' 个子节点'} onPointerDown={e=>e.stopPropagation()}
                onClick={() => toggleBranch(n.id)}>
                <ChevronRight size={16} strokeWidth={2.4}/></button>}
              {z>=.48 && count>0 && n.id!==root && <button className="node-focus" aria-label={'聚焦 · '+nameOf(n)} title="聚焦此分支 (F)"
                onPointerDown={e=>e.stopPropagation()} onClick={()=>focusBranch(n.id)}><Focus size={16}/></button>}
              {!root && z>=.48 && <button className="node-port" aria-label={'连接或新建子节点 · '+nameOf(n)} title="拖到空白处创建子节点，拖到节点上建立上下级"
                onPointerDown={e=>start(e,'link',n.id)} onClick={e=>{if (!e.detail) add(n.id);}}><Plus size={16}/></button>}
            </div>;
          })}
        </div>
        {z<.48 && <span className="overview-tip">{root?'双击节点编辑':'点击节点放大编辑'}</span>}
        {menu && <div className="panel board-menu" style={{left:menu.x,top:menu.y}} onPointerDown={e=>e.stopPropagation()}>
          {!root && <button onClick={()=>add('',menu.pos)}>新建节点</button>}
          {(menu.id || selected) && <button onClick={()=>add(menu.id || selected,menu.id ? undefined : menu.pos)}>新建子节点</button>}
          {tree.children.has(menu.id || selected) && (menu.id || selected)!==root &&
            <button onClick={()=>focusBranch(menu.id || selected)}>聚焦分支</button>}
        </div>}
        <div className="board-zoom" onPointerDown={e=>e.stopPropagation()}>
          <button title="缩小" onClick={()=>zoom(.8)}><Minus size={17}/></button>
          <button title="原始比例" onClick={()=>zoom(1/z)}>{Math.round(z*100)}%</button>
          <button title="放大" onClick={()=>zoom(1.25)}><Plus size={17}/></button>
          <button title="适应画布" onClick={()=>fit()}><Crosshair size={17}/><span>{root?'适应':'全图'}</span></button>
        </div>
        {range && <BranchPager node={tree.byId.get(root)} range={range} turn={turnPage}/>}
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
      {!children && !!branch.length && <div key={selected+'-'+localPage?.page} className="node-links">
        <strong>下级节点 · {localPage && !showAll ? (localPage.start+1)+'–'+localPage.end+' / ' : ''}{branch.length}</strong>
        {branch.slice(showAll?0:localPage?.start ?? 0,showAll?branch.length:localPage?.end ?? 8).map(n=><button key={n.id} onClick={()=>reveal(n.id)}>
          <span>{nameOf(n)}</span><ChevronRight size={15}/></button>)}
        {(localPage || branch.length>8) && <button onClick={()=>more(!showAll)}>{showAll?'收起':'查看更多'}</button>}
      </div>}
      <small>{root?'聚焦时自动排版。按 Esc 返回，退出聚焦后可拖动节点或连线。':'右键添加节点，拖动下方加号连线。选中分支按 F 聚焦，滚轮缩放。'}</small>
    </aside>
  </div>;
}
