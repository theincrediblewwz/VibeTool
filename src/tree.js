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
export function layoutTree(tree, folded, stackRoots = false) {
  const points = new Map();
  const boxes = [];
  let next = 0;
  function visit(n, depth) {
    const list = folded.has(n.id) ? [] : tree.children.get(n.id) ?? [];
    const start = next;
    if (!list.length) next += 208;
    for (const child of list) visit(child, depth + 1);
    const pos = { id:n.id, parent:n.parent, x:n.x ?? (start + next - 208) / 2, y:n.y ?? depth * 139 };
    points.set(n.id, pos);
    boxes.push(pos);
  }
  const roots = tree.children.get('') ?? [];
  // Stack independent trees on long boards instead of squeezing all roots into one row.
  let row = 0;
  for (const n of roots) {
    const start = boxes.length;
    visit(n, 0);
    if (stackRoots && roots.length > 1 && roots.length <= 4) {
      const offset = (next - 208) / 2;
      let bottom = row;
      for (let i = start; i < boxes.length; i++) {
        const p = boxes[i], node = tree.byId.get(p.id);
        if (node.x == null) p.x -= offset;
        if (node.y == null) {
          p.y += row;
          bottom = Math.max(bottom, p.y);
        }
      }
      next = 0;
      row = bottom + 158;
    }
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
export function layoutBranch(tree, root, folded, pages, columns) {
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
    const pos = {...item,x,y,stem};
    lane.push(pos);
    points.set(item.id,pos);
    let bottom = y + card.height;
    const list = group(item.id);
    const indent = wrap || item.parent!==root ? 30 : 0;
    for (const [i,child] of list.entries()) {
      bottom = stack(lane, child, x+indent, bottom+(i===0?44:18),
        !indent && list.length===1 ? null : y+card.height+21);
    }
    return bottom;
  }
  const top = card.height + 54;
  let row = top;
  for (let i=0; i<items.length; i+=columns) {
    let bottom = row;
    items.slice(i,i+columns).forEach((item,j) => {
      bottom = Math.max(bottom,stack(lanes[j],item,0,row,wrap?top-29:null));
    });
    row = bottom + 18;
  }
  let left = 0, center = 0;
  for (const lane of lanes) {
    center = left/2;
    let extra = 0;
    for (const pos of lane) {
      extra = Math.max(extra,pos.x);
      pos.x += left;
    }
    left += card.width + 46 + extra;
  }
  points.set(root,{id:root,parent:'',x:center,y:0,index:null});
  return { points, boxes:[...points.values()] };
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
