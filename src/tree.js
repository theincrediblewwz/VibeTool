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
export function layoutTree(tree, folded) {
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
  for (const n of tree.children.get('') ?? []) visit(n, 0);
  return { points, boxes };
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
