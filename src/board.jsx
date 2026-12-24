import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Crosshair, Expand, Focus, Image, Layers, Minus, MoreHorizontal, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { Button, Disclosure, Modal } from './ui.jsx';
import { branchDepth, branchPage, canParent, card, clearOverlaps, dragPosition, fullSlots, groupSize, hitNode, indexTree, layoutBranch, layoutTree, nameOf, pathTo, revealPath, tile } from './tree.js';
import { boardImages, previewSize } from './board-images.js';

const clamp = n => Math.min(2.4, Math.max(.08, n));
function edge(x, y, a, b) {
  const d = Math.max(18, Math.abs(b - y) * .55);
  return 'M' + x + ',' + y + ' C' + x + ',' + (y+d) + ' ' + a + ',' + (b-d) + ' ' + a + ',' + b;
}
function stemEdge(a,b) {
  const x=a.x+a.width/2, y=a.y+a.height, end=b.y+b.height/2;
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

function Picture({item,measure}) {
  const [broken, setBroken]=useState(false);
  if(broken) return <span className="picture-error">图片未能加载</span>;
  return <img src={item.src} alt={item.label} decoding="async" draggable={false}
    onLoad={e=>measure?.(item.src,e.currentTarget)} onError={()=>setBroken(true)}/>;
}

function NodeGallery({items,index,turn,measure}) {
  const [large,open]=useState(false);
  const item=items[index];
  const controls=<div className="picture-controls">
    <span title={item.label}>{item.label}</span>
    {items.length>1 && <>
      <button aria-label="上一张节点图片" disabled={!index} onClick={()=>turn(index-1)}><ChevronLeft size={16}/></button>
      <small>{index+1} / {items.length}</small>
      <button aria-label="下一张节点图片" disabled={index===items.length-1} onClick={()=>turn(index+1)}><ChevronRight size={16}/></button>
    </>}
  </div>;
  return <section className="node-gallery" aria-label="节点图片">
    <button onClick={()=>open(true)} aria-label="放大节点图片" className="gallery-picture" title="放大查看">
      <Picture key={item.src} item={item} measure={measure}/><Expand size={17}/>
    </button>
    {items.length>1 && controls}
    {large && <Modal className="node-lightbox" title="节点图片" onClose={()=>open(false)}>
      <Picture key={item.src} item={item} measure={measure}/>{controls}
    </Modal>}
  </section>;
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
  const changedInFocus = useRef('');
  const [size, resize] = useState({w:800,h:550});
  const [query, search] = useState('');
  const [menu, show] = useState(null);
  const [move, moveTo] = useState(null);
  const [feedback, inform] = useState('');
  useEffect(()=>{
    if(!feedback) return;
    const timer=setTimeout(()=>inform(''),2400);
    return ()=>clearTimeout(timer);
  },[feedback]);
  const [folded, fold] = useState(() => new Set(doc.nodes.length > 32 ? doc.nodes.filter(n => n.parent).map(n => n.id) : []));
  const [surroundings,preserve]=useState(null);
  const tree = useMemo(() => indexTree(doc.nodes), [doc.nodes]);
  const root = tree.byId.has(rootId) ? rootId : '';
  const base=root?card:tile;
  const images=useMemo(()=>boardImages(doc,data),[doc.nodes,doc.columns,doc.id,data.records,data.batches,data.project.id]);
  const [expanded, expand]=useState(new Set());
  const [indices,setIndex]=useState(new Map());
  const natural=useRef(new Map());
  const [measured,refreshSizes]=useState(0);
  function measure(src,image) {
    if(!image.naturalWidth || !image.naturalHeight || natural.current.has(src)) return;
    natural.current.set(src,{width:image.naturalWidth,height:image.naturalHeight});
    if(expanded.size) {
      refreshSizes(v=>v+1);
      if(expanded.has(selected) && images.get(selected)?.[pictureIndex(selected)]?.src===src)
        setLocate({picture:selected});
    }
  }
  const pictureIndex=id=>Math.min(indices.get(id) ?? 0,(images.get(id)?.length ?? 1)-1);
  const sizes=useMemo(()=>{
    const result=new Map();
    for(const id of expanded) {
      const item=images.get(id)?.[pictureIndex(id)];
      if(item) result.set(id,previewSize(base,natural.current.get(item.src)));
    }
    return result;
  },[base,images,expanded,indices,measured]);
  // A short window can fit a third column even when the inspector stacks below.
  const columns = size.w >= 615 || (size.w >= 580 && size.h < 420) ? 3 : 2;
  const globalFolded=root ? history.current[0]?.folded ?? folded : folded;
  const slot=useMemo(()=>fullSlots(tree,globalFolded,doc.nodes.length>32),[tree,globalFolded]);
  const layout = useMemo(() => {
    const boxes=root ? layoutBranch(tree,root,folded,pages,columns,sizes)
      : layoutTree(tree,folded,doc.nodes.length>32,sizes);
    const outside=!root && !sizes.size && surroundings?.folded===folded ? surroundings.points : null;
    return clearOverlaps(boxes,tree,root?slot:null,sizes,outside);
  }, [tree,folded,root,pages,columns,slot,sizes,surroundings]);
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
    setView({ x:size.w/2-(p.x+p.width/2)*z, y:(size.h-36)/2-(p.y+p.height/2)*z, z });
  }
  function fit(readable=false,picture=false) {
    if (!layout.boxes.length) return;
    let x=Infinity, y=Infinity, r=-Infinity, b=-Infinity;
    for (const pos of layout.boxes) {
      x=Math.min(x,pos.x); y=Math.min(y,pos.y);
      r=Math.max(r,pos.x+pos.width); b=Math.max(b,pos.y+pos.height);
    }
    const z=clamp(Math.min(1.08, (size.w-(root?62:52))/(r-x), (size.h-90)/(b-y)));
    const anchor=layout.points.get(selected);
    const oneLevel=root && layout.boxes.every(p=>!p.parent || p.parent===root);
    if(picture && z<.7) return false;
    if(readable && z<.73 && anchor && (!oneLevel || sizes.size || anchor.manual)) {
      const scale=.84;
      setView({x:size.w/2-(anchor.x+anchor.width/2)*scale,y:32-anchor.y*scale,z:scale});
    } else setView({x:(size.w-(r+x)*z)/2+(root?6:0), y:(size.h-48-(b+y)*z)/2, z});
    return true;
  }
  const [locate, setLocate] = useState(null);
  const beforePreview=useRef(null);
  function togglePicture(id) {
    const next=new Set(expanded);
    if(!next.size) beforePreview.current={view,root,size,pages,folded};
    if(next.has(id)) next.delete(id); else next.add(id);
    select(id); expand(next); show(null);
    const prior=beforePreview.current;
    if(!next.size && prior?.root===root && prior.size===size && prior.pages===pages && prior.folded===folded) {
      setView(prior.view); beforePreview.current=null;
    } else setLocate({picture:id});
  }
  useLayoutEffect(() => {
    if (locate?.fit) fit(!!root);
    else if(locate?.picture && layout.points.has(locate.picture) && !(root && fit(false,true))) {
      const box=layout.points.get(locate.picture);
      const scale=clamp(Math.min(Math.max(.85,view.z),(size.w-48)/box.width,(size.h-85)/box.height));
      const keep=(v,start,extent,max)=>Math.min(Math.max(v,22-start*scale),max-(start+extent)*scale);
      setView({z:scale,x:keep(view.x,box.x,box.width,size.w-22),y:keep(view.y,box.y,box.height,size.h-60)});
    }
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
      if(drag.current) return;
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
      // Reserve the full map's other branches for the return trip without
      // persisting positions on nodes the user never touched.
      const outside=new Map();
      if(!root && !expanded.size) {
        for(const p of layout.boxes) {
          if(canParent(tree.byId,id,p.id)) outside.set(p.id,p);
        }
      }
      history.current.push({root,folded,pages,selected,view,size,expanded,outside});
    }
    expand(new Set());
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
    expand(prev.expanded);
    if(!prev.root && changedInFocus.current) {
      const id=changedInFocus.current;
      changedInFocus.current='';
      if(tree.byId.has(id)) {
        const visible=revealPath(tree,prev.folded,prev.pages,id);
        preserve({folded:visible.folded,points:prev.outside});
        setRoot('');select(id);fold(visible.folded);
        setPages(prev.pages);setView(prev.view);setLocate(id);
        return;
      }
    }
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
    if(e.target.closest('dialog')) return;
    if(e.key==='Escape' && drag.current) { e.preventDefault(); cancelDrag(); return; }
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
    const fresh={id,parent,title:'新节点',note:''};
    const nodes=[...doc.nodes,fresh];
    const added=indexTree(nodes);
    const next=revealPath(added,folded,pages,id,root);
    fold(next.folded);setPages(next.pages);
    if(root) {
      changedInFocus.current=id;
      if(pos) {
        const at=layoutBranch(added,root,next.folded,next.pages,columns,sizes).points.get(id);
        const home=fullSlots(added,globalFolded,nodes.length>32)(id);
        Object.assign(fresh,dragPosition(home,pos.x-at.x,pos.y-at.y,doc.nodes));
      }
    } else if(pos) Object.assign(fresh,pos);
    update({nodes});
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
    if (e.button !== 0 || drag.current) return;
    e.stopPropagation();
    show(null);
    if (id) select(id);
    canvas.current.setPointerCapture(e.pointerId);
    drag.current={mode,id,pointer:e.pointerId,x:e.clientX,y:e.clientY,view,at:layout.points.get(id)};
    if(mode==='link') inform('');
  }
  function cancelDrag() {
    const pointer=drag.current?.pointer;
    cancelAnimationFrame(frame.current);
    drag.current=null; moveTo(null);
    if(pointer!=null && canvas.current?.hasPointerCapture(pointer)) canvas.current.releasePointerCapture(pointer);
  }
  function linkTarget(point,id) {
    const hit=hitNode(layout.boxes,point,9/view.z);
    if(!hit) return {};
    const blocked=hit.id===id ? '不能连接节点自身' :
      !canParent(tree.byId,hit.id,id) ? '不能把上级连到自己的下级' :
      tree.byId.get(hit.id).parent===id ? '已经是直接下级' : '';
    return {hit,blocked};
  }
  function motion(e) {
    if (e.pointerId!==drag.current?.pointer) return;
    const {mode,id,x,y,view:v,at}=drag.current;
    const dx=e.clientX-x,dy=e.clientY-y;
    cancelAnimationFrame(frame.current);
    frame.current=requestAnimationFrame(() => {
      if (mode === 'pan') setView({...v,x:v.x+dx,y:v.y+dy});
      else if (mode==='link') {
        const p=world(e);
        moveTo({mode,id,...p,...linkTarget(p,id)});
      } else moveTo({...at,mode,id,x:at.x+dx/v.z,y:at.y+dy/v.z});
    });
  }
  function stop(e) {
    if (e.pointerId!==drag.current?.pointer) return;
    const {mode,id,x,y,at,view:v}=drag.current;
    cancelDrag();
    const dx=e.clientX-x,dy=e.clientY-y;
    if (mode === 'pan') return;
    const bounds=canvas.current.getBoundingClientRect();
    if(!tree.byId.has(id) || e.clientX<bounds.left || e.clientX>bounds.right || e.clientY<bounds.top || e.clientY>bounds.bottom) return;
    if (mode === 'node') {
      if (Math.hypot(dx,dy) > 3) {
        const home=!root && sizes.size===0 ? at : slot(id);
        patch(id,dragPosition(home,dx/v.z,dy/v.z,doc.nodes));
        if(root) changedInFocus.current=id;
      }
      else if (view.z < .48) setLocate(id);
      return;
    }
    if(Math.hypot(dx,dy)<6) return add(id);
    const p=world(e);
    const {hit,blocked}=linkTarget(p,id);
    if(blocked) {inform(blocked);return;}
    if(!hit) return add(id,{x:Math.round(p.x-base.width/2),y:Math.round(p.y)});
    const nodes=doc.nodes.map(n=>n.id===hit.id ? {...n,parent:id,x:undefined,y:undefined} : n);
    const next=revealPath(indexTree(nodes),folded,pages,hit.id,root);
    if(root) changedInFocus.current=hit.id;
    update({nodes});fold(next.folded);setPages(next.pages);select(hit.id);
    setLocate(root?{fit:true}:hit.id);
  }
  const {x,y,z}=view;
  const visible = (a,b=a) => Math.max(a.x+a.width,b.x+b.width) > (-x-80)/z && Math.min(a.x,b.x)<(size.w-x+80)/z &&
    Math.max(a.y+a.height,b.y+b.height) > (-y-80)/z && Math.min(a.y,b.y)<(size.h-y+32)/z;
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
        if(e.target.closest('.board-zoom,.board-menu,.branch-pager,.node-pager,.node-fold,.node-port,.node-focus,.node-picture')) return;
        const p=world(e);
        const hit=hitNode(layout.boxes,p);
        if (hit) {select(hit.id);focusTitle.current?.select();}
      }} onContextMenu={e => {
        e.preventDefault();
        const r=canvas.current.getBoundingClientRect();
        show({x:Math.min(e.clientX-r.left,r.width-160),y:Math.min(e.clientY-r.top,r.height-140),pos:world(e),id:e.target.closest('[data-node]')?.dataset.node});
      }} onPointerDown={e => start(e,'pan')} onPointerMove={motion} onPointerUp={stop}
        onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
        style={{backgroundPosition:x+'px '+y+'px'}}>
        {!doc.nodes.length && <div className="canvas-empty">右键新建第一个节点</div>}
        <div className="map-viewport">
        <div className="map-world" style={{transform:'translate('+x+'px,'+y+'px) scale('+z+')', '--control-size': 26/z+'px', '--fold-offset': Math.min(13/z,17)+'px'}}>
          <svg width="1" height="1" aria-hidden="true">
            {layout.boxes.map(b => {
              const a=position(layout.points.get(b.parent)), p=position(b);
              return a && visible(a,p) && <path key={b.id} className={b.id===selected || b.parent===selected?'edge-on':''}
                d={b.stem!=null && !a.manual && !p.manual && !a.mode && !p.mode ? stemEdge(a,p)
                  :edge(a.x+a.width/2,a.y+a.height,p.x+p.width/2,p.y)}/>;
            })}
            {move?.mode==='link' && active && <path className={'edge-guide'+(move.blocked?' blocked':'')}
              d={edge(active.x+active.width/2,active.y+active.height,
                move.hit && !move.blocked ? move.hit.x+move.hit.width/2 : move.x,
                move.hit && !move.blocked ? move.hit.y : move.y)}/>}
          </svg>
          {layout.boxes.map(b => {
            const pos=position(b);
            if (!visible(pos)) return null;
            const n=tree.byId.get(b.id), count=tree.children.get(n.id)?.length;
            const inline=n.id!==root && pageOf(n.id);
            const pictures=images.get(n.id);
            const picture=pictures?.[pictureIndex(n.id)];
            const large=sizes.has(n.id);
            return <div data-node={n.id} key={n.id} style={{left:pos.x,top:pos.y,width:pos.width,height:pos.height,'--label-height':base.height+'px'}}
              className={'map-node'+(!n.parent || n.id===root?' root-node':'')+(n.id===selected?' is-picked':'')+
                (move?.hit?.id===n.id ? move.blocked?' link-blocked':' link-target':'')+
                (pos.mode?' is-dragging':'')+(picture?large?' picture-open':' has-picture':'')}>
              <button className="node-label" title={nameOf(n)} onPointerDown={e => start(e,'node',n.id)}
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
              {picture && <button className="node-picture" aria-expanded={large} title={large?'收起图片':'在节点上展开图片'}
                aria-label={(large?'收起图片 · ':'展开图片 · ')+nameOf(n)} onPointerDown={e=>e.stopPropagation()}
                onClick={()=>togglePicture(n.id)}>
                {z>=.48 || large || n.id===selected ? <Picture key={picture.src} item={picture} measure={measure}/> : <Image size={34}/>}
                {pictures.length>1 && <b>{pictureIndex(n.id)+1}/{pictures.length}</b>}
              </button>}
              {inline && <BranchPager inline node={n} range={inline} turn={turnPage}/>}
              {z>=.48 && count>0 && <button className="node-fold" aria-expanded={!folded.has(n.id)}
                aria-label={folded.has(n.id)?'展开分支':'折叠分支'} title={nameOf(n)+' · '+count+' 个子节点'} onPointerDown={e=>e.stopPropagation()}
                onClick={() => toggleBranch(n.id)}>
                <ChevronRight size={16} strokeWidth={2.4}/></button>}
              {z>=.48 && count>0 && n.id!==root && <button className="node-focus" aria-label={'聚焦 · '+nameOf(n)} title="聚焦此分支 (F)"
                onPointerDown={e=>e.stopPropagation()} onClick={()=>focusBranch(n.id)}><Focus size={16}/></button>}
              {z>=.48 && <button className="node-port" aria-label={'连接或新建子节点 · '+nameOf(n)} title="点击添加下级，拖到另一个节点使其成为下级"
                onPointerDown={e=>start(e,'link',n.id)} onClick={e=>{if (!e.detail) add(n.id);}}><Plus size={16}/></button>}
            </div>;
          })}
        </div></div>
        {move?.mode==='link' ? <span className="overview-tip">{move.blocked ||
          (move.hit ? '松开将「'+nameOf(tree.byId.get(move.hit.id))+'」设为下级' : '拖到节点设为下级，松在空白处新建 · Esc 取消')}</span> :
          (feedback || z<.48) && <span className="overview-tip" role="status">{feedback || '点击节点放大编辑'}</span>}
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
        {images.has(selected) && <NodeGallery key={selected} items={images.get(selected)} index={pictureIndex(selected)}
          turn={index=>{setIndex(new Map(indices).set(selected,index));if(expanded.has(selected))setLocate({picture:selected});}} measure={measure}/>}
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
      <small>{root?'拖动标题调整位置，从加号拉线设置下级。改动同步到全图，按 Esc 返回。':'右键添加节点，拖动下方加号连线。选中分支按 F 聚焦，滚轮缩放。'}</small>
    </aside>
  </div>;
}
