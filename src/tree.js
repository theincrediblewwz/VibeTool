export const nameOf = node => node?.alias || node?.title || '未命名节点';

export function indexTree(nodes) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const children = new Map();
  for (const n of nodes) {
    const key = n.parent || '';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(n);
  }
  return { byId, children };
}

export function canParent(byId, id, parent) {
  for (let key = parent; key; key = byId.get(key)?.parent) if (key === id) return false;
  return true;
}

// Measure one subtree at a time. Off-screen culling is independent of the layout.
// Coordinates from manual drags are world units, independent of zoom and pan.
export const tile = {width:184,height:78};
export function layoutTree(tree, folded, stackRoots = false, sizes = new Map()) {
  const points = new Map(), boxes = [];
  const roots = tree.children.get('') ?? [];
  const stack = stackRoots && roots.length > 1 && roots.length <= 4;
  let top = 0;
  // Only open branches contribute to a row's height. Descendants reserve
  // their whole span, including extra space for a wide image on the parent.
  for (const forest of stack ? roots.map(n=>[n]) : [roots]) {
    const heights = [], spans = new Map();
    const children = id => folded.has(id) ? [] : tree.children.get(id) ?? [];
    function measure(n, depth) {
      const {width,height} = sizes.get(n.id) ?? tile;
      heights[depth] = Math.max(heights[depth] ?? 0,height);
      let sum = 0;
      for (const child of children(n.id)) sum += measure(child,depth+1);
      const span = Math.max(width+24,sum);
      spans.set(n.id,span);
      return span;
    }
    let total = 0;
    for (const n of forest) total += measure(n,0);
    const rows = heights.map(h=>{ const y=top; top+=h+61; return y; });
    function visit(n,depth,left) {
      const {width,height} = sizes.get(n.id) ?? tile;
      const list=children(n.id);
      const span=spans.get(n.id);
      const autoX=left+(span-24-width)/2, autoY=rows[depth];
      const pos={id:n.id,parent:n.parent,width,height,autoX,autoY,x:n.x ?? autoX,y:n.y ?? autoY};
      points.set(n.id,pos);
      boxes.push(pos);
      let next=left+(span-list.reduce((w,c)=>w+spans.get(c.id),0))/2;
      for (const child of list) {
        visit(child,depth+1,next);
        next+=spans.get(child.id);
      }
    }
    let x = stack ? (208-total)/2 : 0;
    for (const n of forest) { visit(n,0,x); x+=spans.get(n.id); }
    top+=19;
  }
  return { points, boxes };
}

export function pathTo(tree, id) {
  const path = [];
  for (let n = tree.byId.get(id); n; n = tree.byId.get(n.parent)) path.push(n);
  return path.reverse();
}

// The depth limit applies only to this branch. Never mutate a saved navigation frame.
export function branchDepth(tree, folded, id, depth) {
  const next = new Set(folded);
  function visit(key, remaining) {
    const list = tree.children.get(key);
    if (!list) return;
    if (remaining === 0) next.add(key);
    else {
      next.delete(key);
      for (const child of list) visit(child.id, remaining - 1);
    }
  }
  visit(id, depth);
  return next;
}

// Multi-level views stack each nested group vertically. Limit those columns
// separately so a second level still fits on typical laptop screens.
export const groupSize = (root, id) => !root || id === root ? 6 : 3;

// Uncover a selected path, including the correct sibling page at every depth.
export function revealPath(tree, folded, pages, id, root) {
  const next = new Set(folded), visible = new Map(pages);
  for (const n of pathTo(tree, id)) {
    if (!n.parent) continue;
    next.delete(n.parent);
    const siblings = tree.children.get(n.parent);
    const size = groupSize(root,n.parent);
    if (siblings.length > size) visible.set(n.parent, Math.floor(siblings.indexOf(n) / size));
  }
  return { folded:next, pages:visible };
}

export function branchPage(total, index = 0, size = 6) {
  const page = Math.max(0, Math.min(index, Math.ceil(total / size) - 1));
  const start = page * size;
  return { page, start, end:Math.min(start + size, total), total };
}

// Temporary reading layout. Wrap the first level into rows. Stack each
// deeper branch on its own stem so an extra level doesn't double the width.
export const card = { width:208, height:92 };
export function layoutBranch(tree, root, folded, pages, columns, sizes = new Map()) {
  const points = new Map();
  function group(id) {
    const list = folded.has(id) ? [] : tree.children.get(id) ?? [];
    const { start, end } = branchPage(list.length, pages.get(id), groupSize(root,id));
    return list.slice(start,end).map((n,i)=>({id:n.id,parent:id,index:start+i}));
  }
  const items = group(root);
  if (items.length === 4) columns = 2;
  const lanes = Array.from({length:Math.min(columns,items.length)},()=>[]);
  const wrap = items.length > columns;
  function stack(lane, item, x, y, stem) {
    const pos = {...item,x,y,stem,...(sizes.get(item.id) ?? card)};
    lane.push(pos);
    points.set(item.id,pos);
    let bottom = y + pos.height;
    const list = group(item.id);
    const indent = wrap || item.parent!==root ? 30 : 0;
    for (const [i,child] of list.entries()) {
      bottom = stack(lane, child, x+indent, bottom+(i===0?52:28),
        !indent && list.length===1 ? null : y+pos.height+25);
    }
    return bottom;
  }
  const head = sizes.get(root) ?? card;
  const top = head.height + 62;
  let row = top;
  for (let i=0; i<items.length; i+=columns) {
    let bottom = row;
    items.slice(i,i+columns).forEach((item,j) => {
      bottom = Math.max(bottom,stack(lanes[j],item,0,row,wrap?top-29:null));
    });
    row = bottom + 28;
  }
  let left = 0, center = 0;
  for (const lane of lanes) {
    center = left/2;
    let extra = 0;
    for (const pos of lane) {
      extra = Math.max(extra,pos.x+pos.width-card.width);
      pos.x += left;
    }
    left += card.width + 46 + extra;
  }
  points.set(root,{id:root,parent:'',x:center+(card.width-head.width)/2,y:0,index:null,...head});
  return { points, boxes:[...points.values()] };
}

// A focused grid and a full tree have different origins, scales and line
// breaks. Persist only a drag's world delta against the full tree slot.
// Neither a temporary card expansion nor a neighbour's displacement is a drag.
export function fullSlots(tree, folded, stackRoots) {
  const cached = new Map();
  let current;
  return id => {
    current ??= layoutTree(tree,folded,stackRoots).points;
    if (current.has(id)) return current.get(id);
    const parent=tree.byId.get(id)?.parent;
    if (!cached.has(parent)) {
      const open=revealPath(tree,folded,new Map(),id).folded;
      const points=layoutTree(tree,open,stackRoots).points;
      cached.set(parent,new Map((tree.children.get(parent) ?? []).map(n=>[n.id,points.get(n.id)])));
    }
    return cached.get(parent).get(id);
  };
}

export function dragPosition(slot, dx, dy, nodes) {
  const x=Math.round(slot.x+dx), y=Math.round(slot.y+dy);
  // Only the moving card may be nudged at drop time. Include pins outside
  // the focused page, which are not in the displayed layout.
  const pins=nodes.filter(n=>n.id!==slot.id && n.x!=null && n.y!=null);
  const gapX=tile.width+18, gapY=tile.height+26;
  const free=(a,b)=>!pins.some(n=>Math.abs(n.x-a)<gapX && Math.abs(n.y-b)<gapY);
  if(free(x,y)) return {x,y};
  const candidates=[];
  for(const n of pins) {
    if(Math.abs(n.x-x)<gapX) candidates.push({x,y:n.y-gapY},{x,y:n.y+gapY});
    if(Math.abs(n.y-y)<gapY) candidates.push({x:n.x-gapX,y},{x:n.x+gapX,y});
  }
  const distance=p=>Math.abs(p.x-x)+Math.abs(p.y-y);
  return candidates.sort((a,b)=>distance(a)-distance(b)).find(p=>free(p.x,p.y));
}

// Grow the visible canvas around pinned cards. Only the temporary layout
// boxes move, never document nodes. A grid avoids scanning every pair.
export function clearOverlaps(layout, tree, slot, sizes, outside) {
  const grid = new Map(), pinned = [], neighbours = [], rest = [];
  function eachCell(box, callback) {
    for (let i=Math.floor(box.x/232); i<=Math.floor((box.x+box.width+24)/232); i++) {
      for (let j=Math.floor(box.y/132); j<=Math.floor((box.y+box.height+28)/132); j++) {
        callback(i+','+j);
      }
    }
  }
  const shifts=new Map();
  function place(box) {
    const original=box.y;
    let next=box.y;
    do {
      box.y=next;
      eachCell(box,key=>{
        for(const other of grid.get(key) ?? []) {
          if(box.x<other.x+other.width+18 && other.x<box.x+box.width+18 &&
              box.y<other.y+other.height+26 && other.y<box.y+box.height+26) {
            next=Math.max(next,other.y+other.height+26);
          }
        }
      });
    } while (next>box.y);
    eachCell(box,key=>{
      if(!grid.has(key)) grid.set(key,[]);
      grid.get(key).push(box);
    });
    return box.y-original;
  }
  for (const box of layout.boxes) {
    const node=tree.byId.get(box.id);
    if (node.x==null && node.y==null) {
      const old=outside?.get(box.id);
      if (old && old.parent===box.parent) {
        box.x=old.x;box.y=old.y;
        neighbours.push(box);
      } else rest.push(box);
      continue;
    }
    if (slot) {
      const home=slot(box.id);
      box.x+=home.x-home.autoX;
      box.y+=home.y-home.autoY;
    }
    box.manual=true;
    pinned.push(box);
  }
  if (!pinned.length && !neighbours.length) return layout;
  // Keep neighbours still when a fixed card expands across them.
  pinned.sort((a,b)=>Number(sizes.has(a.id))-Number(sizes.has(b.id)));
  for(const box of pinned) shifts.set(box.id,place(box));
  for(const box of neighbours) shifts.set(box.id,place(box));
  // Branch layouts emit the head last, but descendants must follow the
  // temporary displacement of their parents when avoiding pinned cards.
  rest.sort((a,b)=>a.y-b.y);
  for(const box of rest) {
    const parent=layout.points.get(box.parent);
    const offset=Math.max(shifts.get(box.parent) ?? 0,parent ? parent.y+parent.height+44-box.y : 0);
    box.y+=offset;
    if(box.stem!=null) box.stem+=offset;
    shifts.set(box.id,offset+place(box));
  }
  return layout;
}

export function hitNode(boxes, point, margin=0) {
  let best, distance=Infinity;
  for(const box of boxes) {
    const dx=Math.max(box.x-point.x,0,point.x-box.x-box.width);
    const dy=Math.max(box.y-point.y,0,point.y-box.y-box.height);
    const d=dx*dx+dy*dy;
    if(d<=margin*margin && d<distance) { best=box; distance=d; }
  }
  return best;
}

export function outline(nodes) {
  const { children } = indexTree(nodes);
  const lines = [];
  function visit(id, depth) {
    for (const n of children.get(id) ?? []) {
      lines.push('  '.repeat(depth) + '- ' + nameOf(n) + (n.note ? ' · ' + n.note : ''));
      visit(n.id, depth + 1);
    }
  }
  visit('', 0);
  return lines.join('\n');
}
