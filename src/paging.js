// Linked items always open on the page containing the selection.
export function pageOf(items, selected, size = 30, requested = 0) {
  const position = items.indexOf(selected);
  const last = Math.max(0, Math.ceil(items.length / size) - 1);
  const index = position >= 0 ? Math.floor(position / size) : Math.max(0, Math.min(last, requested));
  const start = index * size;
  return { rows: items.slice(start, start + size), pager: { total: items.length, size, index } };
}
